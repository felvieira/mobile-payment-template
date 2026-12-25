// register_listener e remove_listener são os nomes que o addPluginListener() do JS chama.
const COMMANDS: &[&str] = &[
    "get_token",
    "delete_token",
    "get_launch_url",
    "register_listener",
    "remove_listener",
];

fn main() {
    tauri_plugin::Builder::new(COMMANDS)
        .android_path("android")
        .build();
}
