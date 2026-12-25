use tauri::{AppHandle, Runtime};

use crate::{InstallReferrerExt, InstallReferrerResult};

/// Fetches the Google Play Install Referrer for the current install, if any.
///
/// Returns an all-`None` result on non-Android platforms or when the Play
/// Install Referrer API is unavailable (e.g. FEATURE_NOT_SUPPORTED, no Play
/// Store, emulator without Play services, etc).
#[tauri::command]
pub(crate) async fn get_install_referrer<R: Runtime>(
    app: AppHandle<R>,
) -> Result<InstallReferrerResult, String> {
    app.install_referrer()
        .get_install_referrer()
        .map_err(|e| e.to_string())
}
