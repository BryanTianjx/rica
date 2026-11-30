import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { AiWorkspacePage } from './AiWorkspacePage';
import { backend } from '../services/backend';

const model = {
  model_id: 'a/b:c', display_name: 'Model A', provider_type: 'openai',
  base_url: 'https://example.com', quality_tier: 'standard', enabled: true,
  is_default: true, source: 'database', api_key_configured: true,
} as never;

beforeEach(() => {
  vi.spyOn(backend.ai, 'listModels').mockResolvedValue({ models: [model], routing: {} } as never);
  vi.spyOn(backend.ai, 'getRouting').mockResolvedValue({ routing: { message_new: 'standard' } });
  vi.spyOn(backend.settings, 'getAiEgress').mockResolvedValue({
    enabled: false, consent_granted: false, provider: 'x', model: 'y', base_url: '',
    masked_fields: ['姓名'], include_candidate_name: false, notice: 'AI 出网默认关闭',
  });
  vi.spyOn(backend.drafts, 'list').mockResolvedValue({ items: [], total: 0, offset: 0, limit: 20, has_more: false } as never);
});

describe('AiWorkspacePage — 真实契约聚合', () => {
  it('shows model, egress boundary and draft-review entry', async () => {
    render(<MemoryRouter><AiWorkspacePage /></MemoryRouter>);
    expect(await screen.findByRole('heading', { name: 'AI 工作空间' })).toBeInTheDocument();
    expect(await screen.findByRole('heading', { name: 'AI 服务状态' })).toBeInTheDocument();
    expect(await screen.findByRole('heading', { name: '出网与隐私边界' })).toBeInTheDocument();
    expect(await screen.findByRole('link', { name: '打开草稿审核' })).toHaveAttribute('href', '/drafts');
    expect(screen.getByText(/Approved 只表示人工批准/)).toBeInTheDocument();
  });

  it('degrades gracefully when AI services fail (business pages stay usable)', async () => {
    vi.spyOn(backend.ai, 'listModels').mockRejectedValue(new Error('AI 服务不可用'));
    render(<MemoryRouter><AiWorkspacePage /></MemoryRouter>);
    expect(await screen.findByRole('heading', { name: 'AI 工作空间' })).toBeInTheDocument();
    expect(await screen.findByText(/部分数据不可用/)).toBeInTheDocument();
  });
});

// ── R2.0 Phase 4：成本与预算 + AI 任务历史 ───────────────────────────────

function makeUsage() {
  return {
    today: {
      total_cost_cents: 12,
      total_prompt_tokens: 871,
      total_completion_tokens: 506,
      request_count: 1,
      daily_budget_cents: 1000,
      remaining_cents: 988,
      budget_utilization: 2,
      tier_downgrade_active: false,
    },
    history: [{ date: '2026-11-30', total_cost_cents: 12, request_count: 1, by_model: [] }],
    by_model_all_time: [{ model_id: 'nvidia/nemotron-3-ultra', total_cost_cents: 12, total_requests: 1 }],
  };
}

function makeBudget() {
  return {
    daily_budget_cents: 1000,
    warning_threshold: 90,
    today_spend_cents: 12,
    remaining_cents: 988,
    status: 'ok' as const,
  };
}

