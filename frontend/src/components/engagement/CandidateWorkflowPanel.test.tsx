import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { CandidateWorkflowPanel } from './CandidateWorkflowPanel';
import { backend } from '../../services/backend';
import type { Candidate, Draft, FollowUpTask } from '../../types';

function makeCandidate(): Candidate {
  return {
    id: 'cand-1',
    name: '张三',
    source: 'manual',
    position_id: 'pos-1',
    experience_summary: null,
    skill_summary: null,
    expected_salary: '20-30k',
    expected_location: null,
    job_intention: null,
    notes: null,
    status: 'Contacted',
    archived: false,
    created_at: '2026-11-30T00:00:00Z',
    updated_at: '2026-11-30T00:00:00Z',
    position_name: '前端工程师',
    message_count: 2,
    active_follow_up_count: 1,
  };
}

function makeTask(status: FollowUpTask['status']): FollowUpTask {
  return {
    id: `task-${status}`,
    candidate_id: 'cand-1',
    candidate_name: '张三',
    position_id: null,
    status,
    objective: '首次跟进',
    reason: null,
    block_reason: null,
    recommended_at: '2026-11-30T09:00:00Z',
    expires_at: null,
    last_follow_up_at: null,
    follow_up_count: 0,
    completed_at: null,
    result_type: null,
    result_note: null,
    result_recorded_at: null,
    created_at: '2026-11-30T00:00:00Z',
    updated_at: '2026-11-30T00:00:00Z',
  };
}

function makeDraft(status: Draft['status']): Draft {
  return {
    id: `draft-${status}`,
    candidate_id: 'cand-1',
    task_id: null,
    message_type: 'greeting',
    tone: 'friendly',
    status,
    objective: null,
    message_text: '您好，想和您聊聊这个岗位。',
    alternatives: [],
    context_references: [],
    uncertainties: ['期望薪资未知'],
    warnings: [],
    validation_status: 'Passed',
    validation_messages: [],
    quality_status: null,
    provider: null,
    model: 'glm-4-flash',
    prompt_version: null,
    is_edited: false,
    approved_at: null,
    copied_at: null,
    rejected_at: null,
    created_at: '2026-11-30T00:00:00Z',
    updated_at: '2026-11-30T00:00:00Z',
    draft_group_id: null,
    routing_decision_json: null,
    routing_tier: null,
    routing_reason: null,
    cost_cents: null,
    prompt_tokens: null,
    completion_tokens: null,
  };
}

function makeEgress(consentGranted = true) {
  return {
    enabled: true,
    consent_granted: consentGranted,
    provider: 'openai_compatible',
    model: 'glm-4-flash',
    base_url: 'http://127.0.0.1:9',
    masked_fields: [],
    include_candidate_name: false,
    notice: '',
  };
}

function renderPanel(candidateId: string | null) {
  return render(
    <MemoryRouter>
      <CandidateWorkflowPanel candidateId={candidateId} />
    </MemoryRouter>,
  );
}

beforeEach(() => {
  vi.spyOn(backend.candidates, 'get').mockResolvedValue(makeCandidate());
  vi.spyOn(backend.followUps, 'list').mockResolvedValue({
    items: [makeTask('Pending'), makeTask('Completed')],
    total: 2,
    offset: 0,
    limit: 50,
    has_more: false,
  });
  vi.spyOn(backend.drafts, 'list').mockResolvedValue({
    items: [makeDraft('generated'), makeDraft('approved')],
    total: 2,
    offset: 0,
    limit: 50,
    has_more: false,
  });
  vi.spyOn(backend.settings, 'getAiEgress').mockResolvedValue(makeEgress());
});

describe('CandidateWorkflowPanel — 候选人工作流栏', () => {
  it('未选择会话时显示空态且不触达后端', async () => {
    const getSpy = vi.spyOn(backend.candidates, 'get').mockResolvedValue(makeCandidate());
    renderPanel(null);
    expect(await screen.findByText('选择会话后查看候选人上下文')).toBeInTheDocument();
    expect(getSpy).not.toHaveBeenCalled();
  });

  it('渲染档案摘要、进行中跟进（过滤终态）与草稿计数', async () => {
    renderPanel('cand-1');
    expect(await screen.findByText('候选人工作流')).toBeInTheDocument();
    expect(await screen.findByText('张三')).toBeInTheDocument();
    expect(screen.getByText('20-30k')).toBeInTheDocument();
    // Pending 显示，Completed（终态）被过滤
    expect(screen.getByText('Pending')).toBeInTheDocument();
    expect(screen.queryByText('Completed')).not.toBeInTheDocument();
    // 草稿计数：待审 1 / 已审 1（kv 行定位，避免与徽章文案冲突）
    const pendingRow = screen.getAllByText('待审核').length;
    expect(pendingRow).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('已审核').closest('.kv > div')).toHaveTextContent('1');
    expect(screen.getByText('AI 出网已同意：openai_compatible / glm-4-flash')).toBeInTheDocument();
  });

  it('未同意出网时生成按钮禁用', async () => {
    vi.spyOn(backend.settings, 'getAiEgress').mockResolvedValue(makeEgress(false));
    renderPanel('cand-1');
    const button = await screen.findByRole('button', { name: '生成草稿' });
    expect(button).toBeDisabled();
    expect(screen.getByText(/AI 出网未同意/)).toBeInTheDocument();
  });

  it('生成草稿 → 展示结果 → 批准走真实端点', async () => {
    const user = userEvent.setup();
    const generated = makeDraft('generated');
    const approved = { ...generated, status: 'approved' as const };
    const generateSpy = vi.spyOn(backend.drafts, 'generate').mockResolvedValue(generated);
    const approveSpy = vi.spyOn(backend.drafts, 'approve').mockResolvedValue(approved);

    renderPanel('cand-1');
    await user.click(await screen.findByRole('button', { name: '生成草稿' }));
    await user.click(screen.getByRole('button', { name: '生成' }));

    await screen.findByText('您好，想和您聊聊这个岗位。');
    expect(generateSpy).toHaveBeenCalledWith({
      candidate_id: 'cand-1',
      message_type: 'greeting',
      tone: 'friendly',
      user_instruction: undefined,
    });
    expect(screen.getByText('不确定项：期望薪资未知')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: '批准' }));
    await waitFor(() => expect(approveSpy).toHaveBeenCalledWith('draft-generated'));
    // 批准后状态刷新为 approved（badge 更新，按钮禁用）
    await waitFor(() => {
      expect(screen.getByRole('button', { name: '批准' })).toBeDisabled();
    });
  });

  it('复制正文走 drafts.copy 并写剪贴板', async () => {
    const user = userEvent.setup();
    vi.spyOn(backend.drafts, 'generate').mockResolvedValue(makeDraft('generated'));
    const copySpy = vi
      .spyOn(backend.drafts, 'copy')
      .mockResolvedValue({ draft_id: 'draft-generated', message_text: '正文', copied_at: '', note: '' });
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText },
      configurable: true,
    });

    renderPanel('cand-1');
    await user.click(await screen.findByRole('button', { name: '生成草稿' }));
    await user.click(screen.getByRole('button', { name: '生成' }));
    await screen.findByText('您好，想和您聊聊这个岗位。');
    await user.click(screen.getByRole('button', { name: '复制正文' }));
    expect(copySpy).toHaveBeenCalledWith('draft-generated');
    expect(writeText).toHaveBeenCalledWith('正文');
    expect(
      await screen.findByText('已复制到剪贴板；发送由你在 IM 中手动完成。'),
    ).toBeInTheDocument();
  });
});
