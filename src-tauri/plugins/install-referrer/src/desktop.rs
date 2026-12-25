use serde::de::DeserializeOwned;
use tauri::{plugin::PluginApi, AppHandle, Runtime};

use crate::models::InstallReferrerResult;

/// No-op initializer for desktop platforms — there is no Install Referrer
/// API outside of Google Play, so this just stores the `AppHandle` to keep
/// the same shape as the mobile implementation.
pub fn init<R: Runtime, C: DeserializeOwned>(
    app: &AppHandle<R>,
    _api: PluginApi<R, C>,
) -> crate::Result<InstallReferrer<R>> {
    Ok(InstallReferrer(app.clone()))
}

/// Access to the install-referrer APIs on desktop (always empty).
pub struct InstallReferrer<R: Runtime>(#[allow(dead_code)] AppHandle<R>);

impl<R: Runtime> InstallReferrer<R> {
    pub fn get_install_referrer(&self) -> crate::Result<InstallReferrerResult> {
        Ok(InstallReferrerResult::default())
    }
}
