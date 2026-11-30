/**
 * R2.0 shell — per-route context sources for the right panel.
 * Every entry renders REAL backend data through the `backend` facade;
 * routes without a meaningful context fall back to the AI status card.
 * No fake AI insight is ever rendered (Phase 0 audit §4).
 */
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { backend } from '../../services/backend';
import { useAsync } from '../../hooks/useAsync';
import { ErrorBox, Loading, StatusBadge } from '../../components/ui';
import type { Candidate, ContextPreview } from '../../types';

/** Fallback: AI entry card (real model summary + links, no fake insight). */
export function AiContextCard() {
  const models = useAsync(() => backend.ai.listModels(), []);
  return (
    <section className="context-card">
      <h3>AI 助手</h3>
      {models.loading && <Loading label="加载模型状态…" />}
      {models.error && <ErrorBox message={models.error} />}
      {models.data && (
        <div className="kv">
          <div>
            <span className="k">已配置模型</span>
            <span className="v num">{models.data.models.length}</span>
          </div>
          <div>
            <span className="k">默认模型</span>
            <span className="v">
              {models.data.models.find((model) => model.is_default)?.display_name ?? '未设置'}
            </span>
          </div>
        </div>
      )}
      <p className="muted small">AI 只起草与辅助分析；发送与业务写入始终由你手动完成。</p>
      <div className="actions">
        <Link className="btn" to="/ai-workspace">AI 工作空间</Link>
        <Link className="btn" to="/drafts">草稿审核</Link>
      </div>
    </section>
  );
}

/** Overview — dashboard aggregates as quick-glance rows. */
function DashboardContext() {
  const dashboard = useAsync(() => backend.dashboard.get(), []);
  return (
    <section className="context-card">
      <h3>工作概览</h3>
      {dashboard.loading && <Loading />}
      {dashboard.error && <ErrorBox message={dashboard.error} />}
      {dashboard.data && (
        <div className="kv">
          <div>
            <span className="k">候选人总数</span>
            <span className="v num">{dashboard.data.candidate_total}</span>
          </div>
          <div>
            <span className="k">进行中跟进</span>
            <span className="v num">{dashboard.data.active_follow_up_count}</span>
          </div>
          <div>
            <span className="k">待审草稿</span>
            <span className="v num">{dashboard.data.pending_draft_count}</span>
          </div>
          <div>
            <span className="k">开放岗位</span>
            <span className="v num">{dashboard.data.open_position_count}</span>
          </div>
        </div>
      )}
    </section>
  );
}

/** Talent — candidate profile + AI context preview (real redaction summary). */
function CandidateContext({ candidateId }: { candidateId: string }) {
  const detail = useAsync(
    () =>
      Promise.all([
        backend.candidates.get(candidateId),
        backend.candidates.context(candidateId),
      ]),
    [candidateId],
  );
  return (
    <section className="context-card">
      <h3>候选人上下文</h3>
      {detail.loading && <Loading />}
      {detail.error && <ErrorBox message={detail.error} />}
      {detail.data && (
        <CandidateRows candidate={detail.data[0]} preview={detail.data[1]} />
      )}
      <div className="actions">
        <Link className="btn" to={`/candidates/${candidateId}`}>完整档案</Link>
      </div>
    </section>
  );
}

function CandidateRows({
  candidate,
  preview,
}: {
  candidate: Candidate;
  preview: ContextPreview;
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
          <span className="v">{hasPosition ? String(preview.position_summary.name ?? '—') : '—'}</span>
        </div>
        <div>
          <span className="k">沟通条数</span>
          <span className="v num">{preview.message_count}</span>
        </div>
      </div>
      {preview.notes.length > 0 && (
        <ul className="context-notes">
          {preview.notes.slice(0, 3).map((note, index) => (
            <li key={index}>{note}</li>
          ))}
        </ul>
      )}
      {preview.unknowns.length > 0 && (
        <p className="muted small">
          待确认 {preview.unknowns.length} 项 · 冲突 {preview.conflicts.length} 项
        </p>
      )}
    </>
  );
}

interface ContextEntry {
  key: string;
  /** match[1] carries the first capture group when the pattern has one. */
  render: (match: RegExpExecArray) => ReactNode;
}

const ENTRIES: Array<{ pattern: RegExp; entry: ContextEntry }> = [
  { pattern: /^\/$/, entry: { key: 'dashboard', render: () => <DashboardContext /> } },
  {
    pattern: /^\/candidates\/([^/]+)$/,
    entry: {
      key: 'candidate',
      render: (match) => <CandidateContext candidateId={match[1]} />,
    },
  },
];

/** Resolve the panel content for a pathname (null → fallback card). */
export function contextFor(pathname: string): { entry: ContextEntry; match: RegExpExecArray } | null {
  for (const { pattern, entry } of ENTRIES) {
    const match = pattern.exec(pathname);
    if (match) return { entry, match };
  }
  return null;
}
