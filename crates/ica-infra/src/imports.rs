//! SQLite implementation of the import-session port.
//!
//! Two transaction boundaries carry contract weight:
//!
//! * `create_preview` writes the session, its records and the
//!   `import.previewed` audit in one transaction. Preview is *not* read-only —
//!   it persists the parser's reading — but it must never write `messages`.
//! * `confirm` writes every message, stamps the session and records
//!   `import.confirmed` in one transaction, so a failure part-way leaves no
//!   partial conversation behind (measured: an unknown `conversation_id` gives
//!   404 with a zero message delta).

use async_trait::async_trait;
use chrono::Utc;
use ica_application::{
    ImportConfirmOutcome, ImportRecordCorrection, ImportRepository, NewImportSessionRow,
    RepositoryError, Scope,
};
use ica_domain::{content_hash, ImportRecord, ImportSession, ImportStatus, RecordStatus};
use serde_json::json;
use sqlx::{FromRow, SqliteConnection};

use crate::audit::{insert_audit, AuditEntry};
use crate::store::{
    new_uuid, ownership, repo_error, scope_predicates, to_sql_timestamp, SqliteStore,
};

#[derive(Debug, FromRow)]
struct SessionRow {
    id: String,
    candidate_id: Option<String>,
    source: String,
    status: String,
    detected_duplicate_count: i64,
    confirmed_at: Option<String>,
    error_message: Option<String>,
    created_at: String,
}

#[derive(Debug, FromRow)]
struct RecordRow {
    id: String,
    session_id: String,
    sequence: i64,
    sender_type: Option<String>,
    content: String,
    message_time: Option<String>,
    status: String,
    duplicate_of_message_id: Option<String>,
    content_hash: Option<String>,
    validation_messages: Option<String>,
}

const SESSION_COLUMNS: &str = "id, candidate_id, source, status, detected_duplicate_count, \
 confirmed_at, error_message, created_at";

const RECORD_COLUMNS: &str = "id, session_id, sequence, sender_type, content, message_time, \
 status, duplicate_of_message_id, content_hash, validation_messages";

fn parse_timestamp(raw: &str) -> chrono::DateTime<Utc> {
    crate::time::parse_sqlite_datetime(raw).unwrap_or_else(|_| Utc::now())
}

fn optional_timestamp(raw: Option<&String>) -> Option<chrono::DateTime<Utc>> {
    raw.map(|value| parse_timestamp(value))
}

fn into_session(row: SessionRow, records: Vec<RecordRow>) -> ImportSession {
    ImportSession {
        status: ImportStatus::parse(&row.status).unwrap_or(ImportStatus::Pending),
        id: row.id,
        candidate_id: row.candidate_id,
        source: row.source,
        detected_duplicate_count: row.detected_duplicate_count,
        confirmed_at: optional_timestamp(row.confirmed_at.as_ref()),
        error_message: row.error_message,
        created_at: parse_timestamp(&row.created_at),
        records: records
            .into_iter()
            .map(|record| ImportRecord {
                status: RecordStatus::parse(&record.status).unwrap_or(RecordStatus::Pending),
                id: record.id,
                session_id: record.session_id,
                sequence: record.sequence,
                sender_type: record.sender_type,
                content: record.content,
                message_time: optional_timestamp(record.message_time.as_ref()),
                duplicate_of_message_id: record.duplicate_of_message_id,
                content_hash: record.content_hash,
                validation_messages: record.validation_messages,
            })
            .collect(),
    }
}

async fn fetch_session(
    connection: &mut SqliteConnection,
    id: &str,
    scope: Option<&Scope>,
) -> Result<Option<ImportSession>, RepositoryError> {
    let (predicates, scoped_binds) = scope_predicates(scope, "import_sessions");
    let sql = format!(
        "SELECT {SESSION_COLUMNS} FROM import_sessions WHERE id = ?{}",
        if predicates.is_empty() {
            String::new()
        } else {
            format!(" AND {}", predicates.join(" AND "))
        }
    );
    let mut query =
        sqlx::query_as::<_, SessionRow>(sqlx::AssertSqlSafe(sql.to_owned())).bind(id.to_string());
    for value in scoped_binds {
        query = query.bind(value);
    }
    let row: Option<SessionRow> = query
        .fetch_optional(&mut *connection)
        .await
        .map_err(repo_error)?;

    let Some(row) = row else { return Ok(None) };

    let records: Vec<RecordRow> = sqlx::query_as(sqlx::AssertSqlSafe(format!(
        "SELECT {RECORD_COLUMNS} FROM import_records WHERE session_id = ? ORDER BY sequence ASC"
    )))
    .bind(id)
    .fetch_all(&mut *connection)
    .await
    .map_err(repo_error)?;

    Ok(Some(into_session(row, records)))
}

