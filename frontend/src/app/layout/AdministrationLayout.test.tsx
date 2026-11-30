import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { AdministrationLayout } from './AdministrationLayout';
import { backend } from '../../services/backend';

// 布局在认证壳内渲染；测试用本地模式身份。
vi.mock('../../auth/AuthContext', async (importOriginal) => ({
  ...(await importOriginal()),
  useAuth: () => ({
    user: { id: 'u1', email: null, display_name: '本地用户', role: 'admin', tenant_id: '', is_active: true },
    logout: vi.fn(),
  }),
}));

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route element={<AdministrationLayout />}>
          <Route path="/settings" element={<div>设置页内容</div>} />
          <Route path="/browser" element={<div>浏览器页内容</div>} />
        </Route>
      </Routes>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  vi.spyOn(backend.settings, 'getAiEgress').mockResolvedValue({
    enabled: true,
    consent_granted: true,
    provider: 'openai_compatible',
    model: 'glm-flash',
    base_url: '',
    masked_fields: [],
    include_candidate_name: false,
    notice: '',
  });
  vi.spyOn(backend.settings, 'listBackups').mockResolvedValue([
    { name: 'ica-a.db', path: '/x/a', size_bytes: 1, created_at: '' },
    { name: 'ica-b.db', path: '/x/b', size_bytes: 1, created_at: '' },
  ]);
  vi.spyOn(backend.settings, 'listAuditEvents').mockResolvedValue([
    {
      id: 'e1',
      event_type: 'ai.draft.generated',
      entity_type: null,
      entity_id: null,
      actor: 'local',
      summary: null,
      metadata: {},
      created_at: '2026-11-30T00:00:00Z',
    },
  ]);
});

describe('AdministrationLayout — 治理工作区壳（路由集不变）', () => {
  it('渲染两个 tab 与治理总览卡（真实字段）', async () => {
    renderAt('/settings');
    expect(screen.getByRole('navigation', { name: '治理与设置子页' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '系统设置' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('link', { name: '浏览器自动化' })).not.toHaveAttribute('aria-current');
    expect(screen.getByText('设置页内容')).toBeInTheDocument();
    // 治理总览卡
    expect(await screen.findByRole('region', { name: '治理总览' })).toBeInTheDocument();
    expect(screen.getByText('本地模式')).toBeInTheDocument();
    expect(screen.getByText('admin')).toBeInTheDocument();
    expect(screen.getByText('已同意')).toBeInTheDocument();
    expect(screen.getByText('2')).toBeInTheDocument();
    expect(screen.getByText('1 条（≤50）')).toBeInTheDocument();
    // 权限边界口号
    expect(screen.getByText(/权限以后端为准/)).toBeInTheDocument();
  });

  it('/browser 路径原样可达（路由声明未变）', () => {
    renderAt('/browser');
    expect(screen.getByText('浏览器页内容')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '浏览器自动化' })).toHaveAttribute('aria-current', 'page');
  });

  it('总览单项失败独立降级为 —，不影响其他项', async () => {
    vi.spyOn(backend.settings, 'listBackups').mockRejectedValue(new Error('offline'));
    renderAt('/settings');
    expect(await screen.findByRole('region', { name: '治理总览' })).toBeInTheDocument();
    const dashes = await screen.findAllByText('—');
    expect(dashes.length).toBeGreaterThanOrEqual(1);
    // 其余项照常
    expect(screen.getByText('已同意')).toBeInTheDocument();
    expect(screen.getByText('1 条（≤50）')).toBeInTheDocument();
  });
});
