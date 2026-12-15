import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  ArrowDownToLine,
  ArrowRight,
  ArrowUpFromLine,
  Check,
  ChevronRight,
  Clock3,
  Copy,
  FolderSync,
  Globe2,
  HardDrive,
  Info,
  LayoutGrid,
  LoaderCircle,
  Monitor,
  Pencil,
  Plus,
  Search,
  Server,
  Settings2,
  ShieldCheck,
  Trash2,
  X,
  Zap,
} from "lucide-react";
import { RecentEditor, errorText, ServerEditor, Settings } from "./components/Editors";
import { Modal } from "./components/Modal";
import { desktop, discoverClient, exportConfig, launchConnection, pickImport } from "./lib/bridge";
import {
  copyConnection,
  parseSharedConnection,
  type SharedConnection,
} from "./lib/sharedConnection";
import { useAppData } from "./lib/useAppData";
import { normalizePeerId, parseImport } from "./lib/validation";
import {
  MAX_RECENT_CONNECTIONS,
  type ClientInfo,
  type ConnectionMode,
  type RecentConnection,
  type ServerAddress,
  type ServerProfile,
} from "./types";
import "./App.css";

type Toast = { text: string; error: boolean };
const invalidShare = "共享连接格式无效，请重新复制完整的连接串。";
type Confirmation = { title: string; text: string; button: string; action: () => Promise<unknown> };
const dateLabel = (value: string) =>
  new Date(value).toLocaleString("zh-CN", {
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });

function Brand() {
  return (
    <div className="brand">
      <div className="brand-icon">
        <Monitor size={22} />
        <span />
      </div>
      <div>
        <strong>
          RustDesk<span>Switcher2</span>
        </strong>
      </div>
    </div>
  );
}

