//! Host-header guard (audit remediation).
//!
//! The service binds loopback only and the desktop host talks to it through
//! `127.0.0.1`/`ica.localhost`. A `Host` header naming anything else can only
//! come from a DNS-rebinding page or a misdirected proxy: Local mode has no
//! bearer token to stop such a page from *reading* responses (no CORS layer
//! means the browser still blocks the read, but form posts and probes are
//! possible), and in MultiUser mode the guard removes the request before the
//! auth layer even runs. The guard is therefore on in BOTH modes — this API
//! is not a public host.

use axum::{
    extract::Request,
    http::header::HOST,
    middleware::Next,
    response::{IntoResponse, Response},
};

use crate::auth;

/// The only hostnames this service is reachable under.
fn is_loopback_host(host: &str) -> bool {
    let host = host.trim();
    let bare = strip_port(host);
    bare.eq_ignore_ascii_case("127.0.0.1")
        || bare.eq_ignore_ascii_case("localhost")
        || bare == "::1"
        || bare.eq_ignore_ascii_case("[::1]")
        // The Tauri custom scheme proxies with an `ica.localhost` authority.
        || bare.eq_ignore_ascii_case("ica.localhost")
}

/// Strip the port suffix without breaking bare IPv6 literals (`::1` keeps its
/// colons; `127.0.0.1:8011` loses the port; `[::1]:9000` keeps the brackets).
fn strip_port(host: &str) -> &str {
    if host.starts_with('[') {
        return match host.find(']') {
            Some(end) => &host[..=end],
            None => host,
        };
    }
    // Exactly one colon separates host and port; more colons is a bare IPv6
    // literal, which carries no port.
    match host.split(':').count() {
        2 => host.split(':').next().unwrap_or(host),
        _ => host,
    }
}

fn host_allowed(host: Option<&str>) -> bool {
    match host {
        // No Host header at all: HTTP/1.0 clients and raw HTTP/2. The loopback
        // bind is the real control; a missing header is not a rebinding probe.
        None => true,
        Some(host) => is_loopback_host(host),
    }
}

/// Reject any request whose `Host` header does not name the loopback.
pub async fn guard(request: Request, next: Next) -> Response {
    if host_allowed(
        request
            .headers()
            .get(HOST)
            .and_then(|value| value.to_str().ok()),
    ) {
        next.run(request).await
    } else {
        auth::forbidden("This service is reachable on the local machine only").into_response()
    }
}

#[cfg(test)]
mod tests {
    use super::is_loopback_host;

    #[test]
    fn loopback_host_forms_are_accepted() {
        for host in [
            "127.0.0.1",
            "127.0.0.1:8011",
            "localhost",
            "LOCALHOST:8000",
            "[::1]:9000",
            "[::1]",
            "::1",
            "ica.localhost",
            "ica.localhost:3000",
        ] {
            assert!(is_loopback_host(host), "{host} must be accepted");
        }
    }

    #[test]
    fn foreign_hosts_are_rejected() {
        for host in [
            "attacker.example",
            "attacker.example:80",
            "192.168.1.10:8080",
            "0.0.0.0",
            "[fd00::1]:8080",
            "10.0.0.1",
            "",
        ] {
            assert!(!is_loopback_host(host), "{host} must be rejected");
        }
    }
}
