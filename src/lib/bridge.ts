import { invoke, isTauri } from "@tauri-apps/api/core";
import { open, save } from "@tauri-apps/plugin-dialog";
import {
  createDefaultData,
  type AppData,
  type ClientInfo,
  type ConnectionMode,
  type ServerAddress,
} from "../types";
import { exportData, parseImport } from "./validation";

export const desktop = isTauri();
const previewKey = "rustdesk-switcher-preview-v1";
export async function loadData(): Promise<AppData> {
  if (desktop) return invoke("load_data");
  const stored = localStorage.getItem(previewKey);
  return stored ? parseImport(stored) : createDefaultData();
}
export async function saveData(data: AppData): Promise<void> {
  if (desktop) return invoke("save_data", { data });
  localStorage.setItem(previewKey, JSON.stringify(data));
}
export async function discoverClient(path = ""): Promise<ClientInfo> {
  if (!desktop) return { path: null, platform: "browser" };
  return invoke("discover_client", { preferred: path });
}
export async function launchConnection(
  server: string | ServerAddress,
  peerId: string,
  forceRelay: boolean,
  mode: ConnectionMode = "remote",
): Promise<void> {
  if (!desktop) throw new Error("浏览器预览无法启动 RustDesk，请在桌面应用中发起连接。");
  return invoke("launch_connection", { server, peerId, forceRelay, mode });
}
export async function pickClient(): Promise<string | null> {
  if (!desktop) throw new Error("请在桌面应用中选择 RustDesk 程序。");
  const result = await open({ title: "选择 RustDesk 程序", multiple: false, directory: false });
  return typeof result === "string" ? result : null;
}
export async function exportConfig(data: AppData): Promise<boolean> {
  const content = exportData(data);
  if (desktop) {
    const path = await save({
      title: "导出全部配置",
      defaultPath: "rustdesk-switcher2-config.json",
      filters: [{ name: "JSON 配置", extensions: ["json"] }],
    });
    if (!path) return false;
    await invoke("export_config", { path, content });
  } else {
    const url = URL.createObjectURL(
      new Blob([content], { type: "application/json;charset=utf-8" }),
    );
    const link = document.createElement("a");
    link.href = url;
    link.download = "rustdesk-switcher2-config.json";
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  return true;
}
export async function pickImport(): Promise<string | null> {
  if (!desktop) return null;
  const path = await open({
    title: "导入全部配置",
    multiple: false,
    filters: [{ name: "JSON 配置", extensions: ["json"] }],
  });
  return typeof path === "string" ? invoke("read_import", { path }) : null;
}