export default function App() {
  const { data, saving, loadError, reload, commit } = useAppData();
  const [client, setClient] = useState<ClientInfo | null>(null);
  const [toast, setToast] = useState<Toast | null>(null);
  const [serverEditor, setServerEditor] = useState<ServerProfile | "new" | null>(null);
  const [recentEditor, setRecentEditor] = useState<RecentConnection | null>(null);
  const [settings, setSettings] = useState(false);
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [query, setQuery] = useState("");
  const [quickValue, setQuickValue] = useState<string | SharedConnection>("");
  const [forceRelay, setForceRelay] = useState(false);
  const [connecting, setConnecting] = useState<ConnectionMode | null>(null);
  const importInput = useRef<HTMLInputElement>(null);
  const quickInput = useRef<HTMLInputElement>(null);
  const notify = (text: string, error = false) => setToast({ text, error });
  async function perform(work: () => Promise<unknown>) {
    try {
      await work();
    } catch (e) {
      notify(errorText(e), true);
    }
  }
  useEffect(() => {
    let active = true;
    setClient(null);
    void discoverClient(data?.rustdeskPath ?? "")
      .then((result) => {
        if (active) setClient(result);
      })
      .catch(() => {
        if (active) setClient({ path: null, platform: desktop ? "unknown" : "browser" });
      });
    return () => {
      active = false;
    };
  }, [data?.rustdeskPath]);
  useEffect(() => {
    if (!toast || toast.error) return;
    const timer = setTimeout(() => setToast(null), 4500);
    return () => clearTimeout(timer);
  }, [toast]);

  if (loadError)
    return (
      <main className="startup-screen">
        <ShieldCheck size={40} />
        <h1>暂时无法读取配置</h1>
        <p>原文件已保留，请检查文件权限或配置内容后重试。</p>
        <pre>{loadError}</pre>
        <button className="button-primary" onClick={() => void reload()}>
          重新读取
        </button>
      </main>
    );
  if (!data)
    return (
      <main className="startup-screen">
        <LoaderCircle className="spin" size={28} />
        <p>正在读取连接配置…</p>
      </main>
    );

  const server = data.servers.find((item) => item.id === data.selectedServerId)!;
  const shared = typeof quickValue === "string" ? parseSharedConnection(quickValue) : quickValue;
  const quickText = typeof quickValue === "string" ? quickValue : quickValue.peerId;
  // 多个本地配置指向相同服务器时，优先保留当前分组及其设备备注。
  const sharedProfile =
    shared &&
    [server, ...data.servers].find(
      (item) => item.host === shared.server.host && item.key === shared.server.key,
    );
  const recent = data.recent.filter((item) => item.serverId === server.id);
  const filteredRecent = recent.filter((item) =>
    `${item.peerId} ${item.name} ${item.note}`.toLowerCase().includes(query.toLowerCase()),
  );
  const busy = saving || connecting !== null;

  async function connect(
    rawId: string,
    relay: boolean,
    mode: ConnectionMode = "remote",
    target: string | ServerAddress = server.id,
  ) {
    if (connecting || saving) return;
    let normalized: string;
    try {
      normalized = normalizePeerId(rawId);
    } catch (e) {
      notify(errorText(e), true);
      return;
    }
    setConnecting(mode);
    try {
      if (desktop) {
        const detected = await discoverClient(data!.rustdeskPath);
        setClient(detected);
        if (!detected.path) {
          setSettings(true);
          return;
        }
      }
      await launchConnection(target, normalized, relay, mode);
      const message =
        mode === "file-transfer"
          ? `已向 RustDesk 发起文件传输：${normalized}`
          : `已向 RustDesk 发起连接：${normalized}`;
      if (typeof target !== "string") {
        notify(message);
        return;
      }
      try {
        await commit((previous) => {
          const existing = previous.recent.find(
            (item) => item.serverId === target && item.peerId === normalized,
          );
          return {
            ...previous,
            recent: [
              {
                id: existing?.id ?? crypto.randomUUID(),
                serverId: target,
                peerId: normalized,
                name: existing?.name ?? "",
                note: existing?.note ?? "",
                launchedAt: new Date().toISOString(),
                forceRelay: relay,
              },
              ...previous.recent.filter(
                (item) => !(item.serverId === target && item.peerId === normalized),
              ),
            ].slice(0, MAX_RECENT_CONNECTIONS),
          };
        });
        notify(message);
      } catch (e) {
        notify(`连接请求已发出，但历史记录保存失败：${errorText(e)}`, true);
      }
    } catch (e) {
      notify(errorText(e), true);
    } finally {
      setConnecting(null);
    }
  }
  async function saveServer(value: ServerProfile) {
    await commit((previous) => {
      if (previous.servers.some((item) => item.id !== value.id && item.name === value.name))
        throw new Error("已经有同名服务器，请使用其他名称。");
      const exists = previous.servers.some((item) => item.id === value.id);
      if (!exists && previous.servers.length >= 100) throw new Error("最多保存 100 台服务器。");
      return {
        ...previous,
        servers: exists
          ? previous.servers.map((item) => (item.id === value.id ? value : item))
          : [...previous.servers, value],
        selectedServerId: value.id,
      };
    });
    setQuery("");
    notify("服务器已保存");
  }
  async function saveRecent(value: RecentConnection) {
    await commit((previous) => ({
      ...previous,
      recent: previous.recent.map((item) =>
        item.id === value.id ? { ...item, name: value.name, note: value.note } : item,
      ),
    }));
    notify("连接备注已保存");
  }
  function prepareImport(text: string) {
    try {
      const imported = parseImport(text);
      setConfirmation({
        title: "导入全部配置",
        text: `将用文件中的 ${imported.servers.length} 台服务器、${imported.recent.length} 条连接记录及备注、当前服务器选择和应用设置替换本机全部配置，包括 RustDesk 程序路径。建议先导出现有配置备份。换电脑后若程序路径不可用，请重新选择程序。`,
        button: "确认导入",
        action: async () => {
          await commit(() => imported);
          setQuery("");
          setQuickValue("");
          notify("全部配置已导入");
        },
      });
    } catch (e) {
      notify(errorText(e), true);
    }
  }
  function removeServer() {
    if (data!.servers.length === 1) {
      notify("至少需要保留一台服务器。", true);
      return;
    }
    setConfirmation({
      title: `删除「${server.name}」？`,
      text: `同时删除这台服务器下的 ${recent.length} 条连接记录及备注。`,
      button: "删除服务器",
      action: async () => {
        await commit((previous) => {
          const servers = previous.servers.filter((item) => item.id !== server.id);
          return {
            ...previous,
            servers,
            recent: previous.recent.filter((item) => item.serverId !== server.id),
            selectedServerId: servers[0].id,
          };
        });
        setQuery("");
        notify("服务器已删除");
      },
    });
  }

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <Brand />
        <div className="sidebar-label">
          <span>我的服务器</span>
          <span className="count">{data.servers.length}</span>
        </div>
        <nav className="server-list" aria-label="服务器列表">
          {data.servers.map((item) => (
            <button
              disabled={busy}
              key={item.id}
              className={`server-item ${item.id === server.id ? "selected" : ""}`}
              aria-current={item.id === server.id ? "true" : undefined}
              onClick={() =>
                void perform(async () => {
                  await commit((previous) => ({ ...previous, selectedServerId: item.id }));
                  setQuery("");
                  setQuickValue("");
                })
              }
            >
              <span className="server-glyph" data-color={item.color}>
                {item.host === "public" ? <Globe2 size={19} /> : <Server size={19} />}
              </span>
              <span className="min-w-0 flex-1">
                <strong>{item.name}</strong>
              </span>
              {item.id === server.id && <ChevronRight size={15} className="shrink-0" />}
            </button>
          ))}
        </nav>
        <button className="add-server" disabled={busy} onClick={() => setServerEditor("new")}>
          <Plus size={17} />
          添加服务器
        </button>
        <div className="sidebar-bottom">
          <div className="config-tools" aria-label="全部配置管理">
            <button
              className="settings-link"
              disabled={busy}
              onClick={() =>
                desktop
                  ? void perform(async () => {
                      const text = await pickImport();
                      if (text !== null) prepareImport(text);
                    })
                  : importInput.current?.click()
              }
            >
              <ArrowDownToLine size={17} />
              导入全部配置
            </button>
            <button
              className="settings-link"
              disabled={busy}
              onClick={() =>
                void perform(async () => {
                  if (await exportConfig(data)) notify("全部配置已导出");
                })
              }
            >
              <ArrowUpFromLine size={17} />
              导出全部配置
            </button>
          </div>
          <button className="settings-link" onClick={() => setSettings(true)}>
            <Settings2 size={17} />
            应用设置
            <ChevronRight className="ml-auto" size={15} />
          </button>
          <div className="version">
            <span>v0.4.0</span>
          </div>
        </div>
      </aside>

      <div className="workspace">
        <header className="topbar">
          <div className="breadcrumb">
            <LayoutGrid size={16} />
            <span>连接工作台</span>
          </div>
          <div className="topbar-actions">
            <button
              className={`client-badge ${client?.path ? "found" : ""}`}
              title={client?.path ?? undefined}
              onClick={() => setSettings(true)}
            >
              <span className="status-dot" />
              {!desktop
                ? "浏览器预览"
                : !client
                  ? "检测 RustDesk…"
                  : client.path
                    ? "RustDesk 就绪"
                    : "设置 RustDesk"}
            </button>
          </div>
        </header>
        <main className="main-content">
          <div className="page-heading">
            <div>
              <h1>{server.name}</h1>
            </div>
            <div className="flex gap-2">
              <button
                className="button-secondary"
                disabled={busy}
                onClick={() => setServerEditor(server)}
              >
                <Pencil size={15} />
                <span>编辑服务器</span>
              </button>
              <button
                className="icon-button delete-server"
                disabled={busy}
                aria-label="删除当前服务器"
                onClick={removeServer}
              >
                <Trash2 size={17} />
              </button>
            </div>
          </div>

          <section className="quick-connect" aria-labelledby="quick-title">
            <div className="quick-title">
              <span className="quick-glyph">
                <Zap size={20} fill="currentColor" />
              </span>
              <div>
                <h2 id="quick-title">快速连接</h2>
              </div>
            </div>
            {desktop && client && !client.path && (
              <div className="client-notice client-notice-missing" role="status">
                <Info size={18} />
                <div className="min-w-0 flex-1">
                  <strong>连接前，请先配置 RustDesk 程序</strong>
                  <p>安装 RustDesk 后，在设置中选择程序。</p>
                </div>
                <button
                  type="button"
                  className="button-secondary small"
                  disabled={busy}
                  onClick={() => setSettings(true)}
                >
                  <Settings2 size={15} />
                  去设置
                </button>
              </div>
            )}
            <form
              onSubmit={(e: FormEvent) => {
                e.preventDefault();
                const button = (e.nativeEvent as SubmitEvent).submitter;
                const mode =
                  button instanceof HTMLButtonElement && button.value === "file-transfer"
                    ? "file-transfer"
                    : "remote";
                if (!shared && quickText.includes("@")) {
                  notify(invalidShare, true);
                  return;
                }
                void connect(
                  shared?.peerId ?? quickText,
                  shared?.forceRelay ?? forceRelay,
                  mode,
                  sharedProfile?.id ?? shared?.server,
                );
              }}
            >
              <label className="sr-only" htmlFor="quick-peer">
                远程设备 ID
              </label>
              <div className="connect-row">
                <div className="connect-input">
                  <Monitor size={21} />
                  <input
                    ref={quickInput}
                    id="quick-peer"
                    required
                    spellCheck={false}
                    autoComplete="off"
                    placeholder="输入设备 ID 或粘贴共享连接"
                    value={quickText}
                    onChange={(e) => setQuickValue(e.target.value)}
                    onPaste={(e) => {
                      const text = e.clipboardData.getData("text/plain");
                      if (!text.includes("@")) {
                        if (shared) {
                          e.preventDefault();
                          setQuickValue(text);
                        }
                        return;
                      }
                      e.preventDefault();
                      // 整条粘贴时只显示设备 ID，不在输入框回显地址和公钥。
                      const connection = parseSharedConnection(text);
                      setQuickValue(connection ?? "");
                      if (!connection) notify(invalidShare, true);
                      else setToast(null);
                    }}
                  />
                  {shared && (
                    <button
                      type="button"
                      className="icon-button"
                      aria-label="清除共享连接"
                      onClick={() => {
                        setQuickValue("");
                        quickInput.current?.focus();
                      }}
                    >
                      <X size={15} />
                    </button>
                  )}
                  <kbd>Enter ↵</kbd>
                </div>
                <div className="quick-actions">
                  <button
                    className="connect-button"
                    type="submit"
                    name="mode"
                    value="remote"
                    disabled={busy}
                  >
                    {connecting === "remote" ? (
                      <LoaderCircle size={18} className="spin" />
                    ) : (
                      <ArrowRight size={18} />
                    )}
                    连接设备
                  </button>
                  <button
                    className="transfer-button"
                    type="submit"
                    name="mode"
                    value="file-transfer"
                    disabled={busy}
                  >
                    {connecting === "file-transfer" ? (
                      <LoaderCircle size={18} className="spin" />
                    ) : (
                      <FolderSync size={18} />
                    )}
                    传输文件
                  </button>
                </div>
              </div>
              <div className="quick-bottom">
                {shared && (
                  <span className="shared-hint">
                    {sharedProfile
                      ? `共享连接 · ${sharedProfile.name}`
                      : "共享连接 · 临时服务器，不保存记录"}
                  </span>
                )}
                <label className="checkbox-label">
                  <input
                    type="checkbox"
                    checked={shared?.forceRelay ?? forceRelay}
                    disabled={!!shared}
                    onChange={(e) => setForceRelay(e.target.checked)}
                  />
                  使用中继连接
                </label>
              </div>
            </form>
          </section>

          <section className="recent-section" aria-label="最近连接">
            <div className="list-toolbar">
              <h2 className="recent-heading">
                <Clock3 size={18} />
                最近连接<span>{recent.length}</span>
              </h2>
            </div>
            <div className="list-search">
              <Search size={16} />
              <input
                aria-label="搜索最近连接"
                placeholder="搜索设备…"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
              {query && (
                <button className="icon-button" aria-label="清空搜索" onClick={() => setQuery("")}>
                  <X size={14} />
                </button>
              )}
            </div>
            {filteredRecent.length ? (
              <div className="recent-list">
                {filteredRecent.map((item) => (
                  <article className="recent-item" key={item.id}>
                    <span className="device-glyph">
                      <Monitor size={21} />
                    </span>
                    <div className="recent-details">
                      <h3>{item.name || item.peerId}</h3>
                      <p>
                        {item.peerId}
                        <span>
                          {item.launchedAt
                            ? `· ${dateLabel(item.launchedAt)} 已发起`
                            : "· 暂无连接记录"}
                        </span>
                      </p>
                      {item.note && <p className="recent-note">{item.note}</p>}
                    </div>
                    <div className="recent-actions">
                      <button
                        className="icon-button"
                        title="复制连接，包含服务器地址及已配置的公钥"
                        aria-label={`复制${item.name || item.peerId}的连接`}
                        disabled={busy}
                        onClick={() =>
                          void perform(async () => {
                            await copyConnection(item, server);
                            notify(
                              "连接已复制，可粘贴到 RustDesk 远程 ID 或「快速连接」。请仅分享给可信的人。",
                            );
                          })
                        }
                      >
                        <Copy size={16} />
                      </button>
                      <button
                        className="icon-button"
                        title="编辑备注"
                        aria-label={`编辑${item.name || item.peerId}的备注`}
                        disabled={busy}
                        onClick={() => setRecentEditor(item)}
                      >
                        <Pencil size={16} />
                      </button>
                      <button
                        className="icon-button danger"
                        title="删除记录"
                        aria-label={`删除${item.name || item.peerId}的记录`}
                        disabled={busy}
                        onClick={() =>
                          setConfirmation({
                            title: `删除「${item.name || item.peerId}」？`,
                            text: "删除这条连接记录及备注。之后仍可输入设备 ID 重新连接。",
                            button: "删除记录",
                            action: async () => {
                              await commit((previous) => ({
                                ...previous,
                                recent: previous.recent.filter((r) => r.id !== item.id),
                              }));
                              notify("连接记录已删除");
                            },
                          })
                        }
                      >
                        <Trash2 size={16} />
                      </button>
                      <button
                        className="button-secondary small"
                        disabled={busy}
                        onClick={() => void connect(item.peerId, item.forceRelay, "file-transfer")}
                      >
                        <FolderSync size={15} />
                        传输文件
                      </button>
                      <button
                        className="button-secondary small"
                        disabled={busy}
                        onClick={() => void connect(item.peerId, item.forceRelay)}
                      >
                        再次连接
                        <ArrowRight size={15} />
                      </button>
                    </div>
                  </article>
                ))}
              </div>
            ) : (
              <EmptyState searching={!!query} onConnect={() => quickInput.current?.focus()} />
            )}
          </section>
        </main>
        <footer className="statusbar">
          <span>
            <HardDrive size={13} />
            {saving ? "正在保存…" : "已保存"}
          </span>
          <span>
            {data.servers.length} 台服务器<span className="footer-dot">·</span>
            {data.recent.length} 条连接记录
          </span>
        </footer>
      </div>

      <input
        ref={importInput}
        type="file"
        accept="application/json,.json"
        hidden
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file)
            void perform(async () => {
              if (file.size > 4 * 1024 * 1024) throw new Error("配置文件不能超过 4 MB。");
              prepareImport(await file.text());
            });
        }}
      />
      {toast && (
        <div
          className={`toast ${toast.error ? "toast-error" : ""}`}
          role={toast.error ? "alert" : "status"}
        >
          {toast.error ? <Info size={19} /> : <Check size={19} />}
          <p>{toast.text}</p>
          <button className="icon-button" aria-label="关闭提示" onClick={() => setToast(null)}>
            <X size={16} />
          </button>
        </div>
      )}
      {serverEditor && (
        <ServerEditor
          initial={serverEditor === "new" ? undefined : serverEditor}
          onSave={saveServer}
          onClose={() => setServerEditor(null)}
        />
      )}
      {recentEditor && (
        <RecentEditor
          initial={recentEditor}
          onSave={saveRecent}
          onClose={() => setRecentEditor(null)}
        />
      )}
      {settings && (
        <Settings
          initialPath={data.rustdeskPath}
          onSave={async (path) => {
            await commit((previous) => ({ ...previous, rustdeskPath: path }));
            setClient(await discoverClient(path));
            notify("设置已保存");
          }}
          onClose={() => setSettings(false)}
        />
      )}
      {confirmation && (
        <Modal
          title={confirmation.title}
          onClose={() => {
            if (!confirming) setConfirmation(null);
          }}
        >
          <div className="form-body">
            <p className="confirm-text">{confirmation.text}</p>
            <div className="modal-actions">
              <button
                disabled={confirming}
                className="button-secondary"
                onClick={() => setConfirmation(null)}
              >
                取消
              </button>
              <button
                disabled={confirming}
                className="button-primary"
                onClick={async () => {
                  setConfirming(true);
                  try {
                    await confirmation.action();
                    setConfirmation(null);
                  } catch (e) {
                    notify(errorText(e), true);
                  } finally {
                    setConfirming(false);
                  }
                }}
              >
                {confirming && <LoaderCircle size={16} className="spin" />}
                {confirmation.button}
              </button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}

function EmptyState({ searching, onConnect }: { searching: boolean; onConnect: () => void }) {
  return (
    <div className="empty-state">
      <div className="empty-art">
        <span className="art-orbit" />
        <span className="art-server">
          <Server size={22} />
        </span>
        <span className="art-monitor">
          <Monitor size={39} strokeWidth={1.4} />
        </span>
        <span className="art-clock">
          <Clock3 size={17} />
        </span>
      </div>
      <h3>{searching ? "没有找到匹配的连接" : "暂无连接记录"}</h3>
      <p>
        {searching ? "试试其他备注名称、设备 ID 或说明。" : "输入设备 ID，开始连接或传输文件。"}
      </p>
      {!searching && (
        <button className="button-secondary" onClick={onConnect}>
          <ArrowRight size={16} />
          输入设备 ID
        </button>
      )}
    </div>
  );
}