describe('AiWorkspacePage — 成本与预算（既有 /ai/usage、/ai/budget 端点）', () => {
  beforeEach(() => {
    vi.spyOn(backend.ai, 'getUsage').mockResolvedValue(makeUsage());
    vi.spyOn(backend.ai, 'getBudget').mockResolvedValue(makeBudget());
  });

  it('渲染今日用量、利用率进度条与近 7 天/按模型表', async () => {
    render(<MemoryRouter><AiWorkspacePage /></MemoryRouter>);
    expect(await screen.findByRole('heading', { name: '成本与预算' })).toBeInTheDocument();
    expect(await screen.findByText('今日请求')).toBeInTheDocument();
    expect(screen.getByRole('progressbar', { name: '今日预算利用率' })).toHaveAttribute('aria-valuenow', '2');
    expect(document.querySelector('.usage-meter-fill.ok')).not.toBeNull();
    expect(screen.getByText('2026-11-30')).toBeInTheDocument();
    expect(screen.getByText('nvidia/nemotron-3-ultra')).toBeInTheDocument();
  });

  it('超限时进度条转为 exceeded 色', async () => {
    vi.spyOn(backend.ai, 'getUsage').mockResolvedValue({
      ...makeUsage(),
      today: { ...makeUsage().today, budget_utilization: 120, tier_downgrade_active: true },
    });
    vi.spyOn(backend.ai, 'getBudget').mockResolvedValue({ ...makeBudget(), status: 'exceeded' });
    render(<MemoryRouter><AiWorkspacePage /></MemoryRouter>);
    expect(await screen.findByText('已超限')).toBeInTheDocument();
    expect(document.querySelector('.usage-meter-fill.exceeded')).not.toBeNull();
    expect(await screen.findByText(/质量档位已自动降级/)).toBeInTheDocument();
  });

  it('预算编辑提交 PATCH 后刷新', async () => {
    const user = (await import('@testing-library/user-event')).default.setup();
    const patchSpy = vi.spyOn(backend.ai, 'updateBudget').mockResolvedValue(makeBudget());
    render(<MemoryRouter><AiWorkspacePage /></MemoryRouter>);
    await user.click(await screen.findByRole('button', { name: '调整预算' }));
    await user.type(screen.getByLabelText('日预算（分，0 = 不限）'), '5');
    await user.click(screen.getByRole('button', { name: '保存预算' }));
    await waitFor(() =>
      expect(patchSpy).toHaveBeenCalledWith({ daily_budget_cents: 10005, warning_threshold: 90 }),
    );
  });
});

describe('AiWorkspacePage — AI 任务历史', () => {
  it('渲染全状态任务行（模型/tokens/成本）', async () => {
    vi.spyOn(backend.drafts, 'list').mockResolvedValue({
      items: [
        { ...makeDraftLike('generated', 'glm-flash', 100, 50, 3) },
        { ...makeDraftLike('approved', 'glm-flash', 120, 80, 5) },
      ],
      total: 2,
      offset: 0,
      limit: 50,
      has_more: false,
    } as never);
    render(<MemoryRouter><AiWorkspacePage /></MemoryRouter>);
    expect(await screen.findByRole('heading', { name: 'AI 任务历史' })).toBeInTheDocument();
    expect(await screen.findByText('2 条')).toBeInTheDocument();
    expect(screen.getAllByText('glm-flash')).toHaveLength(2);
    expect(screen.getByText('100+50')).toBeInTheDocument();
    expect(screen.getByText('120+80')).toBeInTheDocument();
  });

  it('状态筛选过滤任务行', async () => {
    const user = (await import('@testing-library/user-event')).default.setup();
    vi.spyOn(backend.drafts, 'list').mockResolvedValue({
      items: [
        { ...makeDraftLike('generated', 'm1', 1, 1, 0) },
        { ...makeDraftLike('rejected', 'm1', 1, 1, 0) },
      ],
      total: 2,
      offset: 0,
      limit: 50,
      has_more: false,
    } as never);
    render(<MemoryRouter><AiWorkspacePage /></MemoryRouter>);
    await screen.findByText('2 条');
    await user.selectOptions(screen.getByLabelText('按状态筛选任务历史'), 'rejected');
    expect(await screen.findByText('1 条')).toBeInTheDocument();
  });

  function makeDraftLike(status: string, model: string, prompt: number, completion: number, cost: number) {
    return {
      id: `draft-${status}`,
      candidate_id: 'c1',
      task_id: null,
      message_type: 'greeting',
      tone: 'friendly',
      status,
      objective: null,
      message_text: 'text',
      alternatives: [],
      context_references: [],
      uncertainties: [],
      warnings: [],
      validation_status: 'Passed',
      validation_messages: [],
      quality_status: null,
      provider: null,
      model,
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
      cost_cents: cost,
      prompt_tokens: prompt,
      completion_tokens: completion,
    };
  }
});