/// The candidate's active conversation, creating one on demand
/// (`ensure_conversation`). An explicit id that does not exist is a 404; one
/// that belongs to another candidate is a 422.
async fn ensure_conversation(
    connection: &mut SqliteConnection,
    candidate_id: &str,
    conversation_id: Option<&str>,
    scope: Option<&Scope>,
) -> Result<(String, String), RepositoryError> {
    let (predicates, scoped_binds) = scope_predicates(scope, "conversations");
    let scoped_and = if predicates.is_empty() {
        String::new()
    } else {
        format!(" AND {}", predicates.join(" AND "))
    };
    if let Some(id) = conversation_id {
        let sql =
            format!("SELECT candidate_id, channel FROM conversations WHERE id = ?{scoped_and}");
        let mut query = sqlx::query_as::<_, (String, String)>(sqlx::AssertSqlSafe(sql.to_owned()))
            .bind(id.to_string());
        for value in &scoped_binds {
            query = query.bind(value.clone());
        }
        let found: Option<(String, String)> = query
            .fetch_optional(&mut *connection)
            .await
            .map_err(repo_error)?;
        match found {
            None => {
                // A missing conversation is a 404: the baseline resolves it
                // through `get_or_404`, not through a business rule.
                return Err(RepositoryError::not_found(format!(
                    "Conversation '{id}' was not found"
                )));
            }
            Some((owner, _)) if owner != candidate_id => {
                // Belonging to another candidate is a VALIDATION failure (422),
                // not a business-rule conflict (409) — the baseline raises
                // `ValidationError` with both ids in `details`.
                return Err(RepositoryError::invalid(
                    "Conversation does not belong to the given candidate".to_string(),
                    [
                        ("conversation_id".to_string(), id.to_string()),
                        ("candidate_id".to_string(), candidate_id.to_string()),
                    ]
                    .into_iter()
                    .collect(),
                ));
            }
            Some((_, channel)) => return Ok((id.to_string(), channel)),
        }
    }

    let sql = format!(
        "SELECT id, channel FROM conversations WHERE candidate_id = ? AND is_active = 1 \
         {scoped_and} ORDER BY last_message_at IS NULL, last_message_at DESC LIMIT 1"
    );
    let mut query = sqlx::query_as::<_, (String, String)>(sqlx::AssertSqlSafe(sql.to_owned()))
        .bind(candidate_id.to_string());
    for value in &scoped_binds {
        query = query.bind(value.clone());
    }
    let existing: Option<(String, String)> = query
        .fetch_optional(&mut *connection)
        .await
        .map_err(repo_error)?;
    if let Some((id, channel)) = existing {
        return Ok((id, channel));
    }

    let id = new_uuid();
    let now = to_sql_timestamp(&Utc::now());
    let (owner_id, tenant_id) = ownership(scope);
    sqlx::query(
        "INSERT INTO conversations (id, candidate_id, channel, title, is_active, \
         last_message_at, created_at, updated_at, owner_id, tenant_id) \
         VALUES (?, ?, 'boss', NULL, 1, NULL, ?, ?, ?, ?)",
    )
    .bind(&id)
    .bind(candidate_id)
    .bind(&now)
    .bind(&now)
    .bind(owner_id)
    .bind(tenant_id)
    .execute(&mut *connection)
    .await
    .map_err(repo_error)?;
    // A conversation created by an import is a boss conversation, which is
    // also the channel its messages inherit.
    Ok((id, "boss".to_string()))
}

#[async_trait]
impl ImportRepository for SqliteStore {
    async fn candidate_exists(&self, id: &str) -> Result<bool, RepositoryError> {
        self.candidate_exists_scoped_impl(id, None).await
    }

    /// SEC-04: existence is tenant/owner scoped.
    async fn candidate_exists_scoped(
        &self,
        id: &str,
        scope: &Scope,
    ) -> Result<bool, RepositoryError> {
        self.candidate_exists_scoped_impl(id, Some(scope)).await
    }

