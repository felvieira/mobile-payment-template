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
use desktop::Fcm;
#[cfg(target_os = "android")]
use mobile::Fcm;

pub trait FcmExt<R: Runtime> {
    fn fcm(&self) -> &Fcm<R>;
}

impl<R: Runtime, T: Manager<R>> crate::FcmExt<R> for T {
    fn fcm(&self) -> &Fcm<R> {
        self.state::<Fcm<R>>().inner()
    }
}

pub fn init<R: Runtime>() -> TauriPlugin<R> {
    Builder::new("fcm")
        .invoke_handler(tauri::generate_handler![
            commands::get_token,
            commands::delete_token,
            commands::get_launch_url,
        ])
        .setup(|app, api| {
            #[cfg(target_os = "android")]
            let fcm = mobile::init(app, api)?;
            #[cfg(not(target_os = "android"))]
            let fcm = desktop::init(app, api)?;
            app.manage(fcm);
            Ok(())
        })
        .build()
}
