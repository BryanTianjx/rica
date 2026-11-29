/**
 * V2.0 阶段 B: token storage.
 *
 * AUDIT remediation: both tokens live in sessionStorage, not localStorage.
 * localStorage persists forever and survives every script injection into the
 * page — a leaked refresh token (default 7 days) is a long-lived replay
 * credential. sessionStorage keeps the session across a reload (the auth
 * context's startup recovery re-enters `authenticated` through
 * /auth/me → refresh exactly as before) but ends with the tab: closing the
 * window destroys the refresh token, and a 7-day replay credential no longer
 * sits on disk. The access token's 15-minute life bounds what an injected
 * script can reach either way.
 *
 * The API layer silently re-authenticates on a 401 with the refresh token.
 */

const ACCESS_KEY = 'ica.access_token';
const REFRESH_KEY = 'ica.refresh_token';
/** The pre-remediation key names, cleared once so old installs start clean. */
const ICA_LEGACY_ACCESS_KEY = 'ica.access_token';
const ICA_LEGACY_REFRESH_KEY = 'ica.refresh_token';

/** Subscribers notified when the session is irrecoverably gone. */
type SessionExpiredCallback = () => void;

const sessionExpiredSubscribers = new Set<SessionExpiredCallback>();

/**
 * Subscribe to session-expired notifications from the API layer.
 *
 * The API client drops the stored tokens when a silent refresh fails; this
 * lets the auth context react (back to `unauthenticated`) so the UI never
 * keeps rendering the authenticated view once every request would 401 anyway.
 * Returns an unsubscribe function.
 */
export function onSessionExpired(cb: SessionExpiredCallback): () => void {
  sessionExpiredSubscribers.add(cb);
  return () => {
    sessionExpiredSubscribers.delete(cb);
  };
}

/**
 * Fire after the API layer dropped the stored session. Intentionally NOT
 * called from `clearTokens()`: logout is an intentional sign-out and already
 * updates the auth state itself; only the API layer's failed silent refresh
 * escalates to "session expired".
 */
export function notifySessionExpired(): void {
  // Snapshot before iterating: a subscriber may unsubscribe (or subscribe)
  // while the notification loop runs — oxlint-disable-next-line because the
  // copy is the point, not an accident.
  // oxlint-disable-next-line unicorn/no-useless-spread
  for (const cb of [...sessionExpiredSubscribers]) {
    try {
      cb();
    } catch {
      // A misbehaving subscriber must not break the API call path.
    }
  }
}

export function getAccessToken(): string | null {
  return sessionStorage.getItem(ACCESS_KEY);
}

export function getRefreshToken(): string | null {
  return sessionStorage.getItem(REFRESH_KEY);
}

export function setTokens(accessToken: string, refreshToken: string): void {
  sessionStorage.setItem(ACCESS_KEY, accessToken);
  sessionStorage.setItem(REFRESH_KEY, refreshToken);
}

export function clearTokens(): void {
  sessionStorage.removeItem(ACCESS_KEY);
  sessionStorage.removeItem(REFRESH_KEY);
  // Leftovers from the localStorage era must not resurrect a session the
  // user believes is gone (the keys were `localStorage`-only before).
  localStorage.removeItem(ICA_LEGACY_ACCESS_KEY);
  localStorage.removeItem(ICA_LEGACY_REFRESH_KEY);
}
