import type { RecentConnection, ServerAddress } from "../types";
import { normalizePeerId, validateAddress } from "./validation";

export interface SharedConnection {
  peerId: string;
  forceRelay: boolean;
  server: ServerAddress;
}

function sharedAddress(value: ServerAddress): ServerAddress {
  const server = validateAddress(value);
  if (/[&=%]/.test(server.host) || new TextEncoder().encode(server.host).length > 256)
    throw new Error("服务器地址无效，无法分享连接。");
  return server;
}

// RustDesk 的远程 ID 框按原文读取公钥。只有启动程序时才做 URI 编码。
export function formatSharedConnection(item: RecentConnection, profile: ServerAddress): string {
  const { host, key } = sharedAddress(profile);
  const peerId = normalizePeerId(item.peerId);
  return peerId + (item.forceRelay ? "/r" : "") + "@" + host + (key ? "?key=" + key : "");
}

export function parseSharedConnection(value: string): SharedConnection | null {
  // 仅识别单个连接，拒绝附加参数、密码、路径以及多条拼接的内容。
  const match = /^([^\s/@]{1,64})(\/r)?@([^\s@?]{1,256})(?:\?key=([^\s]{1,256}))?$/.exec(
    value.trim(),
  );
  if (!match) return null;
  const [, id, relay, host, key = ""] = match;
  try {
    const server = sharedAddress({ host, key });
    if (server.key !== key) return null;
    return { peerId: normalizePeerId(id), forceRelay: !!relay, server };
  } catch {
    return null;
  }
}

export async function copyConnection(item: RecentConnection, server: ServerAddress): Promise<void> {
  const text = formatSharedConnection(item, server);
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return;
    }
    // 部分桌面 WebView 未提供异步剪贴板接口，只在本次复制事件中写入纯文本。
    let copied = false;
    const onCopy = (event: ClipboardEvent) => {
      if (!event.clipboardData) return;
      event.preventDefault();
      event.clipboardData.setData("text/plain", text);
      copied = true;
    };
    document.addEventListener("copy", onCopy);
    try {
      if (document.execCommand("copy") && copied) return;
    } finally {
      document.removeEventListener("copy", onCopy);
    }
  } catch {
    // 错误消息不回显连接内容。
  }
  throw new Error("复制失败，请检查剪贴板权限后重试。");
}