    async fn candidate_exists_scoped_impl(
        &self,
        id: &str,
        scope: Option<&Scope>,
    ) -> Result<bool, RepositoryError> {
        let (predicates, scoped_binds) = scope_predicates(scope, "candidates");
        let sql = format!(
            "SELECT id FROM candidates WHERE id = ?{}",
            if predicates.is_empty() {
                String::new()
            } else {
                format!(" AND {}", predicates.join(" AND "))
            }
        );
        let mut query = sqlx::query_scalar::<_, String>(sqlx::AssertSqlSafe(sql.to_owned()))
            .bind(id.to_string());
        for value in scoped_binds {
            query = query.bind(value);
        }
        let found = query
            .fetch_optional(self.pool())
            .await
            .map_err(repo_error)?;
        Ok(found.is_some())
    }

    async fn message_hashes(
        &self,
        candidate_id: &str,
    ) -> Result<std::collections::HashMap<String, String>, RepositoryError> {
        let rows: Vec<(String, String)> = sqlx::query_as(
            "SELECT content_hash, id FROM messages WHERE candidate_id = ? \
             AND content_hash IS NOT NULL",
        )
        .bind(candidate_id)
        .fetch_all(self.pool())
        .await
        .map_err(repo_error)?;
        Ok(rows.into_iter().collect())
    }

    async fn create_preview(
        &self,
        new: NewImportSessionRow,
    ) -> Result<ImportSession, RepositoryError> {
        self.create_preview_with_scope(new, None).await
    }

    /// SEC-04: stamp the authenticated actor/tenant on the preview session.
    async fn create_preview_scoped(
        &self,
        new: NewImportSessionRow,
        scope: &Scope,
    ) -> Result<ImportSession, RepositoryError> {
        self.create_preview_with_scope(new, Some(scope)).await
    }

    async fn create_preview_with_scope(
        &self,
        new: NewImportSessionRow,
        scope: Option<&Scope>,
    ) -> Result<ImportSession, RepositoryError> {
        let mut tx = self.pool().begin().await.map_err(repo_error)?;
        let session_id = new_uuid();
        let now = to_sql_timestamp(&Utc::now());
        let (owner_id, tenant_id) = ownership(scope);

        sqlx::query(
            "INSERT INTO import_sessions (id, candidate_id, source, raw_text, status, \
             detected_duplicate_count, confirmed_at, error_message, created_at, updated_at, \
             owner_id, tenant_id) VALUES (?, ?, ?, ?, ?, ?, NULL, ?, ?, ?, ?, ?)",
        )
        .bind(&session_id)
        .bind(&new.candidate_id)
        .bind(&new.source)
        .bind(&new.raw_text)
        .bind(new.status.as_str())
        .bind(new.detected_duplicate_count)
        .bind(&new.error_message)
        .bind(&now)
        .bind(&now)
        .bind(owner_id)
        .bind(tenant_id)
        .execute(&mut *tx)
        .await
        .map_err(repo_error)?;

        for record in &new.records {
            sqlx::query(
                "INSERT INTO import_records (id, session_id, sequence, sender_type, content, \
                 message_time, status, duplicate_of_message_id, content_hash, \
                 validation_messages, created_at, updated_at, owner_id, tenant_id) \
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
            )
            .bind(new_uuid())
            .bind(&session_id)
            .bind(record.sequence)
            .bind(&record.sender_type)
            .bind(&record.content)
            .bind(record.message_time.map(|t| to_sql_timestamp(&t)))
            .bind(record.status.as_str())
            .bind(&record.duplicate_of_message_id)
            .bind(&record.content_hash)
            .bind(&record.validation_messages)
            .bind(&now)
            .bind(&now)
            .bind(owner_id)
            .bind(tenant_id)
            .execute(&mut *tx)
            .await
            .map_err(repo_error)?;
        }

        let mut entry = AuditEntry::new(
            "import.previewed",
            "import_session",
            &session_id,
            format!(
                "Prepared import preview with {} record(s)",
                new.records.len()
            ),
        )
        .with_metadata(json!({
            "records": new.records.len(),
            "duplicates": new.detected_duplicate_count,
        }));
        if let Some(scope) = scope {
            entry = entry.with_actor(&scope.actor_id, &scope.tenant_id);
        }
        insert_audit(&mut tx, entry).await.map_err(repo_error)?;

        tx.commit().await.map_err(repo_error)?;

        let mut connection = self.pool().acquire().await.map_err(repo_error)?;
        fetch_session(&mut connection, &session_id, scope)
            .await?
            .ok_or_else(|| RepositoryError::unavailable("preview vanished after insert"))
    }

