/**
 * R2.0 App Shell — the three-layer workspace frame:
 *   Sidebar | (Topbar + workspace) | ContextPanel, with a full-width StatusBar.
 * Shell-owned UI state (sidebar collapse, panel visibility) persists via
 * shellPrefs; Ctrl+/ toggles the context panel. Auth gates stay in App.tsx.
 */
import { useEffect, useState, type ReactNode } from 'react';
import {
  loadContextPanelOpen,
  loadSidebarCollapsed,
  persistContextPanelOpen,
  persistSidebarCollapsed,
} from './shellPrefs';
import { initTheme, toggleTheme, type Theme } from '../../theme';
import { Sidebar } from './Sidebar';
import { Topbar } from './Topbar';
import { ContextPanel } from './ContextPanel';
import { StatusBar } from './StatusBar';

export function AppShell({ children }: { children: ReactNode }) {
  const [theme, setTheme] = useState<Theme>(() => initTheme());
  const [collapsed, setCollapsed] = useState<boolean>(() => loadSidebarCollapsed());
  const [panelOpen, setPanelOpen] = useState<boolean>(() => loadContextPanelOpen());

  // Ctrl+/ — toggle the right context panel.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key === '/') {
        event.preventDefault();
        setPanelOpen((open) => {
          persistContextPanelOpen(!open);
          return !open;
        });
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  return (
    <div
      className="app"
      data-sidebar={collapsed ? 'collapsed' : 'expanded'}
      data-context={panelOpen ? 'open' : 'closed'}
    >
      <Sidebar
        collapsed={collapsed}
        onToggleCollapsed={() => {
          persistSidebarCollapsed(!collapsed);
          setCollapsed(!collapsed);
        }}
      />
      <div className="shell-main">
        <Topbar
          theme={theme}
          onToggleTheme={() => setTheme(toggleTheme(theme))}
          panelOpen={panelOpen}
          onTogglePanel={() => {
            persistContextPanelOpen(!panelOpen);
            setPanelOpen(!panelOpen);
          }}
        />
        {children}
      </div>
      <ContextPanel
        open={panelOpen}
        onToggle={() => {
          persistContextPanelOpen(!panelOpen);
          setPanelOpen(!panelOpen);
        }}
      />
      <StatusBar />
    </div>
  );
}
