import { describe, expect, it } from "vitest";
import { formatSharedConnection, parseSharedConnection } from "../../src/lib/sharedConnection";

const recent = {
  id: "local-record",
  serverId: "local-server",
  peerId: "office-1",
  name: "办公室",
  note: "本地说明",
  forceRelay: false,
  launchedAt: null,
};

describe("共享连接", () => {
  it.each([
    ["public", "", false, "office-1@public"],
    ["public", "", true, "office-1/r@public"],
    ["[::1]:21116", "", true, "office-1/r@[::1]:21116"],
    ["rd.example.com", "ab+/cd==", false, "office-1@rd.example.com?key=ab+/cd=="],
    ["rd.example.com:21116", "ab+/cd=", true, "office-1/r@rd.example.com:21116?key=ab+/cd="],
  ] as const)(
    "可在 RustDesk 输入并原样读回 %s，公钥和中继设置不丢失",
    (host, key, forceRelay, expected) => {
      const server = { host, key };
      const text = formatSharedConnection({ ...recent, forceRelay }, server);
      expect(text).toBe(expected);
      expect(parseSharedConnection(" " + text + "\n")).toEqual({
        peerId: recent.peerId,
        forceRelay,
        server,
      });
    },
  );

  it("超出旧输入长度的连接串也能完整保留", () => {
    const server = { host: "rd.example.com:21116", key: "a".repeat(255) + "=" };
    const text = formatSharedConnection(recent, server);
    expect(parseSharedConnection(text)?.server).toEqual(server);
  });

  it.each([
    "123",
    "123/r",
    "--config@host",
    "123@rd.example.com:0",
    "123@https://host",
    "123@host/path",
    "123@@host",
    "123@host?key=",
    "123@public?key=x",
    "123@host?password=x",
    "123@host?key=a&relay=true",
    "123@host?key=a?key=b",
    "123@host?key=a%2Bb",
    "123@host\n456@other",
    "123@host?key=" + "a".repeat(257),
    "123@" + "a".repeat(257),
  ])("不把普通 ID 或不完整、带附加参数的输入识别为共享连接（用例 %#）", (text) => {
    expect(parseSharedConnection(text)).toBeNull();
  });
});
