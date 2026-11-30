/**
 * R2.0 Phase 4 (IMPL-ICA-UIR2-PHASE4-R1.0) — shared compact AI draft
 * generator, usable from the Engagement workflow panel (candidate context)
 * and from Follow-ups (with task linkage). Self-contained: it loads the AI
 * egress disclosure itself and refuses to generate without consent.
 * Boundary unchanged: AI only drafts, approve/copy ≠ sent.
 */
import { useState } from 'react';
import { useAsync, useMutation } from '../../hooks/useAsync';
import { backend } from '../../services/backend';
import { ErrorBox, Loading, StatusBadge } from '../ui';
import { DRAFT_STATUS } from '../../shared/statusVocabulary';
import type { Draft, MessageType, Tone } from '../../types';

export function DraftGenerator({
  candidateId,
  taskId,
  onDone,
}: {
  candidateId: string;
  /** When set, the generated draft is linked to that follow-up task. */
  taskId?: string;
  onDone?: () => void;
}) {
  const egress = useAsync(() => backend.settings.getAiEgress(), []);
  const [messageType, setMessageType] = useState<MessageType>('greeting');
  const [tone, setTone] = useState<Tone>('friendly');
  const [instruction, setInstruction] = useState('');
  const [draft, setDraft] = useState<Draft | null>(null);
  const [copyNote, setCopyNote] = useState<string | null>(null);

  const generate = useMutation(async () => {
    setCopyNote(null);
    const created = await backend.drafts.generate({
      candidate_id: candidateId,
      task_id: taskId,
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

  if (egress.loading) return <Loading label="加载 AI 出网状态…" />;
  if (egress.error) return <ErrorBox message={egress.error} />;
  if (!egress.data) return null;

  const consentGranted = egress.data.consent_granted;

  return (
    <div className="workflow-generator mt-8">
      <p className="muted small mb-0">
        {consentGranted
          ? `AI 出网已同意：${egress.data.provider} / ${egress.data.model}`
          : 'AI 出网未同意：生成前需在「系统设置 → 隐私与安全」确认披露。'}
      </p>
      {consentGranted && (
        <>
          <div className="form-row two">
            <div>
              <label htmlFor={`gen-message-type-${taskId ?? 'x'}`}>消息类型</label>
              <select
                id={`gen-message-type-${taskId ?? 'x'}`}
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
              <label htmlFor={`gen-tone-${taskId ?? 'x'}`}>语气</label>
              <select
                id={`gen-tone-${taskId ?? 'x'}`}
                value={tone}
                onChange={(event) => setTone(event.target.value as Tone)}
              >
                <option value="formal">正式</option>
                <option value="friendly">友好</option>
                <option value="concise">简洁</option>
                <option value="warm">热忱</option>
              </select>
            </div>
          </div>
          <div className="form-row">
            <label htmlFor={`gen-instruction-${taskId ?? 'x'}`}>补充指令（可选）</label>
            <textarea
              id={`gen-instruction-${taskId ?? 'x'}`}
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
            {onDone && (
              <button type="button" onClick={onDone}>
                收起
              </button>
            )}
          </div>
          {generate.error && <ErrorBox message={generate.error} />}
        </>
      )}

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
