import { chromium, expect } from "@playwright/test";
import { spawn, spawnSync } from "node:child_process";
import { mkdir, readFile, writeFile, access, rm } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const temporary = path.join(root, ".tools", "native-smoke", String(Date.now()));
await mkdir(temporary, { recursive: true });
const suffix = process.platform === "win32" ? ".exe" : "";
const fake = path.join(temporary, `fake-rustdesk${suffix}`);
const compile = spawnSync(
  process.execPath,
  ["scripts/native.mjs", "rustc", "tests/fixtures/fake-rustdesk.rs", "-o", fake],
  { cwd: root, stdio: "inherit", windowsHide: true },
);
if (compile.status !== 0) process.exit(compile.status ?? 1);
const state = {
  version: 1,
  servers: [
    {
      id: "test",
      name: "原生验证服务器",
      host: "rd.example.com:21116",
      key: "ab+/cd=",
      color: "blue",
    },
    { id: "other", name: "另一台服务器", host: "203.0.113.22", key: "", color: "emerald" },
  ],
  devices: [
    {
      id: "old-device",
      serverId: "test",
      peerId: "123456789",
      name: "原设备名称",
      note: "原设备说明",
      forceRelay: false,
    },
  ],
  recent: [],
  selectedServerId: "test",
  rustdeskPath: path.join(temporary, `missing-rustdesk${suffix}`),
};
await writeFile(path.join(temporary, "connections.json"), JSON.stringify(state), "utf8");
const app = spawn(
  path.join(root, "src-tauri", "target", "debug", `rustdesk-switcher2${suffix}`),
  [],
  {
    cwd: root,
    windowsHide: true,
    stdio: "ignore",
    env: {
      ...process.env,
      RDSW_TEST_DATA_DIR: temporary,
      WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: "--remote-debugging-port=9223",
    },
  },
);
let browser;
const pause = () => new Promise((resolve) => setTimeout(resolve, 250));
try {
  for (let attempt = 0; attempt < 120; attempt++) {
    try {
      browser = await chromium.connectOverCDP("http://127.0.0.1:9223");
      break;
    } catch {
      await pause();
    }
  }
  assert.ok(browser, "桌面 WebView 调试端口未就绪");
  let page;
  for (let attempt = 0; attempt < 80; attempt++) {
    page = browser
      .contexts()
      .flatMap((context) => context.pages())
      .find((candidate) => /tauri|localhost/.test(candidate.url()));
    if (page) break;
    await pause();
  }
  assert.ok(page, "找不到应用窗口");
  await page.getByRole("heading", { name: "原生验证服务器", exact: true }).waitFor();
  // 真实 IPC 自动识别本机程序；连接本身使用替身程序，避免触及远程机器。
  const detected = await page.evaluate(() =>
    window.__TAURI_INTERNALS__.invoke("discover_client", { preferred: "" }),
  );
  console.log(`本机 RustDesk 识别结果：${detected.path ?? "未安装"}`);
  if (detected.path && process.platform === "win32") {
    assert.equal(path.basename(detected.path).toLowerCase(), "rustdesk.exe");
  }
  await page.getByText("连接前，请先配置 RustDesk 程序", { exact: true }).waitFor();
  await mkdir(path.join(root, "test-results"), { recursive: true });
  await page.screenshot({ path: path.join(root, "test-results", "client-setup-required.png") });
  await page.getByLabel("远程设备 ID", { exact: true }).fill("123 456 789");
  await page.getByRole("button", { name: "连接设备", exact: true }).click();
  await page.getByRole("dialog", { name: "应用设置" }).waitFor();
  const beforeSetup = JSON.parse(await readFile(path.join(temporary, "connections.json"), "utf8"));
  assert.equal(beforeSetup.recent.length, 0);
  await page.getByLabel("RustDesk 程序路径", { exact: true }).fill(fake);
  await page.getByRole("button", { name: "保存设置", exact: true }).click();
  await page.getByRole("dialog").waitFor({ state: "hidden" });
  await page.getByText("RustDesk 就绪", { exact: true }).waitFor();
  await page.getByLabel("使用中继连接", { exact: true }).check();
  await page.getByLabel("远程设备 ID", { exact: true }).press("Enter");
  await page.getByRole("status").filter({ hasText: "已向 RustDesk 发起连接" }).waitFor();
  const recorded = path.join(temporary, "captured-arguments.txt");
  for (let attempt = 0; attempt < 40; attempt++) {
    try {
      await access(recorded);
      break;
    } catch {
      await pause();
    }
  }
  const args = (await readFile(recorded, "utf8")).split("\n");
  assert.equal(args.length, 1);
  const uri = new URL(args[0]);
  assert.equal(uri.protocol, "rustdesk:");
  assert.equal(uri.host, "connect");
  assert.equal(uri.pathname, "/123456789@rd.example.com:21116");
  assert.equal(uri.searchParams.get("key"), "ab+/cd=");
  assert.equal(uri.searchParams.get("relay"), "true");
  const saved = JSON.parse(await readFile(path.join(temporary, "connections.json"), "utf8"));
  assert.equal(saved.recent.length, 1);
  assert.equal(saved.recent[0].peerId, "123456789");
  assert.equal(saved.version, 2);
  assert.equal(saved.recent[0].name, "原设备名称");
  assert.equal(saved.recent[0].note, "原设备说明");
  assert.equal(saved.devices, undefined);
  await page.getByLabel("编辑原设备名称的备注").click();
  await page.getByLabel("备注名称", { exact: true }).fill("测试工作站");
  await page.getByLabel("备注说明", { exact: false }).fill("用于原生验证");
  await page.getByRole("button", { name: "保存备注" }).click();
  await page.getByRole("dialog").waitFor({ state: "hidden" });
  await page.getByRole("button", { name: "关闭提示" }).click();
  await page.getByRole("button", { name: "再次连接" }).click();
  await page.getByRole("status").filter({ hasText: "已向 RustDesk 发起连接" }).waitFor();
  let renamed = JSON.parse(await readFile(path.join(temporary, "connections.json"), "utf8"));
  assert.equal(renamed.recent.length, 1);
  assert.equal(renamed.recent[0].name, "测试工作站");
  assert.equal(renamed.recent[0].note, "用于原生验证");
  const beforeTransfer = renamed.recent[0];
  // 分别验证快速入口及设备记录入口；设备记录应使用自身的中继设置。
  await page.getByLabel("使用中继连接", { exact: true }).uncheck();
  for (const area of [page.locator(".quick-connect"), page.locator(".recent-item")]) {
    await page.getByRole("button", { name: "关闭提示" }).click();
    await rm(recorded, { force: true });
    await area.getByRole("button", { name: "传输文件", exact: true }).click();
    await page.getByRole("status").filter({ hasText: "已向 RustDesk 发起文件传输" }).waitFor();
    await expect
      .poll(async () => {
        try {
          return (await readFile(recorded, "utf8")).startsWith("rustdesk://file-transfer/");
        } catch {
          return false;
        }
      })
      .toBe(true);
    const fileArgs = (await readFile(recorded, "utf8")).split("\n");
    assert.equal(fileArgs.length, 1);
    const fileUri = new URL(fileArgs[0]);
    assert.equal(fileUri.host, "file-transfer");
    assert.equal(fileUri.pathname, "/123456789@rd.example.com:21116");
    assert.equal(fileUri.searchParams.get("key"), "ab+/cd=");
    assert.equal(fileUri.searchParams.get("relay"), null);
    await page.getByLabel("使用中继连接", { exact: true }).check();
  }
  renamed = JSON.parse(await readFile(path.join(temporary, "connections.json"), "utf8"));
  assert.equal(renamed.recent.length, 1);
  assert.deepEqual(renamed.recent[0], {
    ...beforeTransfer,
    launchedAt: renamed.recent[0].launchedAt,
    forceRelay: false,
  });
  const exportedPath = path.join(temporary, "all-config.json");
  await page.evaluate(
    ({ path, content }) => window.__TAURI_INTERNALS__.invoke("export_config", { path, content }),
    { path: exportedPath, content: JSON.stringify(renamed) },
  );
  assert.deepEqual(JSON.parse(await readFile(exportedPath, "utf8")), renamed);
  assert.equal(renamed.servers.length, 2);
  await page.getByRole("button", { name: "再次连接" }).waitFor();
  await mkdir(path.join(root, "test-results"), { recursive: true });
  await page.getByRole("button", { name: "关闭提示" }).click();
  await page.screenshot({ path: path.join(root, "test-results", "native-desktop.png") });
  await page.reload();
  await page.getByRole("heading", { name: "原生验证服务器", exact: true }).waitFor();
  await page.getByRole("heading", { name: "测试工作站", exact: true }).waitFor();
  await page.getByRole("button", { name: "再次连接" }).waitFor();
  await expect(page.locator("body")).not.toContainText("rd.example.com:21116");
  await page.getByLabel("删除测试工作站的记录").click();
  await page.getByRole("button", { name: "删除记录", exact: true }).click();
  await page.getByText("连接记录已删除", { exact: true }).waitFor();
  await page.reload();
  await page.getByText("暂无连接记录", { exact: true }).waitFor();
  console.log(
    "原生冒烟测试通过：远程连接、两个文件传输入口、公钥与中继参数、备注保留、数据迁移及完整配置导出。",
  );
} finally {
  if (browser) await browser.close();
  app.kill();
}
