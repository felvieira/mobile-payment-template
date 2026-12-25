// Google Play Install Referrer bridge.
//
// On first app open, Google Play can deliver the referrer string that was
// attached to the install (e.g. `utm_source=google&utm_medium=cpc&gclid=...`)
// when the Play listing was reached through a Google Ads click that is
// linked to this app. This plugin calls into the native Android side (see
// `android/src/main/java/.../InstallReferrerPlugin.kt`) to fetch and parse
// that referrer string, so the JS side can persist the gclid and attribute
// later Google Play Billing purchases back to the ad click.
//
// On non-Android platforms (desktop) the command returns an all-`None`
// result — there is no equivalent API there.
//
// Structure follows the official Tauri v2 "local mobile plugin" pattern
// (https://v2.tauri.app/develop/plugins/#mobile-plugin), the same one used
// by e.g. tauri-plugin-geolocation/tauri-plugin-biometric upstream: a
// standalone crate with its own `build.rs` (via the `tauri-plugin` build
// helper) and an `android/` Gradle module, consumed by the `app` crate via a
// `path` dependency in `../Cargo.toml`. This crate is not published to
// crates.io; it only exists for this repo.

use tauri::{
    plugin::{Builder, TauriPlugin},
    Manager, Runtime,
};

pub use models::*;

#[cfg(not(target_os = "android"))]
mod desktop;
#[cfg(target_os = "android")]
mod mobile;

mod commands;
mod error;
mod models;

pub use error::{Error, Result};

#[cfg(not(target_os = "android"))]
use desktop::InstallReferrer;
#[cfg(target_os = "android")]
use mobile::InstallReferrer;

/// Extensions to [`tauri::App`], [`tauri::AppHandle`], [`tauri::WebviewWindow`],
/// [`tauri::Webview`] and [`tauri::Window`] to access the install-referrer APIs.
pub trait InstallReferrerExt<R: Runtime> {
    fn install_referrer(&self) -> &InstallReferrer<R>;
}

impl<R: Runtime, T: Manager<R>> crate::InstallReferrerExt<R> for T {
    fn install_referrer(&self) -> &InstallReferrer<R> {
        self.state::<InstallReferrer<R>>().inner()
    }
}

/// Initializes the install-referrer plugin.
///
/// On Android this binds to the native `InstallReferrerPlugin` Kotlin class
/// (identifier `"app.tauri.installreferrer"`, matching the
/// `android/` module below). On other platforms it registers a no-op handle
/// so `get_install_referrer` still resolves (with all fields `None`) instead
/// of failing.
pub fn init<R: Runtime>() -> TauriPlugin<R> {
    Builder::new("install-referrer")
        .invoke_handler(tauri::generate_handler![commands::get_install_referrer])
        .setup(|app, api| {
            #[cfg(target_os = "android")]
            let install_referrer = mobile::init(app, api)?;
            #[cfg(not(target_os = "android"))]
            let install_referrer = desktop::init(app, api)?;
            app.manage(install_referrer);
            Ok(())
        })
        .build()
}
