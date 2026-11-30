/** R2.0 shell — persisted UI state (localStorage, degrade silently when
 * storage is unavailable like incognito/jsdom). */

const SIDEBAR_KEY = 'ica-sidebar-collapsed';
const PANEL_KEY = 'ica-context-panel-open';

export function loadSidebarCollapsed(): boolean {
  try {
    return window.localStorage.getItem(SIDEBAR_KEY) === '1';
  } catch {
    return false;
  }
}

export function persistSidebarCollapsed(collapsed: boolean): void {
  try {
    window.localStorage.setItem(SIDEBAR_KEY, collapsed ? '1' : '0');
  } catch {
    // 存储不可用时状态仍生效，只是不跨会话记忆。
  }
}

export function loadContextPanelOpen(): boolean {
  try {
    return window.localStorage.getItem(PANEL_KEY) !== '0';
  } catch {
    return true;
  }
}

export function persistContextPanelOpen(open: boolean): void {
  try {
    window.localStorage.setItem(PANEL_KEY, open ? '1' : '0');
  } catch {
    // 同上。
  }
}
