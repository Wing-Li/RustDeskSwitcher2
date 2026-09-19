mod launcher;
mod model;
mod storage;

use model::AppData;
use std::{
    path::{Path, PathBuf},
    sync::Mutex,
};
use tauri::{AppHandle, Manager, State};

struct StoreLock(Mutex<()>);
fn data_path(app: &AppHandle) -> Result<PathBuf, String> {
    // 原生冒烟测试使用独立目录；发布版始终使用系统应用配置目录。
    #[cfg(debug_assertions)]
    if let Some(path) = std::env::var_os("RDSW_TEST_DATA_DIR") {
        let root = PathBuf::from(path);
        if !root.is_absolute() {
            return Err("测试配置目录必须是绝对路径。".into());
        }
        return Ok(root.join("connections.json"));
    }
    app.path()
        .app_config_dir()
        .map(|p| p.join("connections.json"))
        .map_err(|e| format!("无法确定配置目录：{e}"))
}
#[tauri::command]
fn load_data(app: AppHandle, lock: State<StoreLock>) -> Result<AppData, String> {
    let _guard = lock.0.lock().map_err(|_| "配置正在被其他操作使用。")?;
    storage::load(&data_path(&app)?)
}
#[tauri::command]
fn save_data(app: AppHandle, lock: State<StoreLock>, data: AppData) -> Result<(), String> {
    let _guard = lock.0.lock().map_err(|_| "配置正在被其他操作使用。")?;
    storage::save(&data_path(&app)?, &data)
}
#[tauri::command]
fn discover_client(preferred: String) -> launcher::ClientInfo {
    launcher::discover(preferred.trim())
}
#[tauri::command]
fn launch_connection(
    app: AppHandle,
    lock: State<StoreLock>,
    server_id: String,
    peer_id: String,
    force_relay: bool,
    mode: Option<model::ConnectionMode>,
) -> Result<(), String> {
    let data = {
        let _guard = lock.0.lock().map_err(|_| "配置正在被其他操作使用。")?;
        storage::load(&data_path(&app)?)?
    };
    let server = data
        .servers
        .iter()
        .find(|s| s.id == server_id)
        .ok_or("服务器已被删除，请重新选择。")?;
    let args = model::connection_args(server, &peer_id, force_relay, mode.unwrap_or_default())?;
    let client = launcher::discover(&data.rustdesk_path);
    let path = client
        .path
        .ok_or("未找到 RustDesk。请先安装 RustDesk，或在应用设置中选择程序路径。")?;
    launcher::launch(&path, &args)
}
#[tauri::command]
fn read_import(path: String) -> Result<String, String> {
    storage::read_limited(Path::new(&path))
}
#[tauri::command]
fn export_config(path: String, content: String) -> Result<(), String> {
    if content.len() as u64 > storage::MAX_FILE_SIZE {
        return Err("配置文件不能超过 4 MB。".into());
    }
    let data: AppData = serde_json::from_str(&content).map_err(|_| "导出内容格式无效。")?;
    storage::save(Path::new(&path), &data)
}
fn show_window(app: &AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.show();
        let _ = window.unminimize();
        let _ = window.set_focus();
    }
}
#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _, _| {
            show_window(app)
        }))
        .plugin(tauri_plugin_dialog::init())
        .manage(StoreLock(Mutex::new(())))
        .invoke_handler(tauri::generate_handler![
            load_data,
            save_data,
            discover_client,
            launch_connection,
            read_import,
            export_config
        ])
        .setup(|app| {
            use tauri::{
                menu::{Menu, MenuItem},
                tray::TrayIconBuilder,
            };
            let show = MenuItem::with_id(app, "show", "打开连接管理器", true, None::<&str>)?;
            let hide = MenuItem::with_id(app, "hide", "收起到托盘", true, None::<&str>)?;
            let quit = MenuItem::with_id(app, "quit", "退出", true, None::<&str>)?;
            let menu = Menu::with_items(app, &[&show, &hide, &quit])?;
            let mut tray = TrayIconBuilder::new()
                .tooltip("RustDesk 连接管理器")
                .menu(&menu)
                .on_menu_event(|app, event| match event.id.as_ref() {
                    "show" => show_window(app),
                    "hide" => {
                        if let Some(window) = app.get_webview_window("main") {
                            let _ = window.hide();
                        }
                    }
                    "quit" => app.exit(0),
                    _ => (),
                });
            if let Some(icon) = app.default_window_icon() {
                tray = tray.icon(icon.clone());
            }
            tray.build(app)?;
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("无法启动 RustDesk 连接管理器");
}