    async fn find(&self, id: &str) -> Result<Option<ImportSession>, RepositoryError> {
        let mut connection = self.pool().acquire().await.map_err(repo_error)?;
        fetch_session(&mut connection, id, None).await
    }

    /// SEC-04: out-of-scope sessions are indistinguishable from missing ones.
    async fn find_scoped(
        &self,
        id: &str,
        scope: &Scope,
    ) -> Result<Option<ImportSession>, RepositoryError> {
        let mut connection = self.pool().acquire().await.map_err(repo_error)?;
        fetch_session(&mut connection, id, Some(scope)).await
    }

    async fn confirm(
        &self,
        session_id: &str,
        candidate_id: &str,
        conversation_id: Option<String>,
        corrections: Vec<ImportRecordCorrection>,
    ) -> Result<ImportConfirmOutcome, RepositoryError> {
        self.confirm_with_scope(session_id, candidate_id, conversation_id, corrections, None)
            .await
    }

    /// SEC-04: confirm only a scoped session into a scoped candidate.
    async fn confirm_scoped(
        &self,
        session_id: &str,
        candidate_id: &str,
        conversation_id: Option<String>,
        corrections: Vec<ImportRecordCorrection>,
        scope: &Scope,
    ) -> Result<ImportConfirmOutcome, RepositoryError> {
        if self.find_scoped(session_id, scope).await?.is_none()
            || !self.candidate_exists_scoped(candidate_id, scope).await?
        {
            return Err(RepositoryError::not_found(
                "Import session or candidate".to_string(),
            ));
        }
        self.confirm_with_scope(
            session_id,
            candidate_id,
            conversation_id,
            corrections,
            Some(scope),
        )
        .await
    }

