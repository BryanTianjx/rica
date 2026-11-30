import { Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { useEffect, useState } from 'react';
import { useAuth } from './auth/AuthContext';
import { Loading } from './components/ui';
import { crumbsFor } from './app/navigation/routeMeta';
import { PageHeader } from './app/layout/PageHeader';
import { AppErrorBoundary } from './app/layout/AppErrorBoundary';
import { ToastProvider, ToastViewport } from './shared/components/ToastViewport';
import { CommandPalette } from './app/layout/CommandPalette';
import { EngagementLayout } from './app/layout/EngagementLayout';
import { AdministrationLayout } from './app/layout/AdministrationLayout';
import { AppShell } from './app/shell/AppShell';
import { LoginPage } from './pages/LoginPage';
import { DashboardPage } from './pages/DashboardPage';
import { CandidatesPage } from './pages/CandidatesPage';
import { CandidateDetailPage } from './pages/CandidateDetailPage';
import { PositionsPage } from './pages/PositionsPage';
import { ConversationsPage } from './pages/ConversationsPage';
import { FollowUpsPage } from './pages/FollowUpsPage';
import { DraftsPage } from './pages/DraftsPage';
import { AiWorkspacePage } from './pages/AiWorkspacePage';
import { SettingsPage } from './pages/SettingsPage';
import { BrowserPage } from './pages/BrowserPage';
import { NotFoundPage } from './pages/NotFoundPage';

function Shell() {
  const { status } = useAuth();
  const location = useLocation();
  const [paletteOpen, setPaletteOpen] = useState(false);
  const navigate = useNavigate();

  // R1 Phase 6 §9.4 + R2.0: global shortcuts (Ctrl+K command, Ctrl+, settings,
  // Esc closes palette). Ctrl+Shift+F (search) and Ctrl+/ (context panel)
  // live in Topbar / AppShell which own those surfaces.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setPaletteOpen((value) => !value);
      }
      if ((event.ctrlKey || event.metaKey) && event.key === ',') {
        event.preventDefault();
        navigate('/settings');
      }
      if (event.key === 'Escape' && paletteOpen) setPaletteOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [paletteOpen, navigate]);

  if (status === 'checking') {
    return (
      <div className="login-wrap">
        <Loading label="检查会话…" />
      </div>
    );
  }

  if (status === 'unauthenticated') {
    return <LoginPage />;
  }

  return (
    <ToastProvider>
      <a className="skip-link" href="#main-content">跳到主内容</a>
      <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} />
      <AppShell>
        <PageHeader breadcrumb={crumbsFor(location.pathname)} />
        <AppErrorBoundary>
          <main className="main" id="main-content">
            <Routes>
              <Route path="/" element={<DashboardPage />} />
              {/* 桌面宿主旧版本直接打开 /index.html：重定向到工作台，避免主区域空白 */}
              <Route path="/index.html" element={<Navigate to="/" replace />} />
              <Route path="/candidates" element={<CandidatesPage />} />
              <Route path="/candidates/:id" element={<CandidateDetailPage />} />
              <Route path="/positions" element={<PositionsPage />} />
              {/* R2.0 Phase 3: three engagement routes share one workspace
                  frame; paths and pages are unchanged. */}
              <Route element={<EngagementLayout />}>
                <Route path="/conversations" element={<ConversationsPage />} />
                <Route path="/follow-ups" element={<FollowUpsPage />} />
                <Route path="/drafts" element={<DraftsPage />} />
              </Route>
              <Route path="/ai-workspace" element={<AiWorkspacePage />} />
              {/* R2.0 Phase 5: governance frame wraps the two existing
                  administration routes; paths and pages are unchanged. */}
              <Route element={<AdministrationLayout />}>
                <Route path="/browser" element={<BrowserPage />} />
                <Route path="/settings" element={<SettingsPage />} />
              </Route>
              {/* WP08: fallback in addition to the original 10 declarations. */}
              <Route path="*" element={<NotFoundPage />} />
            </Routes>
          </main>
        </AppErrorBoundary>
        <ToastViewport />
      </AppShell>
    </ToastProvider>
  );
}

export default function App() {
  return <Shell />;
}
