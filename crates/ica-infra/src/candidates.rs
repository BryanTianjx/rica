//! SQLite implementation of the candidate repository port.
//!
//! The read statement joins the position name and two **grouped** counters in
//! one round trip (OPT-1): `message_count` and `active_follow_up_count` are
//! aggregate subqueries keyed by candidate, not a query per row.
//!
//! `active_follow_up_count` counts only the follow-up states where a contact
//! attempt actually happened (`Copied`, `AwaitingResult`, `Completed`) — the
//! same `FollowUpTaskStatus.means_contacted` set the Python service uses.
//! Drafting or approving a draft is not a contact.

use async_trait::async_trait;
use chrono::Utc;
use ica_application::{
    CandidateFilter, CandidatePatch, CandidateRepository, Field, NewCandidate, RepositoryError,
    Scope,
};
use ica_domain::{Candidate, CandidateStatus, Position};
use sqlx::{FromRow, SqliteConnection};

use crate::audit::{insert_audit, AuditEntry};
use crate::repository::find_position_by_id;
use crate::store::{
    offset_bind, repo_error, to_sql_timestamp, where_clause, SqliteStore, DEFAULT_TENANT_ID,
    LOCAL_OWNER_ID,
};

/// Statuses that count as a contact attempt (`means_contacted`).
///
/// Inlined as a literal because `concat!` only accepts literals; the set is
/// `FollowUpTaskStatus.means_contacted` in the Python domain.
const SELECT_COLUMNS: &str = concat!(
    "SELECT c.id, c.name, c.source, c.position_id, c.experience_summary, c.skill_summary,",
    " c.expected_salary, c.expected_location, c.job_intention, c.notes, c.status, c.archived,",
    " c.created_at, c.updated_at, p.name AS position_name,",
    " COALESCE(msg.message_count, 0) AS message_count,",
    " COALESCE(fu.active_follow_up_count, 0) AS active_follow_up_count",
    " FROM candidates c",
    " LEFT JOIN positions p ON p.id = c.position_id",
    " LEFT JOIN (SELECT candidate_id, COUNT(*) AS message_count FROM messages",
    "            GROUP BY candidate_id) msg ON msg.candidate_id = c.id",
    " LEFT JOIN (SELECT candidate_id, COUNT(*) AS active_follow_up_count",
    "            FROM follow_up_tasks WHERE status IN ('Copied', 'AwaitingResult', 'Completed')",
    "            GROUP BY candidate_id) fu ON fu.candidate_id = c.id",
);

#[derive(Debug, FromRow)]
struct CandidateRow {
    id: String,
    name: String,
    source: String,
    position_id: Option<String>,
    experience_summary: Option<String>,
    skill_summary: Option<String>,
    expected_salary: Option<String>,
    expected_location: Option<String>,
    job_intention: Option<String>,
    notes: Option<String>,
    status: String,
    archived: i64,
    created_at: String,
    updated_at: String,
    position_name: Option<String>,
    message_count: i64,
    active_follow_up_count: i64,
}

impl CandidateRow {
    fn into_candidate(self) -> Result<Candidate, RepositoryError> {
        let status = CandidateStatus::parse(&self.status).ok_or_else(|| {
            RepositoryError::unavailable(format!(
                "candidates.status for id '{}' holds an unknown value: '{}'",
                self.id, self.status
            ))
        })?;
        let created_at = crate::time::parse_sqlite_datetime(&self.created_at).map_err(|error| {
            RepositoryError::unavailable(format!(
                "candidates.created_at for id '{}': {error}",
                self.id
            ))
        })?;
        let updated_at = crate::time::parse_sqlite_datetime(&self.updated_at).map_err(|error| {
            RepositoryError::unavailable(format!(
                "candidates.updated_at for id '{}': {error}",
                self.id
            ))
        })?;

        Ok(Candidate {
            id: self.id,
            name: self.name,
            source: self.source,
            position_id: self.position_id,
            experience_summary: self.experience_summary,
            skill_summary: self.skill_summary,
            expected_salary: self.expected_salary,
            expected_location: self.expected_location,
            job_intention: self.job_intention,
            notes: self.notes,
            status,
            archived: self.archived != 0,
            created_at,
            updated_at,
            position_name: self.position_name,
            message_count: self.message_count,
            active_follow_up_count: self.active_follow_up_count,
        })
    }
}

