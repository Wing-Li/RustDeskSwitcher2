import { useState, type FormEvent } from "react";
import {
  Check,
  ClipboardPaste,
  FolderOpen,
  LoaderCircle,
  Monitor,
  RefreshCw,
  Server,
} from "lucide-react";
import { Modal } from "./Modal";
import { parseServerConfig, validateServer } from "../lib/validation";
import { desktop, discoverClient, pickClient } from "../lib/bridge";
import {
  SERVER_COLORS,
  type ClientInfo,
  type RecentConnection,
  type ServerProfile,
} from "../types";

export const errorText = (error: unknown) =>
  error instanceof Error ? error.message : String(error);

export function ServerEditor({
  initial,
  onSave,
  onClose,
}: {
  initial?: ServerProfile;
  onSave: (server: ServerProfile) => Promise<void>;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState<ServerProfile>(
    initial ?? { id: crypto.randomUUID(), name: "", host: "", key: "", color: "blue" },
  );
  const [config, setConfig] = useState("");
  const [showImport, setShowImport] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(event: FormEvent) {
    event.preventDefault();
    setError("");
    setBusy(true);
    try {
      await onSave(validateServer(draft));
      onClose();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal
      title={initial ? "编辑服务器" : "添加服务器"}
      subtitle="保存一次，以后只需选择服务器即可连接。"
      onClose={() => {
        if (!busy) onClose();
      }}
    >
      <form onSubmit={submit} className="form-body">
        <fieldset disabled={busy} className="form-fields">
          <label>
            服务器名称
            <input
              autoFocus
              required
              maxLength={60}
              placeholder="例如：公司内网、客户 A"
              value={draft.name}
              onChange={(e) => setDraft({ ...draft, name: e.target.value })}
            />
          </label>
          <label>
            服务器地址
            <input
              required
              spellCheck={false}
              placeholder="rd.example.com 或 192.168.1.10:21116"
              value={draft.host}
              onChange={(e) => setDraft({ ...draft, host: e.target.value })}
            />
            <span className="field-hint">
              填写 RustDesk 网络设置中的 ID 服务器地址；公共服务器填写 public。
            </span>
          </label>
          <label>
            服务器公钥 <span className="optional">可选</span>
            <textarea
              rows={2}
              spellCheck={false}
              placeholder="粘贴网络设置中的 Key；公共服务器无需填写"
              value={draft.key}
              onChange={(e) => setDraft({ ...draft, key: e.target.value })}
            />
          </label>
          <div>
            <span className="field-label">标识颜色</span>
            <div className="color-picker">
              {SERVER_COLORS.map((color) => (
                <button
                  type="button"
                  key={color}
                  aria-label={`选择${{ blue: "蓝", violet: "紫", emerald: "绿", amber: "橙", rose: "粉" }[color]}色`}
                  aria-pressed={draft.color === color}
                  data-color={color}
                  className="color-choice"
                  onClick={() => setDraft({ ...draft, color })}
                >
                  {draft.color === color && <Check size={16} />}
                </button>
              ))}
            </div>
          </div>
          <button
            type="button"
            className="text-button justify-start"
            onClick={() => setShowImport(!showImport)}
          >
            <ClipboardPaste size={16} />从 RustDesk 配置串填入
          </button>
          {showImport && (
            <div className="import-box">
              <label>
                服务器配置串
                <textarea
                  rows={3}
                  value={config}
                  onChange={(e) => setConfig(e.target.value)}
                  placeholder="粘贴从 RustDesk 导出的服务器配置串"
                />
              </label>
              <button
                type="button"
                className="button-secondary mt-3"
                onClick={() => {
                  try {
                    setDraft({ ...draft, ...parseServerConfig(config) });
                    setError("");
                    setShowImport(false);
                  } catch (e) {
                    setError(errorText(e));
                  }
                }}
              >
                解析并填入
              </button>
              <p className="field-hint mt-2">
                仅提取地址和公钥，中继由目标服务器告知；不会切换 Pro 账号。
              </p>
            </div>
          )}
        </fieldset>
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        <div className="modal-actions">
          <button type="button" className="button-secondary" disabled={busy} onClick={onClose}>
            取消
          </button>
          <button className="button-primary" disabled={busy}>
            {busy ? <LoaderCircle className="spin" size={16} /> : <Server size={16} />}保存服务器
          </button>
        </div>
      </form>
    </Modal>
  );
}

export function RecentEditor({
  initial,
  onSave,
  onClose,
}: {
  initial: RecentConnection;
  onSave: (value: RecentConnection) => Promise<void>;
  onClose: () => void;
}) {
  const [name, setName] = useState(initial.name);
  const [note, setNote] = useState(initial.note);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  return (
    <Modal
      title="编辑连接备注"
      subtitle={`设备 ID：${initial.peerId}`}
      onClose={() => {
        if (!busy) onClose();
      }}
    >
      <form
        className="form-body"
        onSubmit={async (event) => {
          event.preventDefault();
          setBusy(true);
          setError("");
          try {
            await onSave({ ...initial, name: name.trim(), note: note.trim() });
            onClose();
          } catch (error) {
            setError(errorText(error));
          } finally {
            setBusy(false);
          }
        }}
      >
        <fieldset disabled={busy} className="form-fields">
          <label>
            备注名称
            <input
              autoFocus
              maxLength={100}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="例如：办公室电脑"
            />
          </label>
          <p className="field-help">留空时显示设备 ID。再次连接时会保留备注。</p>
          <label>
            备注说明 <span className="optional">可选</span>
            <textarea
              rows={3}
              maxLength={500}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="添加用途、位置等说明"
            />
          </label>
        </fieldset>
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        <div className="modal-actions">
          <button type="button" disabled={busy} className="button-secondary" onClick={onClose}>
            取消
          </button>
          <button disabled={busy} className="button-primary">
            {busy ? <LoaderCircle size={16} className="spin" /> : <Monitor size={16} />}保存备注
          </button>
        </div>
      </form>
    </Modal>
  );
}

export function Settings({
  initialPath,
  onSave,
  onClose,
}: {
  initialPath: string;
  onSave: (path: string) => Promise<void>;
  onClose: () => void;
}) {
  const [path, setPath] = useState(initialPath);
  const [info, setInfo] = useState<ClientInfo | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <Modal
      title="应用设置"
      subtitle="连接前，请先确认本机 RustDesk 程序路径。"
      onClose={() => {
        if (!busy) onClose();
      }}
    >
      <form
        className="form-body"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setError("");
          try {
            if (path.trim() && desktop && !(await discoverClient(path.trim())).path)
              throw new Error("找不到此程序，请检查路径。");
            await onSave(path.trim());
            onClose();
          } catch (err) {
            setError(errorText(err));
          } finally {
            setBusy(false);
          }
        }}
      >
        <fieldset disabled={busy} className="form-fields">
          <label>
            RustDesk 程序路径
            <input
              value={path}
              onChange={(e) => {
                setPath(e.target.value);
                setInfo(null);
              }}
              placeholder="留空则自动查找 RustDesk"
              spellCheck={false}
            />
          </label>
          <p className="field-help">
            先安装 RustDesk，再点击「选择程序」定位应用。Windows 请选择 rustdesk.exe。
            留空时自动查找，保存后即可返回连接设备。
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className="button-secondary"
              onClick={async () => {
                try {
                  const picked = await pickClient();
                  if (picked) {
                    setPath(picked);
                    setInfo(null);
                  }
                } catch (e) {
                  setError(errorText(e));
                }
              }}
            >
              <FolderOpen size={16} />
              选择程序
            </button>
            <button
              type="button"
              className="button-secondary"
              onClick={async () => {
                setError("");
                try {
                  setInfo(await discoverClient(path.trim()));
                } catch (e) {
                  setError(errorText(e));
                }
              }}
            >
              <RefreshCw size={15} />
              检测程序
            </button>
          </div>
          {info && (
            <p className={info.path ? "settings-found" : "form-error"}>
              {info.path
                ? `已找到：${info.path}`
                : desktop
                  ? "未找到 RustDesk，请指定程序路径。"
                  : "浏览器仅用于预览界面，请使用桌面版连接。"}
            </p>
          )}
          <div className="info-box">
            <h3>连接方式</h3>
            <p>在本应用选择服务器并发起连接，远程会话和密码验证由 RustDesk 完成。</p>
            <p>RustDesk 原有默认服务器保持不变。最近连接表示已发起请求，不代表远程机当前在线。</p>
          </div>
        </fieldset>
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        <div className="modal-actions">
          <button type="button" className="button-secondary" disabled={busy} onClick={onClose}>
            取消
          </button>
          <button className="button-primary" disabled={busy}>
            保存设置
          </button>
        </div>
      </form>
    </Modal>
  );
}
