use crate::model::AppData;
use std::{
    fs,
    io::{Read, Write},
    path::Path,
};
pub const MAX_FILE_SIZE: u64 = 4 * 1024 * 1024;

pub fn read_limited(path: &Path) -> Result<String, String> {
    let file = fs::File::open(path).map_err(|e| format!("无法读取文件：{e}"))?;
    let mut content = String::new();
    file.take(MAX_FILE_SIZE + 1)
        .read_to_string(&mut content)
        .map_err(|_| "文件不是有效的 UTF-8 文本。")?;
    if content.len() as u64 > MAX_FILE_SIZE {
        return Err("配置文件不能超过 4 MB。".into());
    }
    Ok(content)
}
pub fn load(path: &Path) -> Result<AppData, String> {
    if !path
        .try_exists()
        .map_err(|e| format!("无法检查配置文件：{e}"))?
    {
        return Ok(AppData::default());
    }
    let content = read_limited(path)?;
    let data: AppData =
        serde_json::from_str(&content).map_err(|_| "配置文件损坏或版本不兼容，原文件已保留。")?;
    data.into_current()
}
pub fn atomic_write(path: &Path, bytes: &[u8]) -> Result<(), String> {
    let parent = path.parent().ok_or("目标路径无效。")?;
    fs::create_dir_all(parent).map_err(|e| format!("无法创建配置目录：{e}"))?;
    // 同目录临时文件确保原子替换；写入失败时保留旧文件。
    let mut temporary =
        tempfile::NamedTempFile::new_in(parent).map_err(|e| format!("无法创建临时文件：{e}"))?;
    temporary
        .write_all(bytes)
        .and_then(|_| temporary.as_file().sync_all())
        .map_err(|e| format!("无法保存配置：{e}"))?;
    temporary
        .persist(path)
        .map_err(|e| format!("无法替换配置文件：{}", e.error))?;
    Ok(())
}
pub fn save(path: &Path, data: &AppData) -> Result<(), String> {
    data.validate()?;
    let bytes = serde_json::to_vec_pretty(data).map_err(|e| format!("无法编码配置：{e}"))?;
    if bytes.len() as u64 > MAX_FILE_SIZE {
        return Err("配置超过 4 MB，无法保存。".into());
    }
    atomic_write(path, &bytes)
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn save_round_trip_and_invalid_save_preserves_original() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("connections.json");
        let mut data = AppData::default();
        save(&path, &data).unwrap();
        data.servers[0].name = "第二次写入".into();
        save(&path, &data).unwrap();
        assert_eq!(load(&path).unwrap().servers[0].name, "第二次写入");
        data.servers.clear();
        assert!(save(&path, &data).is_err());
        assert_eq!(load(&path).unwrap().servers.len(), 1);
    }
    #[test]
    fn corrupt_file_is_not_silently_reset() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("connections.json");
        fs::write(&path, b"broken").unwrap();
        assert!(load(&path).is_err());
        assert_eq!(fs::read(&path).unwrap(), b"broken");
    }
    #[test]
    fn legacy_devices_migrate_without_losing_names_or_changing_the_original() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("connections.json");
        let legacy = include_str!("../../tests/fixtures/legacy-connections.json");
        fs::write(&path, legacy).unwrap();
        let data = load(&path).unwrap();
        assert_eq!(data.version, 2);
        assert_eq!(data.recent.len(), 2);
        assert_eq!(data.recent[0].id, "legacy-0");
        assert_eq!(data.recent[0].name, "办公室电脑");
        assert_eq!(data.recent[0].note, "靠窗工位");
        assert!(data.recent[0].launched_at.is_some());
        assert_eq!(data.recent[1].id, "legacy-1");
        assert_eq!(data.recent[1].name, "家里电脑");
        assert!(data.recent[1].launched_at.is_none());
        assert_eq!(data.selected_server_id, "two");
        assert_eq!(data.rustdesk_path, r"D:\RustDesk\rustdesk.exe");
        assert_eq!(fs::read_to_string(&path).unwrap(), legacy);
        save(&path, &data).unwrap();
        let exported: serde_json::Value =
            serde_json::from_str(&read_limited(&path).unwrap()).unwrap();
        assert!(exported.get("devices").is_none());
        let loaded = load(&path).unwrap();
        assert_eq!(loaded.recent[1].note, "书房");
        assert_eq!(loaded.rustdesk_path, data.rustdesk_path);
    }
}
