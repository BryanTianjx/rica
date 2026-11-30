/**
 * R2.0 Phase 2 (IMPL-ICA-UIR2-PHASE2-R1.0) — Recruitment pipeline board.
 * Columns are the REAL 9-state candidate vocabulary (CANDIDATE_STATUSES); no
 * invented stages, no drag-and-drop status change (no backend endpoint
 * semantics for it). One list fetch, client-side grouping, honest empty
 * columns. Cards navigate to the candidate profile.
 */
import { Link } from 'react-router-dom';
import { useAsync } from '../../hooks/useAsync';
import { backend } from '../../services/backend';
import { EmptyState, ErrorBox, Loading, StatusBadge } from '../ui';
import { CANDIDATE_STATUSES, toneForStatus } from '../../shared/statusVocabulary';
import type { Candidate } from '../../types';

const BOARD_FETCH_LIMIT = 200;

export function CandidatePipelineBoard({ positionId }: { positionId: string | null }) {
  const candidates = useAsync(
    () =>
      backend.candidates.list({
        position_id: positionId ?? undefined,
        limit: BOARD_FETCH_LIMIT,
      }),
    [positionId],
  );

  if (candidates.loading) return <Loading />;
  if (candidates.error) return <ErrorBox message={candidates.error} />;
  if (!candidates.data) return <EmptyState message="没有可显示的数据" />;

  const byStatus = new Map<string, Candidate[]>();
  for (const status of CANDIDATE_STATUSES) byStatus.set(status, []);
  for (const candidate of candidates.data.items) {
    byStatus.get(candidate.status)?.push(candidate);
  }

  return (
    <div className="board-scroll">
      <div className="board" role="list" aria-label="候选人管线看板">
        {CANDIDATE_STATUSES.map((status) => {
          const column = byStatus.get(status) ?? [];
          // Inline ternary with static literals per branch: the C1 reuse gate
          // resolves each branch against index.css (variables are opaque to it).
          const tone = toneForStatus(status);
          return (
            <section className="board-column" key={status} role="listitem" aria-label={`${status} 列`}>
              <div
                className={
                  tone === 'ok'
                    ? 'board-column-head ok'
                    : tone === 'warn'
                      ? 'board-column-head warn'
                      : tone === 'bad'
                        ? 'board-column-head bad'
                        : 'board-column-head default'
                }
              >
                <StatusBadge status={status} />
                <span className="num">{column.length}</span>
              </div>
              {column.length === 0 ? (
                <div className="board-empty">暂无候选人</div>
              ) : (
                column.map((candidate) => (
                  <Link className="board-card" key={candidate.id} to={`/candidates/${candidate.id}`}>
                    <span className="board-card-name">{candidate.name}</span>
                    <span className="muted small">{candidate.position_name ?? '未关联岗位'}</span>
                    <span className="muted small num">
                      消息 {candidate.message_count} · 跟进中 {candidate.active_follow_up_count}
                    </span>
                  </Link>
                ))
              )}
            </section>
          );
        })}
      </div>
      {candidates.data.items.length >= BOARD_FETCH_LIMIT && (
        <p className="muted small">已显示前 {BOARD_FETCH_LIMIT} 位候选人；请用筛选缩小范围。</p>
      )}
    </div>
  );
}
