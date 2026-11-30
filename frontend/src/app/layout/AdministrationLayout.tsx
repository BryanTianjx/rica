/**
 * R2.0 Phase 5 (IMPL-ICA-UIR2-PHASE5-R1.0) — Administration workspace frame.
 * Mirrors the Phase 3 EngagementLayout pattern: nested layout wrapping the
 * existing /settings and /browser routes (paths unchanged) with a workspace
 * header, tab switches, the governance summary card and <Outlet/>.
 */
import { NavLink, Outlet } from 'react-router-dom';
import { GovernanceSummaryCard } from '../../components/admin/GovernanceSummaryCard';

const TABS = [
  { to: '/settings', label: '系统设置' },
  { to: '/browser', label: '浏览器自动化' },
] as const;

export function AdministrationLayout() {
  return (
    <div className="administration">
      <div className="administration-head" aria-label="治理与设置工作区">
        <h1>治理与设置</h1>
        <nav className="administration-tabs" aria-label="治理与设置子页">
          {TABS.map((tab) => (
            <NavLink
              key={tab.to}
              to={tab.to}
              className={({ isActive }) =>
                isActive ? 'administration-tab active' : 'administration-tab'
              }
            >
              {tab.label}
            </NavLink>
          ))}
        </nav>
        <p className="muted small administration-slogan">
          界面按后端实际授权结果呈现可用操作；权限以后端为准。
        </p>
      </div>
      <GovernanceSummaryCard />
      <Outlet />
    </div>
  );
}