/// `WHERE` fragment plus text binds for the candidate filter.
fn filter_sql(filter: &CandidateFilter) -> (String, Vec<String>) {
    let mut conditions: Vec<String> = Vec::new();
    let mut binds: Vec<String> = Vec::new();

    if !filter.include_archived {
        conditions.push("c.archived = 0".to_string());
    }

    // SEC-04 remediation: an authenticated identity must never read another
    // tenant's candidates. Admins see every row in their tenant; members only
    // rows they own. `None` is the documented Local mode and adds no predicate.
    if let Some(scope) = &filter.scope {
        conditions.push("c.tenant_id = ?".to_string());
        binds.push(scope.tenant_id.clone());
        if !scope.is_admin {
            conditions.push("c.owner_id = ?".to_string());
            binds.push(scope.actor_id.clone());
        }
    }

    if let Some(status) = filter.status {
        conditions.push("c.status = ?".to_string());
        binds.push(status.as_str().to_string());
    }
    if let Some(position_id) = filter.position_id.as_deref() {
        conditions.push("c.position_id = ?".to_string());
        binds.push(position_id.to_string());
    }
    if let Some(search) = filter.search.as_deref() {
        let pattern = format!("%{search}%");
        conditions.push(
            concat!(
                "(LOWER(c.name) LIKE LOWER(?)",
                " OR LOWER(c.skill_summary) LIKE LOWER(?)",
                " OR LOWER(c.expected_location) LIKE LOWER(?))"
            )
            .to_string(),
        );
        binds.push(pattern.clone());
        binds.push(pattern.clone());
        binds.push(pattern);
    }

    let refs: Vec<&str> = conditions.iter().map(String::as_str).collect();
    (where_clause(&refs), binds)
}

async fn fetch_candidates(
    connection: &mut SqliteConnection,
    sql: &str,
    binds: &[String],
    limit: Option<(usize, usize)>,
) -> Result<Vec<Candidate>, RepositoryError> {
    let mut query = sqlx::query_as::<_, CandidateRow>(sqlx::AssertSqlSafe(sql.to_owned()));
    for value in binds {
        query = query.bind(value.clone());
    }
    if let Some((limit, offset)) = limit {
        query = query.bind(limit as i64).bind(offset_bind(offset));
    }
    let rows = query
        .fetch_all(&mut *connection)
        .await
        .map_err(repo_error)?;
    rows.into_iter().map(CandidateRow::into_candidate).collect()
}

#[async_trait]
impl CandidateRepository for SqliteStore {
    async fn list(
        &self,
        filter: CandidateFilter,
        offset: usize,
        limit: usize,
    ) -> Result<(Vec<Candidate>, usize), RepositoryError> {
        let (where_sql, binds) = filter_sql(&filter);

        let count_sql = format!("SELECT COUNT(*) FROM candidates c{where_sql}");
        let mut count_query =
            sqlx::query_scalar::<_, i64>(sqlx::AssertSqlSafe(count_sql.to_owned()));
        for value in &binds {
            count_query = count_query.bind(value.clone());
        }
        let total: i64 = count_query
            .fetch_one(self.pool())
            .await
            .map_err(repo_error)?;

        let sql =
            format!("{SELECT_COLUMNS}{where_sql} ORDER BY c.updated_at DESC LIMIT ? OFFSET ?");
        let mut connection = self.pool().acquire().await.map_err(repo_error)?;
        let items = fetch_candidates(&mut connection, &sql, &binds, Some((limit, offset))).await?;
        Ok((items, total as usize))
    }

