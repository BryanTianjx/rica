/**
 * R2.0 App Shell — top bar: global search over the real searchable objects
 * (candidates/positions, both have backend `search` params), theme toggle and
 * the context-panel switch. Ctrl+Shift+F focuses the search field.
 */
import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { backend } from '../../services/backend';
import type { Theme } from '../../theme';
import { MoonIcon, PanelIcon, SearchIcon, SunIcon } from './navIcons';

interface SearchHit {
  kind: 'candidate' | 'position';
  id: string;
  label: string;
  to: string;
}

const SEARCH_DEBOUNCE_MS = 300;

export function Topbar({
  theme,
  onToggleTheme,
  panelOpen,
  onTogglePanel,
}: {
  theme: Theme;
  onToggleTheme: () => void;
  panelOpen: boolean;
  onTogglePanel: () => void;
}) {
  const navigate = useNavigate();
  const inputRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState('');
  const [hits, setHits] = useState<SearchHit[] | null>(null);
  const [searching, setSearching] = useState(false);

  // Ctrl+Shift+F — focus global search (Windows/macOS safe, input-safe).
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.shiftKey && event.key.toLowerCase() === 'f') {
        event.preventDefault();
        inputRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // Debounced search; one in-flight guard per query change (latest wins).
  useEffect(() => {
    const q = query.trim();
    if (!q) {
      setHits(null);
      setSearching(false);
      return;
    }
    let cancelled = false;
    setSearching(true);
    const timer = window.setTimeout(async () => {
      try {
        const [candidates, positions] = await Promise.all([
          backend.candidates.list({ search: q, limit: 8 }),
          backend.positions.list({ search: q, limit: 8 }),
        ]);
        if (cancelled) return;
        setHits([
          ...candidates.items.map((candidate) => ({
            kind: 'candidate' as const,
            id: candidate.id,
            label: candidate.name,
            to: `/candidates/${candidate.id}`,
          })),
          ...positions.items.map((position) => ({
            kind: 'position' as const,
            id: position.id,
            label: position.name,
            to: `/positions?search=${encodeURIComponent(position.name)}`,
          })),
        ]);
      } catch {
        if (!cancelled) setHits([]);
      } finally {
        if (!cancelled) setSearching(false);
      }
    }, SEARCH_DEBOUNCE_MS);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [query]);

  const goingLight = theme === 'dark';
  const dropdownOpen = query.trim().length > 0 && (searching || hits !== null);

  return (
    <div className="topbar">
      <div className="topbar-search">
        <span className="topbar-search-icon" aria-hidden="true">
          <SearchIcon />
        </span>
        <input
          ref={inputRef}
          type="search"
          placeholder="全局搜索（候选人 / 岗位）"
          aria-label="全局搜索"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Escape') {
              setQuery('');
              setHits(null);
              inputRef.current?.blur();
            }
            if (event.key === 'Enter' && hits && hits.length > 0) {
              navigate(hits[0].to);
              setQuery('');
              setHits(null);
              inputRef.current?.blur();
            }
          }}
        />
        <span className="topbar-shortcut" aria-hidden="true">
          Ctrl+Shift+F
        </span>
        {dropdownOpen && (
          <div className="topbar-search-results" role="listbox" aria-label="搜索结果">
            {searching && hits === null && <div className="muted small topbar-search-note">搜索中…</div>}
            {hits !== null && hits.length === 0 && (
              <div className="muted small topbar-search-note">没有匹配的候选人或岗位</div>
            )}
            {hits !== null &&
              hits.map((hit) => (
                <button
                  key={`${hit.kind}-${hit.id}`}
                  type="button"
                  className="topbar-search-hit"
                  onClick={() => {
                    navigate(hit.to);
                    setQuery('');
                    setHits(null);
                    inputRef.current?.blur();
                  }}
                >
                  <span className={`badge ${hit.kind === 'candidate' ? 'info' : 'warn'}`}>
                    {hit.kind === 'candidate' ? '候选人' : '岗位'}
                  </span>
                  <span className="topbar-hit-label">{hit.label}</span>
                </button>
              ))}
          </div>
        )}
      </div>
      <div className="topbar-actions">
        <button
          type="button"
          className="topbar-btn"
          onClick={onTogglePanel}
          title={panelOpen ? '收起上下文面板' : '打开上下文面板'}
          aria-pressed={panelOpen}
        >
          <PanelIcon />
        </button>
        <button
          type="button"
          className="topbar-btn"
          onClick={onToggleTheme}
          title={goingLight ? '切换到浅色模式' : '切换到深色模式'}
        >
          {goingLight ? <SunIcon /> : <MoonIcon />}
        </button>
      </div>
    </div>
  );
}
