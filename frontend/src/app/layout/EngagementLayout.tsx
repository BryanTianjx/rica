/**
 * R2.0 Phase 3 (IMPL-ICA-UIR2-PHASE3-R1.0) — Engagement workspace frame.
 * Wraps the three existing routes (/conversations, /follow-ups, /drafts) in a
 * nested layout: workspace header with tab switches + <Outlet/>. The route
 * declarations and every page keep their paths, titles and tests unchanged —
 * the tabs live ABOVE each page's own PageHeader.
 */
import { NavLink, Outlet } from 'react-router-dom';

const TABS = [
  { to: '/conversations', label: '沟通记录' },
  { to: '/follow-ups', label: '跟进任务' },
  { to: '/drafts', label: 'AI 草稿审核' },
] as const;

export function EngagementLayout() {
  return (
    <div className="engagement">
      <div className="engagement-head" aria-label="沟通协作工作区">
        <h1>沟通协作</h1>
        <nav className="engagement-tabs" aria-label="沟通协作子页">
          {TABS.map((tab) => (
            <NavLink
              key={tab.to}
              to={tab.to}
              className={({ isActive }) => (isActive ? 'engagement-tab active' : 'engagement-tab')}
            >
              {tab.label}
            </NavLink>
          ))}
        </nav>
        <p className="muted small engagement-slogan">
          AI 只起草与辅助分析；发送与业务写入始终由你手动完成。
        </p>
      </div>
      <Outlet />
    </div>
  );
}