    async fn find(&self, id: &str) -> Result<Option<Candidate>, RepositoryError> {
        let sql = format!("{SELECT_COLUMNS} WHERE c.id = ?");
        let mut connection = self.pool().acquire().await.map_err(repo_error)?;
        let mut rows = fetch_candidates(&mut connection, &sql, &[id.to_string()], None).await?;
        Ok(rows.pop())
    }

    /// SEC-04 remediation: out-of-scope rows are indistinguishable from missing
    /// ones, so an ID cannot be probed across tenants or owners.
    async fn find_scoped(
        &self,
        id: &str,
        scope: &Scope,
    ) -> Result<Option<Candidate>, RepositoryError> {
        let mut sql = format!("{SELECT_COLUMNS} WHERE c.id = ? AND c.tenant_id = ?");
        if !scope.is_admin {
            sql.push_str(" AND c.owner_id = ?");
        }
        let mut binds = vec![id.to_string(), scope.tenant_id.clone()];
        if !scope.is_admin {
            binds.push(scope.actor_id.clone());
        }
        let mut connection = self.pool().acquire().await.map_err(repo_error)?;
        let mut rows = fetch_candidates(&mut connection, &sql, &binds, None).await?;
        Ok(rows.pop())
    }

    async fn position_of(&self, candidate_id: &str) -> Result<Option<Position>, RepositoryError> {
        let mut connection = self.pool().acquire().await.map_err(repo_error)?;
        let position_id: Option<Option<String>> =
            sqlx::query_scalar("SELECT position_id FROM candidates WHERE id = ?")
                .bind(candidate_id)
                .fetch_optional(&mut *connection)
                .await
                .map_err(repo_error)?;
        let Some(Some(position_id)) = position_id else {
            return Ok(None);
        };
        find_position_by_id(&mut connection, &position_id).await
    }

    async fn create(&self, new: NewCandidate) -> Result<Candidate, RepositoryError> {
        self.insert_candidate(new, LOCAL_OWNER_ID, DEFAULT_TENANT_ID, None)
            .await
    }

    /// SEC-04 remediation: stamp the authenticated actor/tenant on the row so
    /// subsequent scoped reads can isolate it.
    async fn create_scoped(
        &self,
        new: NewCandidate,
        scope: &Scope,
    ) -> Result<Candidate, RepositoryError> {
        self.insert_candidate(new, &scope.actor_id, &scope.tenant_id, Some(scope))
            .await
    }

    async fn update(
        &self,
        id: &str,
        patch: CandidatePatch,
    ) -> Result<Option<Candidate>, RepositoryError> {
        self.update_candidate_inner(id, patch, None).await
    }

    async fn delete(&self, id: &str) -> Result<bool, RepositoryError> {
        self.delete_candidate_inner(id, None).await
    }

    /// SEC-04 remediation: validate the row is in scope before delegating to
    /// the shared update. The guard and the write are in one adapter call from
    /// the use case's point of view; a concurrent re-assignment is not a
    /// supported Local-mode workflow.
    async fn update_scoped(
        &self,
        id: &str,
        patch: CandidatePatch,
        scope: &Scope,
    ) -> Result<Option<Candidate>, RepositoryError> {
        self.update_candidate_inner(id, patch, Some(scope)).await
    }

    /// SEC-04 remediation: delete only a row inside the caller's scope —
    /// the scope predicates ride in the DELETE's WHERE clause (see
    /// [`SqliteStore::delete_candidate_inner`]). Overriding the trait's
    /// fall-back default is load-bearing: the default delegates to the
    /// UNscoped [`Self::delete`], which would let another tenant delete.
    async fn delete_scoped(&self, id: &str, scope: &Scope) -> Result<bool, RepositoryError> {
        self.delete_candidate_inner(id, Some(scope)).await
    }
}

