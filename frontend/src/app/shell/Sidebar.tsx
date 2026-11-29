/**
 * R2.0 App Shell — left navigation column.
 * Six workspaces from navGroups; collapsible (72px icon rail, state persisted
 * via shellPrefs). The user footer keeps the R1 behaviour: local mode shows a
 * passive label, multi-user mode shows the display name + logout.
 */
import { NavLink } from 'react-router-dom';
import { useAuth } from '../../auth/AuthContext';
import { NAV_GROUPS } from '../navigation/navGroups';
import { CollapseIcon, ExpandIcon, NavIcon } from './navIcons';

export function Sidebar({
  collapsed,
  onToggleCollapsed,
}: {
  collapsed: boolean;
  onToggleCollapsed: () => void;
}) {
  const { user, logout } = useAuth();
  return (
    <nav className="sidebar" aria-label="主导航" data-collapsed={collapsed ? 'true' : 'false'}>
      <div className="brand">
        <span className="brand-text">
          ICA Personal
          <small>本地招聘沟通助理</small>
        </span>
      </div>
      <div className="nav-groups">
        {NAV_GROUPS.map((group) => (
          <div className="nav-group" key={group.key}>
            <div className="nav-group-label">{group.label}</div>
            {group.items.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) => (isActive ? 'nav-link active' : 'nav-link')}
                title={collapsed ? item.label : undefined}
              >
                <span className="nav-icon" aria-hidden="true">
                  <NavIcon id={item.icon} />
                </span>
                <span className="nav-text">{item.label}</span>
              </NavLink>
            ))}
          </div>
        ))}
      </div>
      <button
        type="button"
        className="sidebar-collapse"
        onClick={onToggleCollapsed}
        title={collapsed ? '展开侧栏' : '折叠侧栏'}
        aria-pressed={collapsed}
      >
        <span className="nav-icon" aria-hidden="true">
          {collapsed ? <ExpandIcon /> : <CollapseIcon />}
        </span>
        <span className="nav-text">折叠侧栏</span>
      </button>
      {user && !user.email && (
        <div className="sidebar-user">
          <span className="muted small">本地模式</span>
        </div>
      )}
      {user && user.email && (
        <div className="sidebar-user">
          <span className="small">{user.display_name}</span>
          <button type="button" className="link-btn" onClick={() => void logout()}>
            退出登录
          </button>
        </div>
      )}
    </nav>
  );
}
