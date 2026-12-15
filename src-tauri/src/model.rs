use serde::{Deserialize, Serialize};
use std::collections::HashSet;
pub const MAX_RECENT_CONNECTIONS: usize = 10000;

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ServerProfile {
    pub id: String,
    pub name: String,
    pub host: String,
    pub key: String,
    pub color: String,
}
#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LegacyDevice {
    pub id: String,
    pub server_id: String,
    pub name: String,
    pub peer_id: String,
    pub note: String,
    pub force_relay: bool,
}
#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RecentConnection {
    pub id: String,
    pub server_id: String,
    pub peer_id: String,
    #[serde(default)]
    pub name: String,
    #[serde(default)]
    pub note: String,
    pub launched_at: Option<String>,
    pub force_relay: bool,
}
#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AppData {
    pub version: u32,
    pub servers: Vec<ServerProfile>,
    #[serde(default, rename = "devices", skip_serializing)]
    pub legacy_devices: Vec<LegacyDevice>,
    pub recent: Vec<RecentConnection>,
    pub selected_server_id: String,
    pub rustdesk_path: String,
}
impl Default for AppData {
    fn default() -> Self {
        Self {
            version: 2,
            servers: vec![ServerProfile {
                id: "public".into(),
                name: "公共服务器".into(),
                host: "public".into(),
                key: String::new(),
                color: "blue".into(),
            }],
            legacy_devices: vec![],
            recent: vec![],
            selected_server_id: "public".into(),
            rustdesk_path: String::new(),
        }
    }
}
pub fn normalize_peer_id(value: &str) -> Result<String, String> {
    let id: String = value.chars().filter(|c| !c.is_whitespace()).collect();
    if id.is_empty()
        || id.len() > 64
        || !id.as_bytes()[0].is_ascii_alphanumeric()
        || !id
            .bytes()
            .all(|c| c.is_ascii_alphanumeric() || c == b'-' || c == b'_')
    {
        return Err("设备 ID 无效，只允许字母、数字、短横线和下划线。".into());
    }
    Ok(id)
}
pub fn validate_host(host: &str) -> Result<(), String> {
    if host == "public" {
        return Ok(());
    }
    if host.is_empty()
        || host.len() > 256
        || host
            .chars()
            .any(|c| c.is_whitespace() || "/?#@\\".contains(c))
    {
        return Err("服务器地址无效，请填写域名或 IP，可附带端口。".into());
    }
    let parsed =
        url::Url::parse(&format!("http://{host}")).map_err(|_| "服务器地址或端口无效。")?;
    if parsed.host_str().is_none()
        || parsed.port() == Some(0)
        || !parsed.username().is_empty()
        || parsed.password().is_some()
    {
        return Err("服务器地址或端口无效。".into());
    }
    Ok(())
}
fn validate_address(host: &str, key: &str) -> Result<(), String> {
    validate_host(host)?;
    if key.len() > 256
        || !key
            .bytes()
            .all(|c| c.is_ascii_alphanumeric() || b"+/=_-".contains(&c))
    {
        return Err("服务器公钥格式无效。".into());
    }
    Ok(())
}
pub fn validate_server(server: &ServerProfile) -> Result<(), String> {
    if server.name.trim().is_empty() || server.name.chars().count() > 60 {
        return Err("服务器名称无效。".into());
    }
    validate_address(&server.host, &server.key)?;
    if !["blue", "violet", "emerald", "amber", "rose"].contains(&server.color.as_str()) {
        return Err("服务器标识颜色无效。".into());
    }
    Ok(())
}
fn check_ids<'a>(ids: impl Iterator<Item = &'a str>) -> Result<(), String> {
    let mut seen = HashSet::new();
    for id in ids {
        if id.is_empty() || id.len() > 80 || !seen.insert(id) {
            return Err("配置包含空白或重复标识。".into());
        }
    }
    Ok(())
}
impl AppData {
    pub fn into_current(mut self) -> Result<Self, String> {
        if self.version == 1 {
            if self.legacy_devices.len() > 5000 || self.recent.len() > 100 {
                return Err("旧版配置数量超过限制。".into());
            }
            check_ids(self.legacy_devices.iter().map(|d| d.id.as_str()))?;
            let servers: HashSet<_> = self.servers.iter().map(|s| s.id.as_str()).collect();
            let mut peers = HashSet::new();
            let mut used_ids: HashSet<String> = self.recent.iter().map(|r| r.id.clone()).collect();
            for device in self.legacy_devices.drain(..) {
                if !servers.contains(device.server_id.as_str())
                    || device.name.trim().is_empty()
                    || device.name.chars().count() > 100
                    || device.note.chars().count() > 500
                    || normalize_peer_id(&device.peer_id)? != device.peer_id
                    || !peers.insert((device.server_id.clone(), device.peer_id.clone()))
                {
                    return Err("旧版设备的名称、备注或服务器无效，或存在重复设备。".into());
                }
                if let Some(recent) = self
                    .recent
                    .iter_mut()
                    .find(|r| r.server_id == device.server_id && r.peer_id == device.peer_id)
                {
                    if recent.name.is_empty() {
                        recent.name = device.name;
                    }
                    if recent.note.is_empty() {
                        recent.note = device.note;
                    }
                } else {
                    let mut index = 0;
                    while used_ids.contains(&format!("legacy-{index}")) {
                        index += 1;
                    }
                    let id = format!("legacy-{index}");
                    used_ids.insert(id.clone());
                    self.recent.push(RecentConnection {
                        id,
                        server_id: device.server_id,
                        peer_id: device.peer_id,
                        name: device.name,
                        note: device.note,
                        launched_at: None,
                        force_relay: device.force_relay,
                    });
                }
            }
            self.version = 2;
        }
        self.validate()?;
        Ok(self)
    }
    pub fn validate(&self) -> Result<(), String> {
        if self.version != 2 || !self.legacy_devices.is_empty() {
            return Err("配置版本不受支持。".into());
        }
        if self.servers.is_empty()
            || self.servers.len() > 100
            || self.recent.len() > MAX_RECENT_CONNECTIONS
        {
            return Err("配置数量超过限制，或服务器列表为空。".into());
        }
        check_ids(self.servers.iter().map(|s| s.id.as_str()))?;
        check_ids(self.recent.iter().map(|s| s.id.as_str()))?;
        for server in &self.servers {
            validate_server(server)?;
        }
        let ids: HashSet<&str> = self.servers.iter().map(|s| s.id.as_str()).collect();
        if !ids.contains(self.selected_server_id.as_str()) {
            return Err("当前服务器不存在。".into());
        }
        let mut peers = HashSet::new();
        for recent in &self.recent {
            if !ids.contains(recent.server_id.as_str())
                || recent.name.chars().count() > 100
                || recent.note.chars().count() > 500
                || recent
                    .launched_at
                    .as_ref()
                    .is_some_and(|date| date.is_empty() || date.len() > 40)
            {
                return Err("连接历史格式无效。".into());
            }
            if normalize_peer_id(&recent.peer_id)? != recent.peer_id
                || !peers.insert((&recent.server_id, &recent.peer_id))
            {
                return Err("同一服务器下的连接记录重复或设备 ID 无效。".into());
            }
        }
        if self.rustdesk_path.len() > 4096 || self.rustdesk_path.contains('\0') {
            return Err("程序路径无效。".into());
        }
        Ok(())
    }
}
#[derive(Clone, Copy, Debug, Default, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum ConnectionMode {
    #[default]
    Remote,
    FileTransfer,
}