impl SqliteStore {
    /// Shared update body for Local and authenticated mode. When `actor` is
    /// `Some`, the UPDATE's WHERE clause carries the scope predicates (tenant,
    /// plus owner for non-admins), so a row concurrently moved out of scope
    /// matches zero rows instead of being written after a check-then-act
    /// window — and the audit event is stamped with the acting identity.
    async fn update_candidate_inner(
        &self,
        id: &str,
        patch: CandidatePatch,
        actor: Option<&Scope>,
    ) -> Result<Option<Candidate>, RepositoryError> {
        let mut tx = self.pool().begin().await.map_err(repo_error)?;
        let existing = sqlx::query_as::<_, CandidateRow>(sqlx::AssertSqlSafe(format!(
            "{SELECT_COLUMNS} WHERE c.id = ?"
        )))
        .bind(id)
        .fetch_optional(&mut *tx)
        .await
        .map_err(repo_error)?;
        let Some(row) = existing else {
            tx.rollback().await.map_err(repo_error)?;
            return Ok(None);
        };
        let current = row.into_candidate()?;

        fn apply<T: Clone>(field: &Field<T>, current: Option<T>) -> Option<T> {
            match field {
                Field::Absent => current,
                Field::Null => None,
                Field::Value(value) => Some(value.clone()),
            }
        }

        let name = match &patch.name {
            Field::Value(value) => value.clone(),
            Field::Absent | Field::Null => current.name.clone(),
        };
        let source = match &patch.source {
            Field::Value(value) => value.clone(),
            Field::Absent | Field::Null => current.source.clone(),
        };
        // `position_id = null` detaches the position — a legal PATCH.
        let position_id = apply(&patch.position_id, current.position_id.clone());
        let experience_summary = apply(
            &patch.experience_summary,
            current.experience_summary.clone(),
        );
        let skill_summary = apply(&patch.skill_summary, current.skill_summary.clone());
        let expected_salary = apply(&patch.expected_salary, current.expected_salary.clone());
        let expected_location = apply(&patch.expected_location, current.expected_location.clone());
        let job_intention = apply(&patch.job_intention, current.job_intention.clone());
        let notes = apply(&patch.notes, current.notes.clone());
        let status = match &patch.status {
            Field::Value(value) => *value,
            Field::Absent | Field::Null => current.status,
        };
        let archived = match &patch.archived {
            Field::Value(value) => *value,
            Field::Absent | Field::Null => current.archived,
        };
        let now = to_sql_timestamp(&Utc::now());

        // Only constant predicate fragments are appended — the scope values
        // themselves are bound parameters.
        let mut sql = concat!(
            "UPDATE candidates SET name = ?, source = ?, position_id = ?, experience_summary = ?,",
            " skill_summary = ?, expected_salary = ?, expected_location = ?, job_intention = ?,",
            " status = ?, notes = ?, archived = ?, updated_at = ? WHERE id = ?",
        )
        .to_string();
        if actor.is_some() {
            sql.push_str(" AND tenant_id = ?");
        }
        if actor.map(|scope| !scope.is_admin).unwrap_or(false) {
            sql.push_str(" AND owner_id = ?");
        }

        let mut update = sqlx::query(sqlx::AssertSqlSafe(sql))
            .bind(&name)
            .bind(&source)
            .bind(&position_id)
            .bind(&experience_summary)
            .bind(&skill_summary)
            .bind(&expected_salary)
            .bind(&expected_location)
            .bind(&job_intention)
            .bind(status.as_str())
            .bind(&notes)
            .bind(i64::from(archived))
            .bind(&now)
            .bind(id);
        if let Some(scope) = actor {
            update = update.bind(&scope.tenant_id);
            if !scope.is_admin {
                update = update.bind(&scope.actor_id);
            }
        }
        let updated = update.execute(&mut *tx).await.map_err(repo_error)?;
        if updated.rows_affected() == 0 {
            // Missing id, or the row left the caller's scope before the write.
            tx.rollback().await.map_err(repo_error)?;
            return Ok(None);
        }

        let mut entry = AuditEntry::new("candidate.updated", "candidate", id, "Updated candidate");
        if let Some(scope) = actor {
            entry = entry.with_actor(&scope.actor_id, &scope.tenant_id);
        }
        insert_audit(&mut tx, entry).await.map_err(repo_error)?;
        tx.commit().await.map_err(repo_error)?;

        match actor {
            Some(scope) => self.find_scoped(id, scope).await,
            None => self.find(id).await,
        }
    }

