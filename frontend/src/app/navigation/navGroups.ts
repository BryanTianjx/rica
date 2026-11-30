/**
 * R2.0 (IMPL-ICA-UIR2-PHASE1-R1.0) — six-workspace primary navigation.
 * The route set is unchanged (Phase 0 audit §3): the same 9 business pages
 * regrouped into the R2.0 workspace IA. Workspace headers use the proposal's
 * English workspace names; item labels stay Chinese so breadcrumbs, tests and
 * the command palette keep working unchanged.
 */
export type NavIconId =
  | 'overview'
  | 'talent'
  | 'recruitment'
  | 'conversations'
  | 'followups'
  | 'drafts'
  | 'ai'
  | 'browser'
  | 'settings';

export interface NavItem {
  to: string;
  label: string;
  end?: boolean;
  icon: NavIconId;
}

export interface NavGroup {
  /** stable workspace key (tests + future permission gating) */
  key: 'overview' | 'talent' | 'recruitment' | 'engagement' | 'ai' | 'admin';
  label: string;
  items: NavItem[];
}

export const NAV_GROUPS: NavGroup[] = [
  {
    key: 'overview',
    label: 'Overview',
    items: [{ to: '/', label: '工作台', end: true, icon: 'overview' }],
  },
  {
    key: 'talent',
    label: 'Talent',
    items: [{ to: '/candidates', label: '候选人', icon: 'talent' }],
  },
  {
    key: 'recruitment',
    label: 'Recruitment',
    items: [{ to: '/positions', label: '岗位管理', icon: 'recruitment' }],
  },
  {
    key: 'engagement',
    label: 'Engagement',
    items: [
      { to: '/conversations', label: '沟通记录', icon: 'conversations' },
      // `/drafts` 是草稿审核页，不是 AI 对话页（ICA-UX-009 §1 D-01）。
      { to: '/follow-ups', label: '跟进任务', icon: 'followups' },
      { to: '/drafts', label: 'AI 草稿审核', icon: 'drafts' },
    ],
  },
  {
    key: 'ai',
    label: 'AI Workspace',
    items: [{ to: '/ai-workspace', label: 'AI 工作空间', icon: 'ai' }],
  },
  {
    key: 'admin',
    label: 'Administration',
    items: [
      { to: '/browser', label: '浏览器自动化', icon: 'browser' },
      { to: '/settings', label: '系统设置', icon: 'settings' },
    ],
  },
];
