import { describe, expect, it } from "vitest";
import {
  exportData,
  normalizeHost,
  normalizePeerId,
  parseImport,
  parseServerConfig,
} from "../../src/lib/validation";
import { createDefaultData } from "../../src/types";
import legacy from "../fixtures/legacy-connections.json";

describe("连接目标校验", () => {
  it("支持带空格的数字 ID、自定义 ID 和 IPv6 服务器", () => {
    expect(normalizePeerId("123 456 789")).toBe("123456789");
    expect(normalizePeerId("office-1")).toBe("office-1");
    expect(normalizeHost("[::1]:21116")).toBe("[::1]:21116");
  });
  it.each(["--config", "1@other", "1?key=evil", "1/r", "1&calc", ""])(
    "拒绝混入连接选项：%s",
    (value) => expect(() => normalizePeerId(value)).toThrow(),
  );
  it.each(["https://host", "host/path", "user@host", "host?key=x", "host:0", "host:65536"])(
    "拒绝非法服务器地址：%s",
    (value) => expect(() => normalizeHost(value)).toThrow(),
  );
});
describe("配置迁移", () => {
  it("导入导出完整保留全部服务器、连接备注、选择状态和程序路径", () => {
    const data = parseImport(JSON.stringify(legacy));
    const imported = parseImport(exportData(data));
    expect(imported).toEqual(data);
    expect(imported.rustdeskPath).toBe(legacy.rustdeskPath);
    expect(imported.servers).toHaveLength(2);
    expect(imported.selectedServerId).toBe("two");
    expect(JSON.parse(exportData(data))).not.toHaveProperty("devices");
  });
  it("旧收藏合并到同服务器记录，保留跨服务器同 ID，未连接设备不伪造时间", () => {
    const data = parseImport(JSON.stringify(legacy));
    expect(data.version).toBe(2);
    expect(data.recent).toEqual([
      { ...legacy.recent[0], name: "办公室电脑", note: "靠窗工位" },
      { ...legacy.devices[1], id: "legacy-1", launchedAt: null },
    ]);
    expect(parseImport(exportData(data))).toEqual(data);
  });
  it("拒绝孤立引用、重复标识、重复设备和未来版本", () => {
    const data = createDefaultData();
    expect(() => parseImport(JSON.stringify({ ...data, selectedServerId: "missing" }))).toThrow();
    expect(() =>
      parseImport(JSON.stringify({ ...data, servers: [...data.servers, ...data.servers] })),
    ).toThrow();
    expect(() => parseImport(JSON.stringify({ ...data, version: 9 }))).toThrow();
    const device = {
      id: "a",
      serverId: "public",
      name: "重复",
      peerId: "123",
      note: "",
      forceRelay: false,
    };
    expect(() =>
      parseImport(
        JSON.stringify({ ...data, version: 1, devices: [device, { ...device, id: "b" }] }),
      ),
    ).toThrow();
    const recent = parseImport(JSON.stringify(legacy)).recent[0];
    expect(() =>
      parseImport(
        JSON.stringify({ ...legacy, version: 2, recent: [recent, { ...recent, id: "another" }] }),
      ),
    ).toThrow();
  });
  it("拒绝坏日期、非 JSON 和超限文件", () => {
    const data = createDefaultData();
    expect(() => parseImport("broken")).toThrow();
    expect(() => parseImport(" ".repeat(4 * 1024 * 1024 + 1))).toThrow(/4 MB/);
    expect(() =>
      parseImport(
        JSON.stringify({
          ...data,
          recent: [
            { id: "r1", serverId: "public", peerId: "1", forceRelay: false, launchedAt: "invalid" },
          ],
        }),
      ),
    ).toThrow();
  });
  it("解析反转 Base64 配置，并原样保留公钥", () => {
    const value = { host: "rd.example.com:21116", key: "AB+cd/EF=" };
    const encoded = btoa(JSON.stringify(value))
      .replace(/\+/g, "-")
      .replace(/\//g, "_")
      .replace(/=+$/, "")
      .split("")
      .reverse()
      .join("");
    expect(parseServerConfig(encoded)).toEqual(value);
    expect(parseServerConfig("host=rd.example.com,key=AB+cd/EF=")).toEqual({
      ...value,
      host: "rd.example.com",
    });
    expect(() => parseServerConfig("bad-config")).toThrow();
  });
});
