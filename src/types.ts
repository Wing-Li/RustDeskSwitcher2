export type ConnectionMode = "remote" | "file-transfer";

export interface ServerProfile {
  id: string;
  name: string;
  host: string;
  key: string;
  color: string;
}
export type ServerAddress = Pick<ServerProfile, "host" | "key">;
export interface RecentConnection {
  id: string;
  serverId: string;
  peerId: string;
  name: string;
  note: string;
  launchedAt: string | null;
  forceRelay: boolean;
}
export interface AppData {
  version: 2;
  servers: ServerProfile[];
  recent: RecentConnection[];
  selectedServerId: string;
  rustdeskPath: string;
}
export interface ClientInfo {
  path: string | null;
  platform: string;
}
export const SERVER_COLORS = ["blue", "violet", "emerald", "amber", "rose"] as const;
export const MAX_RECENT_CONNECTIONS = 10000;
export const createDefaultData = (): AppData => ({
  version: 2,
  servers: [{ id: "public", name: "公共服务器", host: "public", key: "", color: "blue" }],
  recent: [],
  selectedServerId: "public",
  rustdeskPath: "",
});
