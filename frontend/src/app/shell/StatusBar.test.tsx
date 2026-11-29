import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { StatusBar } from './StatusBar';
import { backend } from '../../services/backend';

vi.mock('../../auth/AuthContext', async (importOriginal) => ({
  ...(await importOriginal()),
  useAuth: () => ({ user: null, logout: vi.fn() }),
}));

describe('StatusBar — 真实信号与降级', () => {
  beforeEach(() => {
    vi.spyOn(backend.settings, 'get').mockResolvedValue({
      app_name: 'ICA Personal',
      ai_enabled: false,
      ai_provider: 'openrouter',
      ai_model: 'test-model',
      ai_base_url: 'http://127.0.0.1:9',
      database_url: 'C:/data/dir/ica.db',
      backup_dir: '',
      backup_keep_count: 5,
    });
    vi.spyOn(backend.browser, 'runtimeStatus').mockRejectedValue(new Error('offline'));
  });

  it('本地模式渲染 AI 配置与数据库文件名（无健康端点，不造假灯）', async () => {
    render(<StatusBar />);
    expect(await screen.findByText('本地模式')).toBeInTheDocument();
    expect(await screen.findByText('AI：未启用')).toBeInTheDocument();
    expect(await screen.findByText('DB：ica.db')).toBeInTheDocument();
  });

  it('Runtime 查询失败降级为 —', async () => {
    render(<StatusBar />);
    const segments = await screen.findAllByText('—');
    expect(segments.length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('本地模式')).toBeInTheDocument();
  });
});
