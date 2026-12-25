use tauri::{command, AppHandle, Runtime};

use crate::models::*;
use crate::{FcmExt, Result};

#[command]
pub(crate) async fn get_token<R: Runtime>(app: AppHandle<R>) -> Result<GetTokenResponse> {
    app.fcm().get_token().await
}

#[command]
pub(crate) async fn delete_token<R: Runtime>(app: AppHandle<R>) -> Result<DeleteTokenResponse> {
    app.fcm().delete_token().await
}

#[command]
pub(crate) async fn get_launch_url<R: Runtime>(app: AppHandle<R>) -> Result<GetLaunchUrlResponse> {
    app.fcm().get_launch_url().await
}
