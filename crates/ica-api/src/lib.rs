//! ICA HTTP layer: axum routes, state and the error binding.
//!
//! This crate is the HTTP adapter over the wire contract: the contract itself
//! (request validation, response DTOs, the error vocabulary) lives in
//! `ica-contracts`, and the use cases live in `ica-application` — both are
//! shared with the desktop adapter, so no contract logic is duplicated per
//! transport (Tauri-audit R0.1 §4.3, option C).

pub mod auth;
pub mod error;
pub mod extract;
pub mod host_guard;
pub mod http_parity;
pub mod routes;
pub mod state;

// The contract modules keep their established paths (`crate::dto`, …) inside
// this crate and stay importable as `ica_api::dto` from the outside.
pub use ica_contracts::{body, dto, query};

pub use error::ApiError;
// Consumed by ica-server (`use ica_api::{AiBudgetSettings, …}`, `AI_KEY_SLOT`
// for the secrets slot): keep until a downstream cleanup re-routes them.
pub use ica_application::AiBudgetSettings;
pub use ica_application::AI_KEY_SLOT;
// `ValidationIssue` has no consumer through this alias (application has its
// own validator type); kept for the established `ica_api::` import path.
pub use ica_contracts::error::ValidationIssue;
pub use routes::{router, router_with_mode};
pub use state::{AppConfig, AppState};
