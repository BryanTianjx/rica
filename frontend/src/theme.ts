/**
 * 主题（浅色 / 深色）——R2.0 起浅色为基底主题：令牌在 index.css 的 :root
 * （浅色）与 :root[data-theme='dark']（深色覆盖）定义，这里只负责把选择
 * 写到 <html data-theme> 并持久化。
 *
 * 无存储偏好时默认浅色（IMPL-ICA-UIR2-PHASE1-R1.0，提案 §5.1；旧版跟随
 * 系统偏好的行为已按 Light-first 裁定收敛）。
 * initTheme 必须在 React 渲染前调用，避免首帧闪错主题。
 */

export type Theme = 'light' | 'dark';

const STORAGE_KEY = 'ica-theme';

/** R2.0 默认主题：浅色。 */
export const DEFAULT_THEME: Theme = 'light';

export function getStoredTheme(): Theme | null {
  try {
    const value = window.localStorage.getItem(STORAGE_KEY);
    return value === 'light' || value === 'dark' ? value : null;
  } catch {
    return null;
  }
}

export function applyTheme(theme: Theme): void {
  document.documentElement.dataset.theme = theme;
}

export function initTheme(): Theme {
  const theme = getStoredTheme() ?? DEFAULT_THEME;
  applyTheme(theme);
  return theme;
}

export function persistTheme(theme: Theme): void {
  applyTheme(theme);
  try {
    window.localStorage.setItem(STORAGE_KEY, theme);
  } catch {
    // 无痕模式等存储不可用：主题仍然生效，只是不跨会话记忆。
  }
}

export function toggleTheme(current: Theme): Theme {
  const next: Theme = current === 'dark' ? 'light' : 'dark';
  persistTheme(next);
  return next;
}
