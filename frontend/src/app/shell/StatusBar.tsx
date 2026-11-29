/**
 * R2.0 App Shell — bottom status bar with REAL runtime signals only.
 * No fake health lamps: there is no DB-health endpoint, so the configured
 * database file name is shown instead; each failed source degrades to `—`.
 * Loaded once on mount (the app is polling-free by convention).
 */
import { useAuth } from '../../auth/AuthContext';
import { backend } from '../../services/backend';
import { useAsync } from '../../hooks/useAsync';
import type { SettingsInfo } from '../../types';

function databaseFile(databaseUrl: string): string {
  const withoutQuery = databaseUrl.split('?')[0];
  const segments = withoutQuery.split(/[\\/]/);
  return segments[segments.length - 1] || withoutQuery;
}

function AiSegment({ settings }: { settings: SettingsInfo | null }) {
  if (!settings) return <span className="muted">—</span>;
  return (
    <span title={`AI Provider：${settings.ai_provider} · 模型：${settings.ai_model}`}>
      AI：{settings.ai_enabled ? `${settings.ai_provider} / ${settings.ai_model}` : '未启用'}
    </span>
  );
}

export function StatusBar() {
  const { user } = useAuth();
  const settings = useAsync(() => backend.settings.get(), []);
  const runtime = useAsync(() => backend.browser.runtimeStatus(), []);

  return (
    <footer className="status-bar" aria-label="运行状态">
      <span className="status-item" title="当前身份">
        {user?.email ? `用户：${user.display_name || user.email}` : '本地模式'}
      </span>
      <span className="status-sep" aria-hidden="true">·</span>
      <span className="status-item">
        {settings.loading ? <span className="muted">—</span> : <AiSegment settings={settings.data} />}
      </span>
      <span className="status-sep" aria-hidden="true">·</span>
      <span className="status-item" title="浏览器自动化 Runtime（浏览器自动化页可启动/停止）">
        Browser：{runtime.data ? runtime.data.runtime.state : <span className="muted">—</span>}
      </span>
      <span className="status-sep" aria-hidden="true">·</span>
      <span
        className="status-item"
        title={settings.data?.database_url ?? ''}
      >
        DB：{settings.data ? databaseFile(settings.data.database_url) : <span className="muted">—</span>}
      </span>
    </footer>
  );
}
