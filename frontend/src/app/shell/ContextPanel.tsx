/**
 * R2.0 App Shell — right context panel: per-route real context + AI fallback.
 * Visibility is owned by AppShell (persisted via shellPrefs).
 */
import { useLocation } from 'react-router-dom';
import { PanelIcon } from './navIcons';
import { AiContextCard, contextFor } from './contextRegistry';

export function ContextPanel({
  open,
  onToggle,
}: {
  open: boolean;
  onToggle: () => void;
}) {
  const location = useLocation();
  const resolved = contextFor(location.pathname);
  return (
    <aside className="shell-context" aria-label="上下文面板" data-open={open ? 'true' : 'false'}>
      <div className="context-head">
        <h2>上下文</h2>
        <button
          type="button"
          className="topbar-btn"
          onClick={onToggle}
          title="收起面板"
        >
          <PanelIcon />
        </button>
      </div>
      <div className="context-body">
        {resolved ? resolved.entry.render(resolved.match) : <AiContextCard />}
      </div>
    </aside>
  );
}
