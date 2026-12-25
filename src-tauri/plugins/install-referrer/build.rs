const COMMANDS: &[&str] = &["get_install_referrer"];

fn main() {
    let result = tauri_plugin::Builder::new(COMMANDS)
        .android_path("android")
        .try_build();

    // When building documentation for Android the plugin build result is
    // always Err() and is irrelevant to the crate documentation build (same
    // guard used by the official Tauri plugins, e.g. tauri-plugin-biometric).
    if !(cfg!(docsrs) && std::env::var("TARGET").unwrap().contains("android")) {
        result.unwrap();
    }
}
