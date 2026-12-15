use serde::Serialize;
use std::{
    path::{Path, PathBuf},
    process::{Command, Stdio},
};

#[derive(Serialize)]
pub struct ClientInfo {
    pub path: Option<String>,
    pub platform: String,
}

fn executable(path: &Path) -> Option<PathBuf> {
    #[cfg(target_os = "macos")]
    if path.extension().is_some_and(|e| e == "app") {
        for name in ["RustDesk", "rustdesk"] {
            let candidate = path.join("Contents/MacOS").join(name);
            if candidate.is_file() {
                return Some(candidate);
            }
        }
    }
    if !path.is_absolute() || !path.is_file() {
        return None;
    }
    // 防止误选管理器自身，导致单实例窗口只被聚焦而没有启动 RustDesk。
    if path.file_stem().is_some_and(|name| {
        name.eq_ignore_ascii_case(env!("CARGO_PKG_NAME"))
            || name.eq_ignore_ascii_case("rustdesk-switcher")
    }) {
        return None;
    }
    if let (Ok(candidate), Ok(current)) = (
        path.canonicalize(),
        std::env::current_exe().and_then(|p| p.canonicalize()),
    ) {
        if candidate == current {
            return None;
        }
    }
    #[cfg(windows)]
    if !path
        .extension()
        .is_some_and(|e| e.eq_ignore_ascii_case("exe"))
    {
        return None;
    }
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        if path.metadata().ok()?.permissions().mode() & 0o111 == 0 {
            return None;
        }
    }
    Some(path.to_path_buf())
}
pub fn discover(preferred: &str) -> ClientInfo {
    let path = if preferred.is_empty() {
        candidates().into_iter().find_map(|p| executable(&p))
    } else {
        executable(Path::new(preferred))
    };
    ClientInfo {
        path: path.map(|p| p.to_string_lossy().into_owned()),
        platform: std::env::consts::OS.into(),
    }
}
fn candidates() -> Vec<PathBuf> {
    let mut paths = Vec::new();
    #[cfg(windows)]
    {
        paths.extend(registry_candidates());
        for key in ["ProgramFiles", "ProgramFiles(x86)", "LOCALAPPDATA"] {
            if let Some(root) = std::env::var_os(key) {
                paths.push(PathBuf::from(&root).join("RustDesk/rustdesk.exe"));
                paths.push(PathBuf::from(root).join("Programs/RustDesk/rustdesk.exe"));
            }
        }
    }
    #[cfg(target_os = "macos")]
    {
        paths.push(PathBuf::from("/Applications/RustDesk.app"));
        if let Some(home) = std::env::var_os("HOME") {
            paths.push(PathBuf::from(home).join("Applications/RustDesk.app"));
        }
    }
    #[cfg(target_os = "linux")]
    for path in [
        "/usr/bin/rustdesk",
        "/usr/local/bin/rustdesk",
        "/opt/rustdesk/rustdesk",
    ] {
        paths.push(PathBuf::from(path));
    }
    if let Some(value) = std::env::var_os("PATH") {
        let name = if cfg!(windows) {
            "rustdesk.exe"
        } else {
            "rustdesk"
        };
        paths.extend(
            std::env::split_paths(&value)
                .filter(|p| p.is_absolute())
                .map(|p| p.join(name)),
        );
    }
    paths
}
#[cfg(windows)]
fn registry_candidates() -> Vec<PathBuf> {
    use winreg::{
        enums::{HKEY_CURRENT_USER, HKEY_LOCAL_MACHINE},
        RegKey,
    };
    let mut paths = Vec::new();
    for hive in [HKEY_CURRENT_USER, HKEY_LOCAL_MACHINE] {
        let root = RegKey::predef(hive);
        for key in [
            "SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall",
            "SOFTWARE\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Uninstall",
        ] {
            if let Ok(uninstall) = root.open_subkey(key) {
                for child in uninstall.enum_keys().flatten() {
                    let Ok(entry) = uninstall.open_subkey(child) else {
                        continue;
                    };
                    let name: String = entry.get_value("DisplayName").unwrap_or_default();
                    if !name.to_lowercase().contains("rustdesk") {
                        continue;
                    }
                    if let Ok(location) = entry.get_value::<String, _>("InstallLocation") {
                        paths.push(PathBuf::from(location.trim_matches('"')).join("rustdesk.exe"));
                    }
                    if let Ok(icon) = entry.get_value::<String, _>("DisplayIcon") {
                        if let Some(path) = registry_icon_candidate(&icon) {
                            paths.push(path);
                        }
                    }
                }
            }
        }
    }
    paths
}
#[cfg(windows)]
fn registry_icon_candidate(icon: &str) -> Option<PathBuf> {
    let value = icon
        .rsplit_once(',')
        .filter(|(_, suffix)| suffix.trim().parse::<i32>().is_ok())
        .map(|(p, _)| p)
        .unwrap_or(icon);
    let path = PathBuf::from(value.trim().trim_matches('"'));
    // 名称包含 RustDesk 的其他应用也有卸载记录，图标必须指向真实客户端。
    path.file_name()
        .is_some_and(|name| name.eq_ignore_ascii_case("rustdesk.exe"))
        .then_some(path)
}
pub fn launch(path: &str, args: &[String]) -> Result<(), String> {
    let program =
        executable(Path::new(path)).ok_or("RustDesk 程序不存在或不能执行，请在设置中重新选择。")?;
    let mut command = Command::new(program);
    command
        .args(args)
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null());
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        command.creation_flags(0x08000000);
    }
    let mut child = command
        .spawn()
        .map_err(|e| format!("无法启动 RustDesk：{e}"))?;
    // 回收子进程；成功启动仅表示请求已发出，不表示远端已连接。
    std::thread::spawn(move || {
        let _ = child.wait();
    });
    Ok(())
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn explicit_missing_program_never_falls_back() {
        assert!(discover("/not-a-real-rustdesk-path").path.is_none());
    }
    #[test]
    fn missing_program_returns_actionable_error() {
        assert!(launch("/not-a-real-rustdesk-path", &[]).is_err());
    }
    #[test]
    fn manager_cannot_launch_itself() {
        let current = std::env::current_exe().unwrap();
        assert!(discover(&current.to_string_lossy()).path.is_none());
        assert!(launch(&current.to_string_lossy(), &[]).is_err());
    }
    #[cfg(windows)]
    #[test]
    fn registry_ignores_switcher_and_uninstaller_icons() {
        assert!(
            registry_icon_candidate(r#""D:\soft\RustDesk Switcher\rustdesk-switcher.exe",0"#)
                .is_none()
        );
        assert!(registry_icon_candidate(r"D:\RustDesk\uninstall.exe").is_none());
        assert_eq!(
            registry_icon_candidate(r#""D:\soft, apps\RustDesk\RustDesk.exe",-1"#),
            Some(PathBuf::from(r"D:\soft, apps\RustDesk\RustDesk.exe"))
        );
    }
}