// 本地连接按标识查配置，临时连接只接收地址和公钥，启动路径始终由本机决定。
#[derive(Deserialize)]
#[serde(untagged, deny_unknown_fields)]
pub enum ConnectionServer {
    Saved(String),
    Shared { host: String, key: String },
}

// 参数作为独立 argv 传给 RustDesk，禁止将用户输入交给 shell 解释。
pub fn connection_args(
    data: &AppData,
    server: &ConnectionServer,
    peer_id: &str,
    relay: bool,
    mode: ConnectionMode,
) -> Result<Vec<String>, String> {
    let (host, key) = match server {
        ConnectionServer::Saved(id) => {
            let profile = data
                .servers
                .iter()
                .find(|s| s.id == *id)
                .ok_or("服务器已被删除，请重新选择。")?;
            (&profile.host, &profile.key)
        }
        ConnectionServer::Shared { host, key } => {
            if host.contains(['&', '=', '%']) || (host == "public" && !key.is_empty()) {
                return Err("共享连接的服务器地址或公钥无效。".into());
            }
            (host, key)
        }
    };
    validate_address(host, key)?;
    let peer = normalize_peer_id(peer_id)?;
    // RustDesk 会将 --connect 再转成 URI。直接使用编码后的 URI，避免
    // Base64 公钥中的 + 被解码为空格，以及 --relay 产生第二个问号。
    let action = match mode {
        ConnectionMode::Remote => "connect",
        ConnectionMode::FileTransfer => "file-transfer",
    };
    let mut target = url::Url::parse(&format!("rustdesk://{action}/{peer}@{host}"))
        .map_err(|_| "无法生成连接地址。")?;
    if host != "public" && !key.is_empty() {
        target.query_pairs_mut().append_pair("key", key);
    }
    if relay {
        target.query_pairs_mut().append_pair("relay", "true");
    }
    Ok(vec![target.to_string()])
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn cross_server_args_keep_key_and_port() {
        let mut data = AppData::default();
        let profile = &mut data.servers[0];
        profile.host = "rd.example.com:21116".into();
        profile.key = "ab+/cd=".into();
        let server = ConnectionServer::Saved(profile.id.clone());
        let args =
            connection_args(&data, &server, "123 456 789", true, ConnectionMode::Remote).unwrap();
        let shared: ConnectionServer =
            serde_json::from_str(r#"{"host":"rd.example.com:21116","key":"ab+/cd="}"#).unwrap();
        let temporary = connection_args(
            &AppData::default(),
            &shared,
            "123456789",
            true,
            ConnectionMode::Remote,
        )
        .unwrap();
        assert_eq!(temporary, args);
        assert_eq!(args.len(), 1);
        let uri = url::Url::parse(&args[0]).unwrap();
        assert_eq!(uri.path(), "/123456789@rd.example.com:21116");
        let query: std::collections::HashMap<_, _> = uri.query_pairs().collect();
        assert_eq!(query.get("key").unwrap(), "ab+/cd=");
        assert_eq!(query.get("relay").unwrap(), "true");
        assert!(args[0].contains("%2B"));
    }
    #[test]
    fn public_target_omits_key() {
        assert_eq!(
            connection_args(
                &AppData::default(),
                &ConnectionServer::Saved("public".into()),
                "office-1",
                false,
                ConnectionMode::Remote
            )
            .unwrap(),
            vec!["rustdesk://connect/office-1@public"]
        );
    }
    #[test]
    fn rejects_invalid_shared_targets_and_missing_profiles() {
        let data = AppData::default();
        let connect =
            |server| connection_args(&data, &server, "123", false, ConnectionMode::Remote);
        assert!(connect(ConnectionServer::Saved("missing".into())).is_err());
        for (host, key) in [
            ("rd.example.com?relay=true", ""),
            ("rd.example.com", "a&password=x"),
            ("rd.example.com&relay=true", ""),
            ("public", "x"),
            ("rd.example.com:0", ""),
        ] {
            assert!(connect(ConnectionServer::Shared {
                host: host.into(),
                key: key.into()
            })
            .is_err());
        }
        assert!(serde_json::from_str::<ConnectionServer>(
            r#"{"host":"rd.example.com","key":"","rustdeskPath":"other"}"#
        )
        .is_err());
    }
    #[test]
    fn rejects_injected_targets() {
        for id in ["--config", "123@evil", "123?key=x", "1/r", "1&calc", ""] {
            assert!(normalize_peer_id(id).is_err());
        }
        for host in [
            "https://example.com",
            "example.com/path",
            "host?key=x",
            "user@host",
            "host:65536",
            "host:0",
        ] {
            assert!(validate_host(host).is_err());
        }
        assert!(validate_host("[::1]:21116").is_ok());
    }
    #[test]
    fn file_transfer_keeps_server_key_and_relay_and_rejects_unknown_modes() {
        let server = ConnectionServer::Shared {
            host: "rd.example.com:21116".into(),
            key: "ab+/cd=".into(),
        };
        let args = connection_args(
            &AppData::default(),
            &server,
            "123 456 789",
            true,
            ConnectionMode::FileTransfer,
        )
        .unwrap();
        assert_eq!(args.len(), 1);
        let uri = url::Url::parse(&args[0]).unwrap();
        assert_eq!(uri.host_str(), Some("file-transfer"));
        assert_eq!(uri.path(), "/123456789@rd.example.com:21116");
        let query: std::collections::HashMap<_, _> = uri.query_pairs().collect();
        assert_eq!(query.get("key").unwrap(), "ab+/cd=");
        assert_eq!(query.get("relay").unwrap(), "true");
        assert_eq!(
            connection_args(
                &AppData::default(),
                &ConnectionServer::Saved("public".into()),
                "office-1",
                false,
                ConnectionMode::FileTransfer
            )
            .unwrap(),
            vec!["rustdesk://file-transfer/office-1@public"]
        );
        assert!(serde_json::from_str::<ConnectionMode>(r#""terminal""#).is_err());
    }
    #[test]
    fn rejects_orphaned_data_and_unknown_versions() {
        let mut data = AppData {
            selected_server_id: "missing".into(),
            ..AppData::default()
        };
        assert!(data.validate().is_err());
        data.selected_server_id = "public".into();
        data.version = 9;
        assert!(data.validate().is_err());
    }
}
