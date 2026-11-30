/**
 * R2.0 App Shell — inline SVG icon set.
 * Hand-drawn stroke icons on a 24px grid (no emoji, no external assets);
 * every icon inherits `currentColor` so nav/active states style it.
 */
import type { ReactElement, ReactNode } from 'react';
import type { NavIconId } from '../navigation/navGroups';

function Svg({ children }: { children: ReactNode }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width="16"
      height="16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {children}
    </svg>
  );
}

/** 系统设置齿轮：与 R1 App.tsx 相同的固定形状。 */
const GEAR = (
  <>
    <path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.44.76a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.44.76a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.44-.76a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.44-.76a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z" />
    <circle cx="12" cy="12" r="3" />
  </>
);

const ICONS: Record<NavIconId, ReactElement> = {
  // 工作总览：四象限面板
  overview: (
    <>
      <rect x="3" y="3" width="8" height="10" rx="1.5" />
      <rect x="13" y="3" width="8" height="6" rx="1.5" />
      <rect x="13" y="11" width="8" height="10" rx="1.5" />
      <rect x="3" y="15" width="8" height="6" rx="1.5" />
    </>
  ),
  // 人才：双人轮廓
  talent: (
    <>
      <circle cx="9" cy="8" r="3.5" />
      <path d="M3.5 20c.6-3.4 2.9-5.5 5.5-5.5s4.9 2.1 5.5 5.5" />
      <path d="M15.5 4.9a3.5 3.5 0 0 1 0 6.2" />
      <path d="M17.2 14.9c1.9.9 3 2.7 3.3 5.1" />
    </>
  ),
  // 招聘：公文包
  recruitment: (
    <>
      <rect x="3.5" y="7.5" width="17" height="12.5" rx="2" />
      <path d="M9 7.5V6a1.5 1.5 0 0 1 1.5-1.5h3A1.5 1.5 0 0 1 15 6v1.5" />
      <path d="M3.5 12.5h17" />
      <path d="M10.5 12.5v2.5h3v-2.5" />
    </>
  ),
  // 沟通：对话气泡
  conversations: (
    <>
      <path d="M4 6.5A1.5 1.5 0 0 1 5.5 5h13A1.5 1.5 0 0 1 20 6.5v8a1.5 1.5 0 0 1-1.5 1.5H10l-4.6 3.6A.6.6 0 0 1 4.5 19V6.5z" />
      <path d="M8 9h8M8 12h5" />
    </>
  ),
  // 跟进：时钟
  followups: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 7.5V12l3 2" />
    </>
  ),
  // 草稿：文档
  drafts: (
    <>
      <path d="M6 3.5h8.5L19 8v12.5H6z" />
      <path d="M14 3.5V8h5" />
      <path d="M9 12.5h6M9 16h4" />
    </>
  ),
  // AI：四角星光
  ai: (
    <>
      <path d="M12 3.5l1.8 4.9 4.9 1.6-4.9 1.8L12 16.7l-1.8-4.9L5.3 10l4.9-1.6z" />
      <path d="M18.5 15.5l.9 2.3 2.3.9-2.3.9-.9 2.3-.9-2.3-2.3-.9 2.3-.9z" />
    </>
  ),
  // 浏览器：地球
  browser: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M3.5 12h17" />
      <path d="M12 3.5c2.6 2.3 3.9 5.1 3.9 8.5s-1.3 6.2-3.9 8.5c-2.6-2.3-3.9-5.1-3.9-8.5s1.3-6.2 3.9-8.5z" />
    </>
  ),
  settings: GEAR,
};

/** Map a nav icon id to its SVG. Unknown ids render nothing (never an emoji). */
export function NavIcon({ id }: { id: NavIconId }) {
  return <Svg>{ICONS[id]}</Svg>;
}

/** 齿轮（独立导出：工具按钮复用）。 */
export function GearIcon() {
  return <Svg>{GEAR}</Svg>;
}

export function SearchIcon() {
  return (
    <Svg>
      <circle cx="11" cy="11" r="6.5" />
      <path d="M15.8 15.8L20 20" />
    </Svg>
  );
}

export function PanelIcon() {
  return (
    <Svg>
      <rect x="3.5" y="4.5" width="17" height="15" rx="2" />
      <path d="M14.5 4.5v15" />
    </Svg>
  );
}

export function CollapseIcon() {
  return (
    <Svg>
      <path d="M9 5l-5.5 7L9 19" />
      <path d="M19 5l-5.5 7L19 19" />
    </Svg>
  );
}

export function ExpandIcon() {
  return (
    <Svg>
      <path d="M5 5l5.5 7L5 19" />
      <path d="M15 5l5.5 7L15 19" />
    </Svg>
  );
}

export function SunIcon() {
  return (
    <Svg>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" />
    </Svg>
  );
}

export function MoonIcon() {
  return (
    <Svg>
      <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
    </Svg>
  );
}
