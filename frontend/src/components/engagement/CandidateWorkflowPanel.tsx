/**
 * R2.0 Phase 3 (IMPL-ICA-UIR2-PHASE3-R1.0) — Engagement third pane.
 * Candidate workflow context for the selected conversation: profile summary,
 * follow-up tasks, pending drafts and the shared compact AI draft generator
 * (Phase 4: extracted to components/ai/DraftGenerator). Every section renders
 * REAL backend data through the `backend` facade; panel failures render inside
 * the pane only and never break the conversation list or timeline.
 * Boundary unchanged: AI only drafts, approve/copy ≠ sent.
 */
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useAsync } from '../../hooks/useAsync';
import { backend } from '../../services/backend';
import { Badge, EmptyState, ErrorBox, Loading, LocalTime, StatusBadge } from '../ui';
import { DraftGenerator } from '../ai/DraftGenerator';
import { DRAFT_STATUS, FOLLOW_UP_TERMINAL_STATUSES } from '../../shared/statusVocabulary';
import type { AiEgressDisclosure, Candidate, Draft, FollowUpTask } from '../../types';

const PREVIEW_COUNT = 3;

export function CandidateWorkflowPanel({ candidateId }: { candidateId: string | null }) {
  const [generatingOpen, setGeneratingOpen] = useState(false);
  const detail = useAsync(
    () =>
      candidateId
        ? Promise.all([
            backend.candidates.get(candidateId),
            backend.followUps.list({ candidate_id: candidateId }),
            backend.drafts.list({ candidate_id: candidateId }),
            backend.settings.getAiEgress(),
          ])
        : Promise.resolve(null),
    [candidateId],
  );

  if (!candidateId) {
    return (
      <aside className="workflow-aside" aria-label="候选人工作流">
        <div className="card">
          <div className="card-head">
            <h2>候选人工作流</h2>
          </div>
          <EmptyState message="选择会话后查看候选人上下文" />
        </div>
      </aside>
    );
  }

  return (
    <aside className="workflow-aside" aria-label="候选人工作流">
      <div className="card">
        <div className="card-head">
          <h2>候选人工作流</h2>
          <Link className="small" to={`/candidates/${candidateId}`}>
            完整档案 →
          </Link>
        </div>
        {detail.loading && <Loading />}
        {detail.error && <ErrorBox message={detail.error} />}
        {detail.data && (
          <WorkflowBody
            candidate={detail.data[0]}
            followUps={detail.data[1]}
            drafts={detail.data[2]}
            egress={detail.data[3]}
            generatingOpen={generatingOpen}
            onToggleGenerating={() => setGeneratingOpen((open) => !open)}
          />
        )}
      </div>
    </aside>
  );
}

function WorkflowBody({
  candidate,
  followUps,
  drafts,
  egress,
  generatingOpen,
  onToggleGenerating,
}: {
  candidate: Candidate;
  followUps: { items: FollowUpTask[] };
  drafts: { items: Draft[] };
  egress: AiEgressDisclosure;
  generatingOpen: boolean;
  onToggleGenerating: () => void;
}) {
  const activeTasks = followUps.items.filter(
    (task) => !FOLLOW_UP_TERMINAL_STATUSES.includes(task.status),
  );
  const pendingDrafts = drafts.items.filter((draft) => draft.status === DRAFT_STATUS.Generated);
  const reviewedCount = drafts.items.length - pendingDrafts.length;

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
          <span className="v">{candidate.position_name ?? '—'}</span>
        </div>
        <div>
          <span className="k">期望薪资</span>
          <span className="v">{candidate.expected_salary ?? '—'}</span>
        </div>
      </div>

      <h3>跟进任务</h3>
      {activeTasks.length === 0 ? (
        <EmptyState message="暂无进行中的跟进" />
      ) : (
        <ul className="plain">
          {activeTasks.slice(0, PREVIEW_COUNT).map((task) => (
            <li key={task.id}>
              <StatusBadge status={task.status} />{' '}
              <span className="muted small">
                {task.recommended_at ? (
                  <LocalTime value={task.recommended_at} />
                ) : (
                  task.objective ?? '未设定目标'
                )}
              </span>
            </li>
          ))}
        </ul>
      )}
      <Link className="small" to="/follow-ups">
        到 Follow-ups 处理 →
      </Link>

      <h3>AI 草稿</h3>
      <div className="kv">
        <div>
          <span className="k">待审核</span>
          <span className="v num">{pendingDrafts.length}</span>
        </div>
        <div>
          <span className="k">已审核</span>
          <span className="v num">{reviewedCount}</span>
        </div>
      </div>
      {pendingDrafts.length === 0 ? (
        <EmptyState message="没有待审核的草稿" />
      ) : (
        <ul className="plain">
          {pendingDrafts.slice(0, PREVIEW_COUNT).map((draft) => (
            <li key={draft.id}>
              <Link className="small" to="/drafts">
                {draft.objective ?? '沟通草稿'} →
              </Link>{' '}
              <Badge tone="warn">待审核</Badge>
            </li>
          ))}
        </ul>
      )}

      <h3>生成沟通草稿</h3>
      <p className="muted small mb-0">
        {egress.consent_granted
          ? `AI 出网已同意：${egress.provider} / ${egress.model}`
          : 'AI 出网未同意：生成前需在「系统设置 → 隐私与安全」确认披露。'}
      </p>
      {!generatingOpen ? (
        <div className="actions mt-8">
          <button type="button" onClick={onToggleGenerating} disabled={!egress.consent_granted}>
            生成草稿
          </button>
        </div>
      ) : (
        <DraftGenerator candidateId={candidate.id} onDone={onToggleGenerating} />
      )}
    </>
  );
}

