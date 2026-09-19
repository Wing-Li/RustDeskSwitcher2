import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, it, vi } from "vitest";
import App from "../../src/App";
import { createDefaultData } from "../../src/types";
import { discoverClient, launchConnection, loadData, saveData } from "../../src/lib/bridge";

vi.mock("../../src/lib/bridge", () => ({
  desktop: true,
  discoverClient: vi.fn(),
  launchConnection: vi.fn(),
  loadData: vi.fn(),
  saveData: vi.fn(),
  exportConfig: vi.fn(),
  pickImport: vi.fn(),
  pickClient: vi.fn(),
}));

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(loadData).mockResolvedValue(createDefaultData());
  vi.mocked(saveData).mockResolvedValue();
  vi.mocked(launchConnection).mockResolvedValue();
  vi.mocked(discoverClient).mockResolvedValue({ path: null, platform: "windows" });
  // jsdom 未实现原生对话框，仅补充测试需要的打开、关闭行为。
  Object.defineProperties(HTMLDialogElement.prototype, {
    showModal: {
      configurable: true,
      value(this: HTMLDialogElement) {
        this.setAttribute("open", "");
      },
    },
    close: {
      configurable: true,
      value(this: HTMLDialogElement) {
        this.removeAttribute("open");
      },
    },
  });
});

it.each([
  { button: "连接设备", mode: "remote" },
  { button: "传输文件", mode: "file-transfer" },
])("$button：缺少客户端时引导设置，保存路径后才启动并记录历史", async ({ button, mode }) => {
  const user = userEvent.setup();
  render(<App />);
  await screen.findByText("连接前，请先配置 RustDesk 程序");
  await user.click(screen.getByRole("button", { name: "去设置" }));
  expect(screen.getByRole("dialog")).toBeVisible();
  await user.click(screen.getByRole("button", { name: "取消", exact: true }));
  await user.type(screen.getByLabelText("远程设备 ID", { exact: true }), "123456789");
  await user.click(screen.getByRole("button", { name: button, exact: true }));
  await screen.findByRole("dialog");
  expect(launchConnection).not.toHaveBeenCalled();
  expect(saveData).not.toHaveBeenCalled();

  const path = "D:\\RustDesk\\rustdesk.exe";
  vi.mocked(discoverClient).mockImplementation(async (preferred) => ({
    path: preferred === path ? path : null,
    platform: "windows",
  }));
  await user.type(screen.getByLabelText("RustDesk 程序路径"), path);
  await user.click(screen.getByRole("button", { name: "保存设置" }));
  await screen.findByText("RustDesk 就绪");
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: "RustDesk 就绪" })).toHaveAttribute("title", path);
  await user.click(screen.getByRole("button", { name: button, exact: true }));
  await waitFor(() =>
    expect(launchConnection).toHaveBeenCalledWith("public", "123456789", false, mode),
  );
  await waitFor(() =>
    expect(saveData).toHaveBeenLastCalledWith(
      expect.objectContaining({
        rustdeskPath: path,
        recent: [expect.objectContaining({ peerId: "123456789" })],
      }),
    ),
  );
});

it("已检测到的程序被移走后，连接前重新检查并打开设置", async () => {
  const user = userEvent.setup();
  vi.mocked(discoverClient).mockResolvedValue({
    path: "D:\\RustDesk\\rustdesk.exe",
    platform: "windows",
  });
  render(<App />);
  await screen.findByText("RustDesk 就绪");
  vi.mocked(discoverClient).mockResolvedValue({ path: null, platform: "windows" });
  await user.type(screen.getByLabelText("远程设备 ID", { exact: true }), "123456789");
  await user.click(screen.getByRole("button", { name: "连接设备", exact: true }));
  await screen.findByRole("dialog");
  expect(launchConnection).not.toHaveBeenCalled();
  expect(saveData).not.toHaveBeenCalled();
});

it("再次连接保留备注和标识，只更新当前服务器的时间与连接方式", async () => {
  const user = userEvent.setup();
  const data = createDefaultData();
  data.servers.push({ ...data.servers[0], id: "other", name: "其他服务器" });
  const recent = {
    id: "r1",
    serverId: "public",
    peerId: "123456789",
    name: "办公室",
    note: "靠窗",
    forceRelay: false,
    launchedAt: "2026-01-01T00:00:00.000Z",
  };
  const other = { ...recent, id: "r2", serverId: "other", name: "家里", note: "书房" };
  data.recent = [recent, other];
  vi.mocked(loadData).mockResolvedValue(data);
  vi.mocked(discoverClient).mockResolvedValue({
    path: "D:\\RustDesk\\rustdesk.exe",
    platform: "windows",
  });
  render(<App />);
  await screen.findByRole("heading", { name: "办公室" });
  await user.type(screen.getByLabelText("远程设备 ID", { exact: true }), "123456789");
  await user.click(screen.getByLabelText("使用中继连接", { exact: true }));
  await user.click(screen.getByRole("button", { name: "连接设备", exact: true }));
  await waitFor(() => expect(saveData).toHaveBeenCalled());
  const saved = vi.mocked(saveData).mock.lastCall![0];
  expect(saved.recent).toHaveLength(2);
  expect(saved.recent[0]).toMatchObject({
    ...recent,
    forceRelay: true,
    launchedAt: expect.any(String),
  });
  expect(saved.recent[0].launchedAt).not.toBe(recent.launchedAt);
  expect(saved.recent[1]).toEqual(other);
});

it("最近记录的文件传输使用该设备的中继设置，启动失败不更新历史", async () => {
  const user = userEvent.setup();
  const data = createDefaultData();
  data.servers.push({
    ...data.servers[0],
    id: "company",
    name: "公司",
    host: "rd.example.com",
    key: "ab+/cd=",
  });
  data.selectedServerId = "company";
  const recent = {
    id: "r1",
    serverId: "company",
    peerId: "123456789",
    name: "办公室",
    note: "靠窗",
    forceRelay: true,
    launchedAt: "2026-01-01T00:00:00.000Z",
  };
  data.recent = [recent];
  vi.mocked(loadData).mockResolvedValue(data);
  vi.mocked(discoverClient).mockResolvedValue({
    path: "D:\\RustDesk\\rustdesk.exe",
    platform: "windows",
  });
  vi.mocked(launchConnection).mockRejectedValueOnce(new Error("无法启动 RustDesk"));
  render(<App />);
  const heading = await screen.findByRole("heading", { name: "办公室" });
  const fileButton = within(heading.closest("article")!).getByRole("button", { name: "传输文件" });
  expect(screen.getByLabelText("使用中继连接")).not.toBeChecked();
  await user.click(fileButton);
  await screen.findByRole("alert");
  expect(launchConnection).toHaveBeenLastCalledWith(
    "company",
    recent.peerId,
    true,
    "file-transfer",
  );
  expect(saveData).not.toHaveBeenCalled();
  await user.click(fileButton);
  await waitFor(() => expect(saveData).toHaveBeenCalled());
  const saved = vi.mocked(saveData).mock.lastCall![0];
  expect(saved.recent).toEqual([{ ...recent, launchedAt: expect.any(String) }]);
});
