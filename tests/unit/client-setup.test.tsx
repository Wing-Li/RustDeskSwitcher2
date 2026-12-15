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

it("复制仅写入连接参数，粘贴后按回车与原记录再次连接一致", async () => {
  const user = userEvent.setup();
  const data = createDefaultData();
  const server = {
    ...data.servers[0],
    id: "company",
    name: "公司",
    host: "rd.example.com:21116",
    key: "ab+/cd=",
  };
  data.servers.push(server);
  data.selectedServerId = server.id;
  data.recent = [
    {
      id: "r1",
      serverId: server.id,
      peerId: "123456789",
      name: "办公室",
      note: "靠窗",
      forceRelay: true,
      launchedAt: null,
    },
  ];
  vi.mocked(loadData).mockResolvedValue(data);
  vi.mocked(discoverClient).mockResolvedValue({ path: "/fake", platform: "macos" });
  render(<App />);
  await user.click(await screen.findByRole("button", { name: "复制办公室的连接" }));
  await screen.findByText(/连接已复制/);
  expect(await navigator.clipboard.readText()).toBe("123456789/r@rd.example.com:21116?key=ab+/cd=");
  expect(document.body).not.toHaveTextContent(server.key);
  expect(launchConnection).not.toHaveBeenCalled();
  expect(saveData).not.toHaveBeenCalled();

  await user.click(screen.getByRole("button", { name: "再次连接" }));
  await waitFor(() => expect(saveData).toHaveBeenCalledTimes(1));
  const original = vi.mocked(launchConnection).mock.lastCall!;
  expect(original).toEqual(["company", "123456789", true, "remote"]);
  await user.click(screen.getByRole("button", { name: "公共服务器" }));
  await screen.findByRole("heading", { name: "公共服务器" });
  const input = screen.getByLabelText("远程设备 ID");
  await user.click(input);
  await user.paste();
  expect(input).toHaveValue("123456789");
  expect(screen.getByText("共享连接 · 公司")).toBeVisible();
  expect(screen.getByLabelText("使用中继连接")).toBeChecked();
  expect(screen.getByLabelText("使用中继连接")).toBeDisabled();
  await user.keyboard("{Enter}");
  await waitFor(() => expect(launchConnection).toHaveBeenCalledTimes(2));
  expect(vi.mocked(launchConnection).mock.lastCall).toEqual(original);
  await waitFor(() => expect(saveData).toHaveBeenCalledTimes(3));
  const saved = vi.mocked(saveData).mock.lastCall![0];
  expect(saved.selectedServerId).toBe("public");
  expect(saved.recent).toEqual([{ ...data.recent[0], launchedAt: expect.any(String) }]);
});

it("同地址不同公钥按临时服务器启动，不借用当前配置或覆盖历史，清除后恢复手动中继", async () => {
  const user = userEvent.setup();
  const data = createDefaultData();
  data.servers[0].host = "rd.example.com";
  data.servers[0].key = "old";
  vi.mocked(loadData).mockResolvedValue(data);
  vi.mocked(discoverClient).mockResolvedValue({ path: "/fake", platform: "macos" });
  render(<App />);
  await user.click(await screen.findByLabelText("使用中继连接"));
  const input = screen.getByLabelText("远程设备 ID");
  await user.click(input);
  await user.paste("office-1@rd.example.com?key=ab+/cd=");
  expect(screen.getByLabelText("使用中继连接")).not.toBeChecked();
  await user.keyboard("{Enter}");
  await screen.findByText(/已向 RustDesk 发起连接/);
  expect(launchConnection).toHaveBeenCalledWith(
    { host: "rd.example.com", key: "ab+/cd=" },
    "office-1",
    false,
    "remote",
  );
  expect(saveData).not.toHaveBeenCalled();
  await user.click(screen.getByRole("button", { name: "清除共享连接" }));
  expect(input).toHaveValue("");
  expect(screen.getByLabelText("使用中继连接")).toBeChecked();
  expect(screen.getByLabelText("使用中继连接")).toBeEnabled();
  await user.paste("123@host?password=x");
  expect(await screen.findByRole("alert")).toHaveTextContent("共享连接格式无效");
  expect(input).toHaveValue("");
  expect(launchConnection).toHaveBeenCalledTimes(1);
});

it("剪贴板写入失败时不显示成功或回显连接内容", async () => {
  const user = userEvent.setup();
  const data = createDefaultData();
  data.recent.push({
    id: "r1",
    serverId: "public",
    peerId: "123",
    name: "",
    note: "",
    forceRelay: false,
    launchedAt: null,
  });
  vi.mocked(loadData).mockResolvedValue(data);
  const write = vi
    .spyOn(navigator.clipboard, "writeText")
    .mockRejectedValueOnce(new Error("123@public"));
  render(<App />);
  await user.click(await screen.findByRole("button", { name: "复制123的连接" }));
  expect(write).toHaveBeenCalledWith("123@public");
  expect(await screen.findByRole("alert")).toHaveTextContent("复制失败");
  expect(document.body).not.toHaveTextContent("123@public");
  expect(saveData).not.toHaveBeenCalled();
  expect(launchConnection).not.toHaveBeenCalled();
  write.mockRestore();
});
