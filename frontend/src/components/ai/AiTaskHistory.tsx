/**
 * R2.0 Phase 4 (IMPL-ICA-UIR2-PHASE4-R1.0) — AI task history: every draft is
 * an AI task with a real status chain (generated → edited/approved/rejected →
 * copied), model attribution and token/cost accounting. This surfaces the
 * full lifecycle instead of only the pending slice.
 */
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useAsync } from '../../hooks/useAsync';
import { backend } from '../../services/backend';
import { EmptyState, ErrorBox, Loading, LocalTime, StatusBadge } from '../ui';
import { DRAFT_STATUS } from '../../shared/statusVocabulary';
import type { DraftStatus } from '../../types';

const STATUS_FILTERS: { value: '' | DraftStatus; label: string }[] = [
  { value: '', label: '全部状态' },
  { value: DRAFT_STATUS.Generated, label: '已生成 · 待审核' },
  { value: DRAFT_STATUS.Edited, label: '人工编辑中' },
  { value: DRAFT_STATUS.Approved, label: '已批准' },
  { value: DRAFT_STATUS.Copied, label: '已复制' },
  { value: DRAFT_STATUS.Rejected, label: '已拒绝' },
];

export function AiTaskHistory() {
  const drafts = useAsync(() => backend.drafts.list(), []);
  const [statusFilter, setStatusFilter] = useState<'' | DraftStatus>('');

  if (drafts.loading) return <Loading />;
  if (drafts.error) return <ErrorBox message={drafts.error} />;
  if (!drafts.data) return null;

  const rows = drafts.data.items.filter((d) => !statusFilter || d.status === statusFilter);

  return (
    <>
      <div className="toolbar">
        <select
          aria-label="按状态筛选任务历史"
          value={statusFilter}
          onChange={(event) => setStatusFilter(event.target.value as '' | DraftStatus)}
        >
          {STATUS_FILTERS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
        <span className="muted small">{rows.length} 条</span>
      </div>
      {rows.length === 0 ? (
        <EmptyState message="没有匹配的 AI 任务记录" />
      ) : (
        <table>
          <thead>
            <tr>
              <th>时间</th>
              <th>类型</th>
              <th>状态</th>
              <th>模型</th>
              <th>tokens</th>
              <th>成本（分）</th>
              <th>操作</th>
            </tr>
          </thead>
          <tbody>
            {rows.slice(0, 20).map((draft) => (
              <tr key={draft.id}>
                <td className="muted small">
                  <LocalTime value={draft.created_at} />
                </td>
                <td className="muted small">{draft.message_type}</td>
                <td>
                  <StatusBadge status={draft.status} />
                </td>
                <td className="muted small">{draft.model ?? '—'}</td>
                <td className="num">
                  {draft.prompt_tokens === null && draft.completion_tokens === null
                    ? '—'
                    : `${draft.prompt_tokens ?? 0}+${draft.completion_tokens ?? 0}`}
                </td>
                <td className="num">{draft.cost_cents ?? '—'}</td>
                <td>
                  <Link className="small" to="/drafts">
                    去审核
                  </Link>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </>
  );
}
