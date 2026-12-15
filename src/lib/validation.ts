import {
  createDefaultData,
  MAX_RECENT_CONNECTIONS,
  SERVER_COLORS,
  type AppData,
  type ServerAddress,
  type ServerProfile,
} from "../types";

export function normalizePeerId(value: string): string {
  const peerId = value.replace(/\s/g, "");
  if (!/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}$/.test(peerId))
    throw new Error("请输入有效的设备 ID，可包含字母、数字、短横线和下划线。");
  return peerId;
}
export function normalizeHost(value: string): string {
  const host = value.trim();
  if (host.toLowerCase() === "public") return "public";
  if (!host || /[\s/?#@\\]/.test(host) || host.includes("://"))
    throw new Error("服务器地址只需填写域名或 IP，可附带端口，不包含 http:// 或路径。");
  try {
    const url = new URL(`http://${host}`);
    if (!url.hostname || url.port === "0" || url.username || url.password) throw new Error();
    return host;
  } catch {
    throw new Error("服务器地址或端口无效，例如 rd.example.com:21116。");
  }
}
export function validateAddress(server: ServerAddress): ServerAddress {
  const host = normalizeHost(server.host),
    key = server.key.trim();
  if (key.length > 256 || (key && !/^[a-zA-Z0-9+/=_-]+$/.test(key)))
    throw new Error("服务器公钥格式无效，请粘贴服务器的完整公钥。");
  return { host, key: host === "public" ? "" : key };
}
export function validateServer(server: ServerProfile): ServerProfile {
  const name = server.name.trim();
  if (!name || name.length > 60) throw new Error("服务器名称需为 1～60 个字符。");
  return { ...server, name, ...validateAddress(server) };
}
function record(value: unknown): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value))
    throw new Error("配置文件格式不正确。");
  return value as Record<string, unknown>;
}
function string(value: unknown, limit = 256): string {
  if (typeof value !== "string" || value.length > limit) throw new Error("配置文件包含无效字段。");
  return value;
}
function list(value: unknown, limit: number): unknown[] {
  if (!Array.isArray(value) || value.length > limit)
    throw new Error("配置列表格式不正确或数量超过限制。");
  return value;
}
function boolean(value: unknown): boolean {
  if (typeof value !== "boolean") throw new Error("配置文件包含无效的开关设置。");
  return value;
}
function uniqueIds(items: { id: string }[]): void {
  if (
    items.some((item) => !item.id || item.id.length > 80) ||
    new Set(items.map((i) => i.id)).size !== items.length
  )
    throw new Error("配置文件包含空白或重复的标识。");
}
// 导入时逐项重建全部配置，同时兼容旧版收藏资料。
export function parseImport(text: string): AppData {
  if (new TextEncoder().encode(text).length > 4 * 1024 * 1024)
    throw new Error("配置文件不能超过 4 MB。");
  let raw: Record<string, unknown>;
  try {
    raw = record(JSON.parse(text));
  } catch {
    throw new Error("无法读取配置，请选择有效的 JSON 配置文件。");
  }
  if (raw.version !== 1 && raw.version !== 2)
    throw new Error("不支持此配置版本，请使用连接管理器导出的完整配置。");
  const servers = list(raw.servers, 100).map((value) => {
    const s = record(value),
      color = string(s.color, 20);
    if (!(SERVER_COLORS as readonly string[]).includes(color)) throw new Error("服务器颜色无效。");
    return validateServer({
      id: string(s.id, 80),
      name: string(s.name, 60),
      host: string(s.host),
      key: string(s.key),
      color,
    });
  });
  if (!servers.length) throw new Error("配置中至少需要一台服务器。");
  uniqueIds(servers);
  const serverIds = new Set(servers.map((s) => s.id));
  const checkServerId = (value: unknown) => {
    const id = string(value, 80);
    if (!serverIds.has(id)) throw new Error("设备或历史记录引用了不存在的服务器。");
    return id;
  };
  const devices = list(raw.version === 1 ? raw.devices : [], 5000).map((value) => {
    const d = record(value),
      name = string(d.name, 100).trim();
    if (!name) throw new Error("设备名称不能为空。");
    return {
      id: string(d.id, 80),
      serverId: checkServerId(d.serverId),
      name,
      peerId: normalizePeerId(string(d.peerId, 100)),
      note: string(d.note, 500),
      forceRelay: boolean(d.forceRelay),
    };
  });
  uniqueIds(devices);
  const keys = devices.map((d) => `${d.serverId}\0${d.peerId}`);
  if (new Set(keys).size !== keys.length) throw new Error("同一服务器下存在重复设备。");
  const recent = list(raw.recent ?? [], raw.version === 1 ? 100 : MAX_RECENT_CONNECTIONS).map(
    (value) => {
      const r = record(value),
        launchedAt = r.launchedAt === null && raw.version === 2 ? null : string(r.launchedAt, 40);
      if (launchedAt !== null && !Number.isFinite(Date.parse(launchedAt)))
        throw new Error("最近连接的日期无效。");
      return {
        id: string(r.id, 80),
        serverId: checkServerId(r.serverId),
        peerId: normalizePeerId(string(r.peerId, 100)),
        name: string(r.name ?? "", 100).trim(),
        note: string(r.note ?? "", 500).trim(),
        launchedAt,
        forceRelay: boolean(r.forceRelay),
      };
    },
  );
  uniqueIds(recent);
  const recentKeys = recent.map((item) => `${item.serverId}\0${item.peerId}`);
  if (new Set(recentKeys).size !== recentKeys.length)
    throw new Error("同一服务器下存在重复连接记录。");
  const usedIds = new Set(recent.map((item) => item.id));
  // 同服务器、同设备合并名称与备注，未连接过的旧设备保留空日期。
  for (const device of devices) {
    const existing = recent.find(
      (item) => item.serverId === device.serverId && item.peerId === device.peerId,
    );
    if (existing) {
      existing.name ||= device.name;
      existing.note ||= device.note;
    } else {
      let index = 0;
      while (usedIds.has(`legacy-${index}`)) index++;
      const id = `legacy-${index}`;
      usedIds.add(id);
      recent.push({ ...device, id, launchedAt: null });
    }
  }
  const rustdeskPath = string(raw.rustdeskPath ?? "", 4096);
  if (rustdeskPath.includes("\0")) throw new Error("程序路径无效。");
  return {
    ...createDefaultData(),
    servers,
    recent,
    selectedServerId: checkServerId(raw.selectedServerId),
    rustdeskPath,
  };
}
export function exportData(data: AppData): string {
  return JSON.stringify(data, null, 2);
}
export function parseServerConfig(raw: string): Pick<ServerProfile, "host" | "key"> {
  const text = raw.trim();
  try {
    let value: { host?: string; key?: string };
    if (text.startsWith("{")) value = JSON.parse(text);
    else if (/^host=/i.test(text)) {
      value = Object.fromEntries(
        text.split(",").map((part) => {
          const index = part.indexOf("=");
          return [part.slice(0, index).trim().toLowerCase(), part.slice(index + 1).trim()];
        }),
      );
    } else {
      const base64 = [...text].reverse().join("").replace(/-/g, "+").replace(/_/g, "/");
      const bytes = Uint8Array.from(
        atob(base64.padEnd(Math.ceil(base64.length / 4) * 4, "=")),
        (c) => c.charCodeAt(0),
      );
      value = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
    }
    const server = validateServer({
      id: "preview",
      name: "导入",
      host: string(value.host),
      key: value.key ? string(value.key) : "",
      color: "blue",
    });
    return { host: server.host, key: server.key };
  } catch {
    throw new Error("无法解析此配置串。支持标准服务器配置串；签名配置请手动填写地址与公钥。");
  }
}
