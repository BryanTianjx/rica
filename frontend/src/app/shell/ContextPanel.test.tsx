import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { ContextPanel } from './ContextPanel';
import { backend } from '../../services/backend';
import type { Candidate, ContextPreview } from '../../types';

vi.mock('../../auth/AuthContext', async (importOriginal) => ({
  ...(await importOriginal()),
  useAuth: () => ({ user: null, logout: vi.fn() }),
}));

function makeCandidate(): Candidate {
  return {
    id: 'c9',
    name: '李四',
    source: 'manual',
    position_id: 'p1',
    experience_summary: null,
    skill_summary: null,
    expected_salary: null,
    expected_location: null,
    job_intention: null,
    notes: null,
    status: 'Contacted',
    archived: false,
    created_at: '2026-11-30T00:00:00Z',
    updated_at: '2026-11-30T00:00:00Z',
    position_name: '前端工程师',
    message_count: 2,
    active_follow_up_count: 0,
  };
}

function makePreview(): ContextPreview {
  return {
    candidate_id: 'c9',
    candidate_summary: { name: '李四' },
    position_summary: { name: '前端工程师' },
    message_count: 2,
    recent_messages: [],
    notes: ['候选人倾向远程岗位'],
    unknowns: ['期望薪资'],
    conflicts: [],
    redaction_applied: ['phone'],
  };
}

function makeModel() {
  return {
    model_id: 'm1',
    display_name: '默认模型',
    provider_type: 'openai',
    base_url: 'http://127.0.0.1:9',
    api_key_env: 'ICA_AI_API_KEY',
    quality_tier: 'standard' as const,
    input_cost_per_1k_tokens: 0,
    output_cost_per_1k_tokens: 0,
    max_output_tokens: 1024,
    max_input_tokens: 4096,
    timeout: 30,
    temperature: 0.7,
    enabled: true,
    is_default: true,
    sort_order: 0,
    api_key_configured: true,
    source: 'database' as const,
  };
}

function renderAt(path: string, onToggle = () => {}) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <ContextPanel open onToggle={onToggle} />
    </MemoryRouter>,
  );
}

beforeEach(() => {
  vi.spyOn(backend.candidates, 'get').mockResolvedValue(makeCandidate());
  vi.spyOn(backend.candidates, 'context').mockResolvedValue(makePreview());
  vi.spyOn(backend.dashboard, 'get').mockResolvedValue({
    candidate_total: 3,
    candidate_status_counts: {},
    active_follow_up_count: 2,
    pending_follow_ups: [],
    awaiting_result_count: 0,
    pending_draft_count: 1,
    recent_messages: [],
    position_total: 4,
    open_position_count: 2,
  });
  vi.spyOn(backend.ai, 'listModels').mockResolvedValue({ models: [makeModel()], routing: {} });
});

describe('ContextPanel — 按路由注册的真实上下文', () => {
  it('Overview 路由显示工作概览聚合', async () => {
    renderAt('/');
    expect(await screen.findByText('工作概览')).toBeInTheDocument();
    expect(await screen.findByText('待审草稿')).toBeInTheDocument();
  });

  it('候选人详情路由显示档案摘要与上下文提示，并提供完整档案入口', async () => {
    renderAt('/candidates/c9');
    expect(await screen.findByText('候选人上下文')).toBeInTheDocument();
    expect(await screen.findByText('李四')).toBeInTheDocument();
    expect(await screen.findByText('沟通条数')).toBeInTheDocument();
    expect(screen.getByText('待确认 1 项 · 冲突 0 项')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '完整档案' })).toHaveAttribute('href', '/candidates/c9');
  });

  it('无注册映射的路由降级为真实 AI 状态卡', async () => {
    renderAt('/settings');
    expect(await screen.findByText('AI 助手')).toBeInTheDocument();
    expect((await screen.findAllByText('默认模型')).length).toBeGreaterThanOrEqual(1);
    expect(screen.getByRole('link', { name: 'AI 工作空间' })).toBeInTheDocument();
  });

  it('收起按钮触发 onToggle', async () => {
    const onToggle = vi.fn();
    const user = userEvent.setup();
    renderAt('/', onToggle);
    await user.click(screen.getByRole('button', { name: '收起面板' }));
    expect(onToggle).toHaveBeenCalledTimes(1);
  });
});