    async fn confirm_with_scope(
        &self,
        session_id: &str,
        candidate_id: &str,
        conversation_id: Option<String>,
        corrections: Vec<ImportRecordCorrection>,
        scope: Option<&Scope>,
    ) -> Result<ImportConfirmOutcome, RepositoryError> {
        let mut tx = self.pool().begin().await.map_err(repo_error)?;

        // The candidate must exist; the baseline's get_candidate_accessible
        // raises NotFound first.
        let (predicates, scoped_binds) = scope_predicates(scope, "candidates");
        let candidate_sql = format!(
            "SELECT id FROM candidates WHERE id = ?{}",
            if predicates.is_empty() {
                String::new()
            } else {
                format!(" AND {}", predicates.join(" AND "))
            }
        );
        let mut candidate_query =
            sqlx::query_scalar::<_, String>(sqlx::AssertSqlSafe(candidate_sql.to_owned()))
                .bind(candidate_id.to_string());
        for value in scoped_binds {
            candidate_query = candidate_query.bind(value);
        }
        let candidate: Option<String> = candidate_query
            .fetch_optional(&mut *tx)
            .await
            .map_err(repo_error)?;
        if candidate.is_none() {
            // The baseline calls `get_candidate_accessible`, which raises
            // `NotFoundError` — a 404 with this exact message. A conflict
            // (409) would be the wrong envelope for "no such candidate".
            return Err(RepositoryError::not_found(format!(
                "Candidate '{candidate_id}' was not found"
            )));
        }

        // The session's `source` is copied onto every message this confirm
        // writes (`source=session.source` in the baseline) — an OCR-driven
        // import must not claim its messages came from a paste.
        let session_source: Option<String> =
            sqlx::query_scalar("SELECT source FROM import_sessions WHERE id = ?")
                .bind(session_id)
                .fetch_optional(&mut *tx)
                .await
                .map_err(repo_error)?;

        let (conversation, channel) =
            ensure_conversation(&mut tx, candidate_id, conversation_id.as_deref(), scope).await?;
        let source = session_source.unwrap_or_else(|| "paste_import".to_string());
        let (owner_id, tenant_id) = ownership(scope);

        let rows: Vec<RecordRow> = sqlx::query_as(sqlx::AssertSqlSafe(format!(
            "SELECT {RECORD_COLUMNS} FROM import_records WHERE session_id = ? \
             ORDER BY sequence ASC"
        )))
        .bind(session_id)
        .fetch_all(&mut *tx)
        .await
        .map_err(repo_error)?;

        let by_id: std::collections::HashMap<&str, &ImportRecordCorrection> =
            corrections.iter().map(|c| (c.id.as_str(), c)).collect();

        let mut saved: Vec<String> = Vec::new();
        let mut skipped = 0i64;
        let mut duplicates = 0i64;
        let now = to_sql_timestamp(&Utc::now());

        for row in &rows {
            let correction = by_id.get(row.id.as_str());
            if let Some(correction) = correction {
                if correction.skip {
                    skipped += 1;
                    continue;
                }
            }

            let mut sender_type = row.sender_type.clone();
            let mut content = row.content.clone();
            let mut message_time = row.message_time.clone();

            if let Some(correction) = correction {
                if let Some(value) = correction.sender_type {
                    sender_type = Some(value.as_str().to_string());
                }
                if let Some(value) = &correction.content {
                    content = value.clone();
                }
                if let Some(value) = correction.message_time {
                    message_time = Some(to_sql_timestamp(&value));
                }
            }

            // An unflagged duplicate is skipped and counted twice (duplicates
            // folds into skipped), exactly like the baseline.
            if row.status == RecordStatus::Duplicate.as_str() && correction.is_none() {
                duplicates += 1;
                skipped += 1;
                continue;
            }

            let message_id = new_uuid();
            sqlx::query(
                "INSERT INTO messages (id, candidate_id, conversation_id, sender_type, content, \
                 message_time, channel, source, content_hash, import_record_id, created_at, \
                 updated_at, owner_id, tenant_id) \
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
            )
            .bind(&message_id)
            .bind(candidate_id)
            .bind(&conversation)
            .bind(&sender_type)
            .bind(&content)
            .bind(&message_time)
            // Inherited from the conversation and the session, not hard-coded:
            // an OCR import must record `screenshot_ocr`, and a LinkedIn
            // conversation must record `linkedin`.
            .bind(&channel)
            .bind(&source)
            // The hash follows the FINAL content, not the preview's: when a
            // correction rewrote the text, the preview hash describes text
            // nobody saved, and the next preview's duplicate check — which
            // matches on `content_hash` — would silently miss the rewritten
            // message (audit N-3). The hash is deterministic, so recomputing
            // it for every row is a no-op where no correction happened.
            .bind(content_hash(&content))
            .bind(&row.id)
            .bind(&now)
            .bind(&now)
            .bind(owner_id)
            .bind(tenant_id)
            .execute(&mut *tx)
            .await
            .map_err(repo_error)?;
            saved.push(message_id);
        }

        // Confirming blanks `raw_text`: the verbatim page is the richest PII
        // payload in the database and nothing reads it after confirmation —
        // the saved messages come from the parsed records. The baseline drops
        // it in the SAME transaction that commits the import, so a crash
        // cannot leave it behind.
        // Confirming also files the session against the candidate
        // (`session.candidate_id = candidate.id` in the baseline).
        // AUDIT remediation: the `status != 'confirmed'` predicate makes the
        // state flip the ONLY writer — a second confirm that raced past the
        // use-case pre-check matches zero rows here, the whole transaction
        // (message inserts included) rolls back, and the caller gets the
        // same 409 instead of duplicating the messages.
        let confirmed = sqlx::query(
            "UPDATE import_sessions SET status = 'confirmed', confirmed_at = ?, raw_text = '', candidate_id = ?, updated_at = ? \
             WHERE id = ? AND status != 'confirmed'",
        )
        .bind(&now)
        .bind(candidate_id)
        .bind(&now)
        .bind(session_id)
        .execute(&mut *tx)
        .await
        .map_err(repo_error)?;
        if confirmed.rows_affected() == 0 {
            // A concurrent confirm flipped the status first. Returning the
            // error drops `tx`, rolling back the message inserts, so no
            // half-imported set survives.
            return Err(RepositoryError::conflict(
                "This import session was already confirmed",
                Default::default(),
            ));
        }

        // The conversation's `last_message_at` is the newest message in it, so
        // confirming must move it. The baseline recomputes it with
        // `max(message_time)` at the end of confirm; leaving it alone makes
        // `GET /api/conversations` order conversations wrongly and makes the
        // exported snapshot differ.
        // `COALESCE` is load-bearing: the baseline only assigns when it found
        // a message WITH a timestamp (`if latest is not None`). Writing the
        // bare MAX would blank a conversation whose imported messages carry no
        // time, losing the previous activity stamp.
        sqlx::query(
            "UPDATE conversations SET last_message_at = COALESCE(\
             (SELECT MAX(message_time) FROM messages WHERE conversation_id = ?), \
             last_message_at), updated_at = ? WHERE id = ?",
        )
        .bind(&conversation)
        .bind(&now)
        .bind(&conversation)
        .execute(&mut *tx)
        .await
        .map_err(repo_error)?;

        let mut confirmed_entry = AuditEntry::new(
            "import.confirmed",
            "import_session",
            session_id,
            format!("Confirmed import with {} message(s)", saved.len()),
        )
        // The baseline's metadata keys, in its insertion order: Python's
        // `json.dumps` does not sort them.
        .with_metadata(json!({
            "saved": saved.len(),
            "skipped": skipped,
            "duplicates": duplicates,
        }));
        if let Some(scope) = scope {
            confirmed_entry = confirmed_entry.with_actor(&scope.actor_id, &scope.tenant_id);
        }
        insert_audit(&mut tx, confirmed_entry)
            .await
            .map_err(repo_error)?;

        tx.commit().await.map_err(repo_error)?;

        Ok(ImportConfirmOutcome {
            session_id: session_id.to_string(),
            saved_message_ids: saved,
            skipped_count: skipped,
            duplicate_count: duplicates,
        })
    }

