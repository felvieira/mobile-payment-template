use serde::de::DeserializeOwned;
use tauri::{
    plugin::{PluginApi, PluginHandle},
    AppHandle, Runtime,
};

use crate::models::*;

const PLUGIN_IDENTIFIER: &str = "app.tauri.fcm";

pub fn init<R: Runtime, C: DeserializeOwned>(
    _app: &AppHandle<R>,
    api: PluginApi<R, C>,
) -> crate::Result<Fcm<R>> {
    let handle = api.register_android_plugin(PLUGIN_IDENTIFIER, "FcmPlugin")?;

    Ok(Fcm(handle))
}

pub struct Fcm<R: Runtime>(PluginHandle<R>);

impl<R: Runtime> Fcm<R> {
    pub async fn get_token(&self) -> crate::Result<GetTokenResponse> {
        self.0.run_mobile_plugin_async("getToken", ()).await.map_err(Into::into)
    }

    pub async fn delete_token(&self) -> crate::Result<DeleteTokenResponse> {
        self.0.run_mobile_plugin_async("deleteToken", ()).await.map_err(Into::into)
    }

    pub async fn get_launch_url(&self) -> crate::Result<GetLaunchUrlResponse> {
        self.0.run_mobile_plugin_async("getLaunchUrl", ()).await.map_err(Into::into)
    }
}
