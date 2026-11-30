/**
 * R2.0 Phase 2 (IMPL-ICA-UIR2-PHASE2-R1.0) — Talent workspace right pane.
 * Read-only profile preview fed by three REAL endpoints (get/context/timeline);
 * failures render inside the pane only and never affect the list column.
 */
import { Link } from 'react-router-dom';
import { useAsync } from '../../hooks/useAsync';
import { backend } from '../../services/backend';
import { EmptyState, ErrorBox, Loading, LocalTime, StatusBadge } from '../ui';
import type { Candidate, ContextPreview, TimelineEntry } from '../../types';

const TIMELINE_PREVIEW_COUNT = 3;

export function CandidateSummaryPanel({ candidateId }: { candidateId: string | null }) {
  // Null-guard inside the loader: useAsync always runs on mount, and the
  // empty-selection state must not hit the backend.
  const detail = useAsync(
    () =>
      candidateId
        ? Promise.all([
            backend.candidates.get(candidateId),
            backend.candidates.context(candidateId),
            backend.candidates.timeline(candidateId),
          ])
        : Promise.resolve(null),
    [candidateId],
  );

  if (!candidateId) {
    return (
      <aside className="talent-aside" aria-label="候选人档案预览">
        <div className="card">
          <div className="card-head">
            <h2>档案预览</h2>
          </div>
          <EmptyState message="选择候选人查看档案预览" />
        </div>
      </aside>
    );
  }

  return (
    <aside className="talent-aside" aria-label="候选人档案预览">
      <div className="card">
        <div className="card-head">
          <h2>档案预览</h2>
          <Link className="small" to={`/candidates/${candidateId}`}>
            完整档案 →
          </Link>
        </div>
        {detail.loading && <Loading />}
        {detail.error && <ErrorBox message={detail.error} />}
        {detail.data && (
          <CandidateSummary
            candidate={detail.data[0]}
            preview={detail.data[1]}
            timeline={detail.data[2]}
          />
        )}
      </div>
    </aside>
  );
}

function CandidateSummary({
  candidate,
  preview,
  timeline,
}: {
  candidate: Candidate;
  preview: ContextPreview;
  timeline: TimelineEntry[];
}) {
  const hasPosition =
    preview.position_summary && Object.keys(preview.position_summary).length > 0;
  return (
    <>
      <div className="kv">
        <div>
          <span className="k">姓名</span>
          <span className="v">{candidate.name}</span>
        </div>
        <div>
          <span className="k">状态</span>
          <span className="v">
            <StatusBadge status={candidate.status} />
          </span>
        </div>
        <div>
          <span className="k">关联岗位</span>
          <span className="v">{candidate.position_name ?? (hasPosition ? String(preview.position_summary.name ?? '—') : '—')}</span>
        </div>
        <div>
          <span className="k">期望薪资</span>
          <span className="v">{candidate.expected_salary ?? '—'}</span>
        </div>
        <div>
          <span className="k">期望地点</span>
          <span className="v">{candidate.expected_location ?? '—'}</span>
        </div>
        <div>
          <span className="k">求职意向</span>
          <span className="v">{candidate.job_intention ?? '—'}</span>
        </div>
      </div>
      {candidate.skill_summary && (
        <p className="muted small mt-10 mb-0">技能：{candidate.skill_summary}</p>
      )}
      <h3 className="mt-12">沟通上下文</h3>
      <div className="kv">
        <div>
          <span className="k">沟通条数</span>
          <span className="v num">{preview.message_count}</span>
        </div>
      </div>
      {preview.notes.length > 0 && (
        <ul className="plain">
          {preview.notes.slice(0, 3).map((note, index) => (
            <li key={index} className="muted small">{note}</li>
          ))}
        </ul>
      )}
      {preview.unknowns.length > 0 && (
        <p className="muted small mb-0">
          待确认 {preview.unknowns.length} 项 · 冲突 {preview.conflicts.length} 项
          {preview.redaction_applied.length > 0 && ` · 已脱敏 ${preview.redaction_applied.length} 类字段`}
        </p>
      )}
      <h3 className="mt-12">最近动态</h3>
      {timeline.length === 0 ? (
        <EmptyState message="暂无时间线记录" />
      ) : (
        <ul className="plain">
          {timeline.slice(0, TIMELINE_PREVIEW_COUNT).map((entry) => (
            <li key={entry.id}>
              <span className="muted small">
                <LocalTime value={entry.message_time ?? entry.created_at} />
              </span>
              <div>{entry.content.length > 80 ? `${entry.content.slice(0, 80)}…` : entry.content}</div>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
