/**
 * R2.0 Phase 3 (IMPL-ICA-UIR2-PHASE3-R1.0) — Engagement third pane.
 * Candidate workflow context for the selected conversation: profile summary,
 * follow-up tasks, pending drafts and a compact AI draft generation flow.
 * Every section consumes real endpoints through the `backend` facade; panel
 * failures render inside the pane only and never break the conversation list
 * or timeline. Boundary unchanged: AI only drafts, approve/copy ≠ sent.
 */
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useAsync, useMutation } from '../../hooks/useAsync';
import { backend } from '../../services/backend';
import { Badge, EmptyState, ErrorBox, Loading, LocalTime, StatusBadge } from '../ui';
import { DRAFT_STATUS, FOLLOW_UP_TERMINAL_STATUSES } from '../../shared/statusVocabulary';
import type { AiEgressDisclosure, Candidate, Draft, FollowUpTask, MessageType, Tone } from '../../types';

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

/** Compact generation + review flow (real /drafts/generate + approve/reject/copy). */
function DraftGenerator({ candidateId, onDone }: { candidateId: string; onDone: () => void }) {
  const [messageType, setMessageType] = useState<MessageType>('greeting');
  const [tone, setTone] = useState<Tone>('friendly');
  const [instruction, setInstruction] = useState('');
  const [draft, setDraft] = useState<Draft | null>(null);
  const [copyNote, setCopyNote] = useState<string | null>(null);

  const generate = useMutation(async () => {
    setCopyNote(null);
    const created = await backend.drafts.generate({
      candidate_id: candidateId,
      message_type: messageType,
      tone,
      user_instruction: instruction || undefined,
    });
    setDraft(created);
    return created;
  });

  const review = useMutation(async (action: 'approve' | 'reject') => {
    if (!draft) return null;
    const updated =
      action === 'approve'
        ? await backend.drafts.approve(draft.id)
        : await backend.drafts.reject(draft.id);
    setDraft(updated);
    return updated;
  });

  const copy = useMutation(async () => {
    if (!draft) return null;
    const result = await backend.drafts.copy(draft.id);
    await navigator.clipboard.writeText(result.message_text);
    setCopyNote('已复制到剪贴板；发送由你在 IM 中手动完成。');
    return result;
  });

  return (
    <div className="workflow-generator mt-8">
      <div className="form-row two">
        <div>
          <label htmlFor="gen-message-type">消息类型</label>
          <select
            id="gen-message-type"
            value={messageType}
            onChange={(event) => setMessageType(event.target.value as MessageType)}
          >
            <option value="greeting">首次招呼</option>
            <option value="reply">回复</option>
            <option value="follow_up_question">追问</option>
            <option value="position_intro">岗位介绍</option>
            <option value="salary_talk">薪资沟通</option>
            <option value="interview_invite">约面</option>
            <option value="post_interview">面试后跟进</option>
            <option value="polite_follow_up">礼貌催复</option>
            <option value="decline_ack">婉谢</option>
          </select>
        </div>
        <div>
          <label htmlFor="gen-tone">语气</label>
          <select id="gen-tone" value={tone} onChange={(event) => setTone(event.target.value as Tone)}>
            <option value="formal">正式</option>
            <option value="friendly">友好</option>
            <option value="concise">简洁</option>
            <option value="warm">热忱</option>
          </select>
        </div>
      </div>
      <div className="form-row">
        <label htmlFor="gen-instruction">补充指令（可选）</label>
        <textarea
          id="gen-instruction"
          rows={2}
          value={instruction}
          onChange={(event) => setInstruction(event.target.value)}
          placeholder="例如：强调远程办公经验"
        />
      </div>
      <div className="actions">
        <button
          type="button"
          className="primary"
          onClick={() => void generate.run().catch(() => {})}
          disabled={generate.loading}
        >
          {generate.loading ? '生成中…' : '生成'}
        </button>
        <button type="button" onClick={onDone}>
          收起
        </button>
      </div>
      {generate.error && <ErrorBox message={generate.error} />}

      {draft && (
        <div className="workflow-draft-result mt-8">
          <div className="kv">
            <div>
              <span className="k">状态</span>
              <span className="v">
                <StatusBadge status={draft.status} />
              </span>
            </div>
            <div>
              <span className="k">模型</span>
              <span className="v">{draft.model ?? '—'}</span>
            </div>
          </div>
          <p className="workflow-draft-text">{draft.message_text}</p>
          {draft.uncertainties.length > 0 && (
            <div className="warning-box compact">
              不确定项：{draft.uncertainties.join('；')}
            </div>
          )}
          {draft.warnings.length > 0 && (
            <div className="warning-box compact">风险提示：{draft.warnings.join('；')}</div>
          )}
          <div className="actions">
            <button
              type="button"
              className="primary"
              onClick={() => void review.run('approve').catch(() => {})}
              disabled={review.loading || draft.status !== DRAFT_STATUS.Generated}
            >
              {review.loading ? '处理中…' : '批准'}
            </button>
            <button
              type="button"
              onClick={() => void review.run('reject').catch(() => {})}
              disabled={review.loading || draft.status !== DRAFT_STATUS.Generated}
            >
              拒绝
            </button>
            <button
              type="button"
              onClick={() => void copy.run().catch(() => {})}
              disabled={copy.loading}
            >
              {copy.loading ? '复制中…' : '复制正文'}
            </button>
          </div>
          {review.error && <ErrorBox message={review.error} />}
          {copy.error && <ErrorBox message={copy.error} />}
          {copyNote && (
            <div className="notice" aria-live="polite">
              {copyNote}
            </div>
          )}
          <p className="muted small mb-0">批准 / 复制 ≠ 已发送；发送由你手动完成。</p>
        </div>
      )}
    </div>
  );
}