    /// Shared delete body; the same predicate strategy as [`SqliteStore::update_candidate_inner`].
    /// FK cascades remove conversations, messages, send records and follow-up
    /// tasks (the baseline measured all of them at 0 afterwards).
    async fn delete_candidate_inner(
        &self,
        id: &str,
        actor: Option<&Scope>,
    ) -> Result<bool, RepositoryError> {
        let mut tx = self.pool().begin().await.map_err(repo_error)?;

        let mut sql = "DELETE FROM candidates WHERE id = ?".to_string();
        if actor.is_some() {
            sql.push_str(" AND tenant_id = ?");
        }
        if actor.map(|scope| !scope.is_admin).unwrap_or(false) {
            sql.push_str(" AND owner_id = ?");
        }
        let mut delete = sqlx::query(sqlx::AssertSqlSafe(sql)).bind(id);
        if let Some(scope) = actor {
            delete = delete.bind(&scope.tenant_id);
            if !scope.is_admin {
                delete = delete.bind(&scope.actor_id);
            }
        }
        let deleted = delete.execute(&mut *tx).await.map_err(repo_error)?;
        if deleted.rows_affected() == 0 {
            // Missing id, or the row left the caller's scope before the delete.
            tx.rollback().await.map_err(repo_error)?;
            return Ok(false);
        }

        let mut entry = AuditEntry::new(
            "candidate.deleted",
            "candidate",
            id,
            "Deleted candidate and all dependent records",
        );
        if let Some(scope) = actor {
            entry = entry.with_actor(&scope.actor_id, &scope.tenant_id);
        }
        insert_audit(&mut tx, entry).await.map_err(repo_error)?;
        tx.commit().await.map_err(repo_error)?;
        Ok(true)
    }
    /// Shared insert for Local mode and authenticated mode; only the ownership
    /// stamps and the post-insert lookup differ.
    async fn insert_candidate(
        &self,
        new: NewCandidate,
        owner_id: &str,
        tenant_id: &str,
        scope: Option<&Scope>,
    ) -> Result<Candidate, RepositoryError> {
        let now = to_sql_timestamp(&Utc::now());
        let id = crate::store::new_uuid();

        let mut tx = self.pool().begin().await.map_err(repo_error)?;
        sqlx::query(concat!(
            "INSERT INTO candidates (id, name, source, position_id, experience_summary,",
            " skill_summary, expected_salary, expected_location, job_intention, status, notes,",
            " archived, created_at, updated_at, owner_id, tenant_id)",
            " VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?)"
        ))
        .bind(&id)
        .bind(&new.name)
        .bind(&new.source)
        .bind(&new.position_id)
        .bind(&new.experience_summary)
        .bind(&new.skill_summary)
        .bind(&new.expected_salary)
        .bind(&new.expected_location)
        .bind(&new.job_intention)
        .bind(new.status.as_str())
        .bind(&new.notes)
        .bind(&now)
        .bind(&now)
        .bind(owner_id)
        .bind(tenant_id)
        .execute(&mut *tx)
        .await
        .map_err(repo_error)?;

        insert_audit(
            &mut tx,
            AuditEntry::new("candidate.created", "candidate", &id, "Created candidate"),
        )
        .await
        .map_err(repo_error)?;
        tx.commit().await.map_err(repo_error)?;

        match scope {
            Some(scope) => self.find_scoped(&id, scope).await?,
            None => self.find(&id).await?,
        }
        .ok_or_else(|| RepositoryError::unavailable("inserted candidate disappeared"))
    }
}
