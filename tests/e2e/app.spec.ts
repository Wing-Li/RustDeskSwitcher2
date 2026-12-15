import { expect, test, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { createDefaultData } from "../../src/types";
import { parseImport } from "../../src/lib/validation";
import legacy from "../fixtures/legacy-connections.json" with { type: "json" };

const previewKey = "rustdesk-switcher-preview-v1";
async function seed(page: Page) {
  const data = parseImport(JSON.stringify(legacy));
  data.selectedServerId = "one";
  await page.evaluate(({ key, data }) => localStorage.setItem(key, JSON.stringify(data)), {
    key: previewKey,
    data,
  });
  await page.reload();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("公司");
  return data;
}
async function addServer(page: Page, name: string, host: string) {
  await page.getByRole("button", { name: "添加服务器", exact: true }).click();
  await page.getByLabel("服务器名称", { exact: true }).fill(name);
  await page.getByLabel("服务器地址", { exact: false }).fill(host);
  await page.getByRole("button", { name: "保存服务器", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(name);
}
test.beforeEach(async ({ page }) => {
  await page.goto("/");
});

test("添加服务器后只展示名称，地址仅在编辑表单显示", async ({ page }) => {
  const host = "198.51.100.8:21116";
  await addServer(page, "公司内网", host);
  await expect(page.locator("body")).not.toContainText(host);
  await expect(
    page.getByRole("navigation").getByRole("button", { name: "公司内网", exact: true }),
  ).toBeVisible();
  await page.reload();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("公司内网");
  await page.getByRole("button", { name: "编辑服务器", exact: true }).click();
  await expect(page.getByLabel("服务器地址", { exact: false })).toHaveValue(host);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.getByLabel("删除当前服务器").click();
  await page.getByRole("button", { name: "删除服务器", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("公共服务器");
});

test("最近连接支持修改备注、搜索和单独删除，同 ID 跨服务器独立保存", async ({ page }) => {
  await seed(page);
  await expect(page.getByText("收藏", { exact: false })).toHaveCount(0);
  await page.getByLabel("编辑办公室电脑的备注").click();
  await page.getByLabel("备注名称", { exact: true }).fill("设计工作站");
  await page.getByLabel("备注说明", { exact: false }).fill("用于设计与渲染");
  await page.getByRole("button", { name: "保存备注" }).click();
  await page.reload();
  await expect(page.getByRole("heading", { name: "设计工作站" })).toBeVisible();
  await expect(page.getByText("用于设计与渲染", { exact: true })).toBeVisible();
  await page.getByLabel("搜索最近连接").fill("渲染");
  await expect(page.getByRole("heading", { name: "设计工作站" })).toBeVisible();
  await page.getByLabel("搜索最近连接").fill("不存在");
  await expect(page.getByText("没有找到匹配的连接")).toBeVisible();
  await page.getByLabel("清空搜索").click();
  await page.getByLabel("删除设计工作站的记录").click();
  await page.getByRole("button", { name: "取消", exact: true }).click();
  await expect(page.getByRole("heading", { name: "设计工作站" })).toBeVisible();
  await page.getByLabel("删除设计工作站的记录").click();
  await page.getByRole("button", { name: "删除记录", exact: true }).click();
  await page.reload();
  await expect(page.getByText("暂无连接记录")).toBeVisible();
  await page.getByRole("navigation").getByRole("button", { name: "家里", exact: true }).click();
  await expect(page.getByRole("heading", { name: "家里电脑" })).toBeVisible();
});

test("复制单条连接后可直接粘贴到快速连接，预览不写入临时服务器", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  const data = await seed(page);
  await expect(page).toHaveTitle("RustDeskSwitcher2");
  await expect(page.locator(".brand strong")).toHaveText("RustDeskSwitcher2");
  await page.getByLabel("使用中继连接").check();
  await page.getByRole("button", { name: "复制办公室电脑的连接" }).click();
  await expect(page.getByRole("status")).toContainText("连接已复制");
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
    "123456789@198.51.100.5?key=ab+/cd=",
  );
  expect(await page.evaluate((key) => JSON.parse(localStorage.getItem(key)!), previewKey)).toEqual(
    data,
  );

  await page.evaluate((key) => localStorage.removeItem(key), previewKey);
  await page.reload();
  const input = page.getByLabel("远程设备 ID", { exact: true });
  await input.press("ControlOrMeta+v");
  await expect(input).toHaveValue("123456789");
  await expect(page.getByText(/临时服务器/)).toBeVisible();
  await expect(page.getByLabel("使用中继连接")).toBeDisabled();
  await input.press("Enter");
  await expect(page.getByRole("alert")).toContainText("浏览器预览无法启动");
  expect(await page.evaluate((key) => localStorage.getItem(key), previewKey)).toBeNull();
});

test("缺少异步剪贴板接口时仍能通过复制事件写入纯文本", async ({ page }) => {
  await seed(page);
  await page.evaluate(() => Object.defineProperty(navigator, "clipboard", { value: undefined }));
  await page.getByLabel("复制办公室电脑的连接").click();
  await expect(page.getByRole("status")).toContainText("连接已复制");
  const input = page.getByLabel("远程设备 ID", { exact: true });
  await input.press("ControlOrMeta+v");
  await expect(input).toHaveValue("123456789");
  await expect(page.getByText("共享连接 · 公司")).toBeVisible();
});

test("浏览器预览明确拒绝启动，不伪造连接历史", async ({ page }) => {
  await page.getByLabel("远程设备 ID", { exact: true }).fill("123456789");
  await page.getByRole("button", { name: "连接设备", exact: true }).click();
  await expect(page.getByRole("alert")).toContainText("浏览器预览无法启动");
  await expect(page.getByText("暂无连接记录")).toBeVisible();
  await page.getByRole("button", { name: "传输文件", exact: true }).click();
  await expect(page.getByRole("alert")).toContainText("浏览器预览无法启动");
  await expect(page.getByText("暂无连接记录")).toBeVisible();
});

test("左下角导出和导入完整配置，覆盖前确认并拒绝损坏内容", async ({ page }) => {
  const data = await seed(page);
  const sidebar = page.locator("aside");
  const exportButton = sidebar.getByRole("button", { name: "导出全部配置" });
  await expect(sidebar.getByRole("button", { name: "导入全部配置" })).toBeVisible();
  expect((await exportButton.boundingBox())!.y).toBeLessThan(
    (await sidebar.getByRole("button", { name: "应用设置" }).boundingBox())!.y,
  );
  const pending = page.waitForEvent("download");
  await exportButton.click();
  const download = await pending;
  const exported = JSON.parse(await readFile((await download.path())!, "utf8"));
  expect(exported).toEqual(data);
  await page.evaluate(({ key, data }) => localStorage.setItem(key, JSON.stringify(data)), {
    key: previewKey,
    data: createDefaultData(),
  });
  await page.reload();
  const file = page.locator('input[type="file"]');
  await file.setInputFiles({
    name: "bad.json",
    mimeType: "application/json",
    buffer: Buffer.from('{"version":9}'),
  });
  await expect(page.getByRole("alert")).toContainText("不支持此配置版本");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("公共服务器");
  await page.getByLabel("关闭提示").click();
  await file.setInputFiles({
    name: "config.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(exported)),
  });
  await expect(page.getByRole("dialog")).toContainText("2 台服务器、2 条连接记录及备注");
  await page.getByRole("button", { name: "取消", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("公共服务器");
  await file.setInputFiles({
    name: "config.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(exported)),
  });
  await page.getByRole("button", { name: "确认导入", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("公司");
  const stored = await page.evaluate((key) => JSON.parse(localStorage.getItem(key)!), previewKey);
  expect(stored).toEqual(data);
});

test("桌面与窄屏均可编辑记录和访问导入导出", async ({ page }) => {
  await seed(page);
  await expect(page.getByRole("button", { name: "传输文件", exact: true })).toHaveCount(2);
  await expect(page.locator("body")).not.toContainText("你的远程连接，从这里开始");
  await expect(page.locator("body")).not.toContainText("全部服务器、连接记录与应用设置");
  await expect(page.locator("body")).not.toContainText("连接后自动保存，可编辑备注");
  await page.screenshot({ path: "test-results/desktop-populated.png", fullPage: true });
  await page.getByLabel("编辑办公室电脑的备注").click();
  await page.screenshot({ path: "test-results/recent-editor.png" });
  await page.keyboard.press("Escape");
  await page.setViewportSize({ width: 800, height: 620 });
  await page.screenshot({ path: "test-results/desktop-compact.png", fullPage: true });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(800);
  await page.setViewportSize({ width: 375, height: 812 });
  await page.screenshot({ path: "test-results/mobile.png", fullPage: true });
  await expect(page.getByRole("button", { name: "导入全部配置" })).toBeVisible();
  await expect(page.getByRole("button", { name: "导出全部配置" })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
});
