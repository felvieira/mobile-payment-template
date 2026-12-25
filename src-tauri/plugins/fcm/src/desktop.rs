use serde::de::DeserializeOwned;
use tauri::{plugin::PluginApi, AppHandle, Runtime};

use crate::models::*;

pub fn init<R: Runtime, C: DeserializeOwned>(
    app: &AppHandle<R>,
    _api: PluginApi<R, C>,
) -> crate::Result<Fcm<R>> {
    Ok(Fcm(app.clone()))
}

pub struct Fcm<R: Runtime>(AppHandle<R>);

impl<R: Runtime> Fcm<R> {
    pub async fn get_token(&self) -> crate::Result<GetTokenResponse> {
        Ok(GetTokenResponse { token: None })
    }

    pub async fn delete_token(&self) -> crate::Result<DeleteTokenResponse> {
        Ok(DeleteTokenResponse { success: true })
    }

    pub async fn get_launch_url(&self) -> crate::Result<GetLaunchUrlResponse> {
        Ok(GetLaunchUrlResponse { url: None })
    }
}
