import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { AppShell } from './AppShell';
import { backend } from '../../services/backend';

// 与 App.test 相同的本地模式身份；壳层不测登录分支。
vi.mock('../../auth/AuthContext', async (importOriginal) => ({
  ...(await importOriginal()),
  useAuth: () => ({ user: null, logout: vi.fn() }),
}));

function makeSettings() {
  return {
    app_name: 'ICA Personal',
    ai_enabled: true,
    ai_provider: 'openrouter',
    ai_model: 'test-model',
    ai_base_url: 'http://127.0.0.1:9',
    database_url: 'O:/data/ica.db',
    backup_dir: 'O:/data/backups',
    backup_keep_count: 5,
  };
}

function makeRuntime() {
  return {
    runtime: {
      state: 'ready' as const,
      headed: false,
      profile_id: null,
      uptime_ms: null,
      cold_start_ms: null,
      bridge: { pid: null, port: null, restarts: 0 },
      last_error: null,
      data_root: '',
      capabilities: { playwright_available: true },
      sessions: [],
      limits: { max_sessions: 2, snapshot_max_bytes: 1, screenshot_max_bytes: 1 },
    },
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

async function renderShell() {
  return render(
    <MemoryRouter initialEntries={['/']}>
      <AppShell>
        <h1>页面内容</h1>
      </AppShell>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  window.localStorage.clear();
  vi.spyOn(backend.settings, 'get').mockResolvedValue(makeSettings());
  vi.spyOn(backend.browser, 'runtimeStatus').mockResolvedValue(makeRuntime());
  vi.spyOn(backend.ai, 'listModels').mockResolvedValue({ models: [makeModel()], routing: {} });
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
});

describe('AppShell — R2.0 三层壳', () => {
  it('渲染六工作空间导航与全部业务入口', async () => {
    await renderShell();
    expect(await screen.findByText('Overview')).toBeInTheDocument();
    expect(screen.getByText('Talent')).toBeInTheDocument();
    expect(screen.getByText('Recruitment')).toBeInTheDocument();
    expect(screen.getByText('Engagement')).toBeInTheDocument();
    expect(screen.getByText('AI Workspace')).toBeInTheDocument();
    expect(screen.getByText('Administration')).toBeInTheDocument();
    // 9 个业务入口全部保留（不删功能入口）
    for (const label of ['工作台', '候选人', '岗位管理', '沟通记录', '跟进任务', 'AI 草稿审核', 'AI 工作空间', '浏览器自动化', '系统设置']) {
      expect(screen.getByRole('link', { name: label })).toBeInTheDocument();
    }
  });

  it('右侧面板默认展开并渲染路由上下文（/ → 工作概览）', async () => {
    const { container } = await renderShell();
    expect(await screen.findByRole('complementary', { name: '上下文面板' })).toBeInTheDocument();
    expect(await screen.findByText('工作概览')).toBeInTheDocument();
    expect(container.querySelector('.app[data-context="open"]')).not.toBeNull();
    expect(await screen.findByText('候选人总数')).toBeInTheDocument();
  });

  it('折叠侧栏并持久化到 localStorage', async () => {
    const user = userEvent.setup();
    const { container } = await renderShell();
    await user.click(await screen.findByRole('button', { name: '折叠侧栏' }));
    expect(container.querySelector('.app[data-sidebar="collapsed"]')).not.toBeNull();
    expect(window.localStorage.getItem('ica-sidebar-collapsed')).toBe('1');
  });

  it('Ctrl+/ 切换右侧面板并持久化', async () => {
    const user = userEvent.setup();
    const { container } = await renderShell();
    await screen.findByText('工作概览');
    await user.keyboard('{Control>}/{/Control}');
    expect(container.querySelector('.app[data-context="closed"]')).not.toBeNull();
    expect(container.querySelector('.shell-context[data-open="false"]')).not.toBeNull();
    expect(window.localStorage.getItem('ica-context-panel-open')).toBe('0');
  });

  it('底部状态栏只呈现真实信号', async () => {
    await renderShell();
    expect(await screen.findByText('本地模式')).toBeInTheDocument();
    expect(await screen.findByText('AI：openrouter / test-model')).toBeInTheDocument();
    expect(await screen.findByText('Browser：ready')).toBeInTheDocument();
    expect(await screen.findByText('DB：ica.db')).toBeInTheDocument();
  });
});
