use serde::de::DeserializeOwned;
use tauri::{
    plugin::{PluginApi, PluginHandle},
    AppHandle, Runtime,
};

use crate::models::{GetInstallReferrerArgs, InstallReferrerResult};

const PLUGIN_IDENTIFIER: &str = "app.tauri.installreferrer";

/// Initializes the Kotlin plugin class on Android.
pub fn init<R: Runtime, C: DeserializeOwned>(
    _app: &AppHandle<R>,
    api: PluginApi<R, C>,
) -> crate::Result<InstallReferrer<R>> {
    let handle = api.register_android_plugin(PLUGIN_IDENTIFIER, "InstallReferrerPlugin")?;

    Ok(InstallReferrer(handle))
}

/// Access to the install-referrer APIs on mobile.
pub struct InstallReferrer<R: Runtime>(PluginHandle<R>);

impl<R: Runtime> InstallReferrer<R> {
    pub fn get_install_referrer(&self) -> crate::Result<InstallReferrerResult> {
        self.0
            .run_mobile_plugin("getInstallReferrer", GetInstallReferrerArgs::default())
            .map_err(Into::into)
    }
}