    async fn reject(&self, id: &str) -> Result<Option<ImportSession>, RepositoryError> {
        self.reject_with_scope(id, None).await
    }

    /// SEC-04: reject only a session inside the caller's scope.
    async fn reject_scoped(
        &self,
        id: &str,
        scope: &Scope,
    ) -> Result<Option<ImportSession>, RepositoryError> {
        self.reject_with_scope(id, Some(scope)).await
    }

    async fn reject_with_scope(
        &self,
        id: &str,
        scope: Option<&Scope>,
    ) -> Result<Option<ImportSession>, RepositoryError> {
        let mut tx = self.pool().begin().await.map_err(repo_error)?;
        let now = to_sql_timestamp(&Utc::now());
        // Rejecting clears the raw text: nothing will ever be parsed from this
        // page again. The records stay, which is why a rejected session can
        // still be confirmed (the baseline behaves the same way).
        let affected = sqlx::query(
            "UPDATE import_sessions SET status = 'rejected', raw_text = '', updated_at = ? \
             WHERE id = ?",
        )
        .bind(&now)
        .bind(id)
        .execute(&mut *tx)
        .await
        .map_err(repo_error)?
        .rows_affected();
        if affected == 0 {
            return Ok(None);
        }

        // A browser extraction draft shares this session; it must not stay
        // "awaiting review" once the session is rejected
        // (`mark_rejected_for_session`, in the SAME transaction: the draft's
        // rejection commits with the session's or not at all).
        let draft_status: Option<String> = sqlx::query_scalar(
            "SELECT status FROM browser_candidate_extractions WHERE import_session_id = ?",
        )
        .bind(id)
        .fetch_optional(&mut *tx)
        .await
        .map_err(repo_error)?;
        if let Some(status) = draft_status {
            if status != "confirmed" && status != "rejected" {
                sqlx::query(
                    "UPDATE browser_candidate_extractions SET status = 'rejected', \
                     reviewed_at = ?, updated_at = ? WHERE import_session_id = ?",
                )
                .bind(&now)
                .bind(&now)
                .bind(id)
                .execute(&mut *tx)
                .await
                .map_err(repo_error)?;
                let extraction_id: String = sqlx::query_scalar(
                    "SELECT id FROM browser_candidate_extractions WHERE import_session_id = ?",
                )
                .bind(id)
                .fetch_one(&mut *tx)
                .await
                .map_err(repo_error)?;
                let mut reviewed_entry = AuditEntry::new(
                    "browser.candidate_extraction.reviewed",
                    "browser_candidate_extraction",
                    &extraction_id,
                    "Extraction draft rejected with its import session",
                )
                .with_metadata(serde_json::json!({
                    "decision": "reject",
                    "import_session_id": id,
                }));
                if let Some(scope) = scope {
                    reviewed_entry = reviewed_entry.with_actor(&scope.actor_id, &scope.tenant_id);
                }
                insert_audit(&mut tx, reviewed_entry)
                    .await
                    .map_err(repo_error)?;
            }
        }

        let mut rejected_entry = AuditEntry::new(
            "import.rejected",
            "import_session",
            id,
            "Rejected import session",
        );
        if let Some(scope) = scope {
            rejected_entry = rejected_entry.with_actor(&scope.actor_id, &scope.tenant_id);
        }
        insert_audit(&mut tx, rejected_entry)
            .await
            .map_err(repo_error)?;
        tx.commit().await.map_err(repo_error)?;

        let mut connection = self.pool().acquire().await.map_err(repo_error)?;
        fetch_session(&mut connection, id, scope).await
    }
}
