# RustDeskSwitcher2

[![检查与桌面构建](https://github.com/Wing-Li/RustDeskSwitcher2/actions/workflows/build.yml/badge.svg)](https://github.com/Wing-Li/RustDeskSwitcher2/actions/workflows/build.yml)

使用 **Tauri 2 + React + TypeScript + Tailwind CSS 4** 构建的本地桌面工具。在不同 RustDesk 服务器之间选择，输入设备 ID 或点击最近连接，即可通过本机 RustDesk 发起远程连接或文件传输。

![连接管理器界面](docs/images/overview.png)

上图使用演示数据，展示浏览器预览界面；实际连接由桌面应用调用 RustDesk 完成。

## 安装

使用安装包**不需要安装 Rust 或 Node.js**。本工具需要配合已安装的 [RustDesk 客户端](https://github.com/rustdesk/rustdesk/releases) 使用，不包含 RustDesk 本身。

在 [GitHub Releases](https://github.com/Wing-Li/RustDeskSwitcher2/releases/latest) 的 **Assets** 中直接下载 Windows `.exe` 或 macOS `.dmg` 安装包，无需登录 GitHub；同页提供 `SHA256SUMS.txt` 校验文件。

也可以在 [GitHub Actions](https://github.com/Wing-Li/RustDeskSwitcher2/actions/workflows/build.yml) 中打开一次成功的构建，在页面底部的 **Artifacts** 下载对应系统的压缩包（需登录 GitHub），解压后运行安装包：

| 系统        | 构建产物                           | 安装方式                                                   |
| ----------- | ---------------------------------- | ---------------------------------------------------------- |
| Windows x64 | `rustdesk-switcher2-windows-latest` | 运行 `.exe` 安装程序，之后从开始菜单打开 RustDeskSwitcher2 |
| macOS       | `rustdesk-switcher2-macos-latest`   | 打开 `.dmg`，将应用拖入「应用程序」                        |
| Linux       | `rustdesk-switcher2-ubuntu-24.04`   | 使用系统软件安装器安装 `.deb`                              |

Windows 需要 WebView2 运行时，安装程序会在缺失时引导安装；Windows 安装包未配置发行者签名。macOS 从 0.3.1 起使用完整的免费 ad-hoc 签名，未使用 Developer ID 证书，也未经过 Apple 公证。安装包架构以文件名为准，`arm64` / `aarch64` 适用于 Apple Silicon（M 系列）Mac。Actions 产物保留 14 天，也可以按下方说明自行构建。

### macOS 首次打开

1. 下载 `.dmg`，将 RustDeskSwitcher2 拖入「应用程序」。如果装过旧版 RustDesk Switcher，请先从托盘退出旧版。两版共用同一配置目录，原有服务器和最近连接可继续使用。
2. 打开应用。如提示无法验证开发者或 Apple 无法检查恶意软件，在确认下载来源后，进入「系统设置 → 隐私与安全性」，点击「仍要打开」并按系统提示确认。
3. 免费签名用于保证应用包的签名结构完整，不等同于 Apple 认证；首次手动允许后，通常可直接打开。步骤详见 [Apple 官方说明](https://support.apple.com/zh-cn/102445)。

## 使用

1. 安装 RustDesk，建议使用 **1.4.9 或更新的兼容版本**。
2. 若未找到 RustDesk，点击「去设置」→「选择程序」，选中本机 RustDesk 程序（Windows 为 `rustdesk.exe`），保存设置。右上角显示「RustDesk 就绪」时可直接操作；悬停可查看程序路径，点击状态或左下角「应用设置」可修改路径。
3. 点击左侧「添加服务器」。填写名称、ID 服务器地址和公钥，也可以粘贴 RustDesk 标准服务器配置串。
4. 选择服务器并输入设备 ID，点击「连接设备」打开远程桌面，或点击「传输文件」打开独立文件传输窗口。按 Enter 默认发起远程连接。密码验证及文件操作由 RustDesk 完成。
5. 本地服务器上发起过的连接或文件传输会自动保存到「最近连接」，两种入口共享同一设备记录。每条记录支持「复制」「再次连接」「传输文件」。点击铅笔编辑备注，点击垃圾桶删除单条记录。只输入设备 ID 时使用当前中继设置，列表操作使用该记录保存的中继设置。
6. 左下角「应用设置」上方提供「导入全部配置 / 导出全部配置」，用于备份、恢复或迁移整个管理器配置。

本应用的服务器选择只作用于从这里发起的连接，RustDesk 自身的默认网络设置保持不变。公共服务器内置为 `public`。

### 分享一条连接

1. 在「最近连接」找到目标设备，点击铅笔左侧的复制图标（两张重叠的纸），将剪贴板里的整行文字发给可信的接收人。复制本身不会启动 RustDesk 或更新历史。
2. 接收人可直接粘贴到 **RustDesk 的远程 ID 输入框**，点击连接。也可粘贴到 **RustDeskSwitcher2 的「快速连接」**，按 Enter 发起连接。无需导入整份配置，密码验证或远端确认仍由 RustDesk 完成。

连接串包含设备 ID、服务器地址（含端口）、已配置的公钥及中继设置，不含密码、备注或本机程序路径。公共服务器示例为 `123456789@public`。强制中继时在设备 ID 后加 `/r`，例如 `123456789/r@rd.example.com:21116`。自建服务器有公钥时还会附带 `?key=公钥原文`，请完整复制。

本应用粘贴后只显示设备 ID 和服务器提示，中继开关跟随连接串。若地址和公钥匹配本地服务器，发起成功后更新该服务器下的最近连接，保留接收人自己的备注。没有匹配项时使用临时服务器，不保存服务器或历史。点击输入框中的「×」可恢复普通输入。

## 功能

- 服务器新增、编辑、删除、颜色标识，记住上次选择；列表和主页面只显示名称，地址在编辑表单中查看和修改。
- 最近连接按服务器分组，可编辑备注名称和说明、搜索、删除及再次连接；不同服务器允许相同设备 ID。
- 快速连接与最近连接均可直接打开文件传输窗口，沿用设备对应的服务器、公钥与中继设置。
- 再次连接更新顺序、时间与连接方式，保留原有备注。旧版收藏自动合并进最近连接；未连接过的设备显示「暂无连接记录」。
- 解析标准反转 Base64 JSON 配置串、JSON、`host=...,key=...` 配置串。
- 原生文件选择、完整 JSON 配置导入导出，包含所有服务器及公钥、连接记录及备注、当前服务器选择和应用设置；导入覆盖前明确确认。
- 自动发现 RustDesk，支持 Windows 自定义安装目录，也可手动指定。
- 托盘菜单：打开窗口、收起到托盘、退出；重复启动会聚焦现有窗口。
- UTF-8 原子写入，保存失败时保留旧数据；损坏配置不会自动重置。

服务器配置串只提取 ID 服务器地址和公钥。中继地址由目标服务器返回。本工具不切换 Pro 账号或 API 登录状态，也不适用于必须单独覆盖中继地址的特殊部署。签名配置串请手动填写地址与公钥。

「已发起连接」仅表示成功启动了 RustDesk，不代表远程机器已在线或认证成功。实际联网结果请查看 RustDesk 窗口。

## 开发环境

- Node.js 24、npm（与 CI 保持一致）。
- Rust stable（Windows 使用 MSVC 工具链）。
- Windows：Visual Studio C++ Build Tools、Windows SDK、WebView2。
- macOS：Xcode Command Line Tools。
- Linux：WebKitGTK 4.1、GTK、AppIndicator 等 [Tauri 平台依赖](https://v2.tauri.app/start/prerequisites/)。

```powershell
git clone https://github.com/Wing-Li/RustDeskSwitcher2.git
cd RustDeskSwitcher2
npm ci
npm run tauri dev
```

默认使用系统 Rust。若项目内存在 `.tools/cargo` 和 `.tools/rustup`，构建脚本会优先使用该本地工具链；`.tools/` 不提交、不打包。

仅预览界面：

```powershell
npm run dev
```

浏览器预览使用独立的 localStorage，可以测试管理功能，但会明确拒绝启动 RustDesk，不会伪造成功记录。实际连接请使用 Tauri 桌面窗口。

## 构建

```powershell
npm run tauri build
```

Windows 输出：

- `src-tauri/target/release/rustdesk-switcher2.exe`：可直接运行的应用（需要 WebView2）。
- `src-tauri/target/release/bundle/nsis/`：面向当前用户的安装程序。

按平台构建：

```sh
# 在 macOS 上构建
npm run tauri build -- --bundles app,dmg

# 在 Linux 上构建
npm run tauri build -- --bundles deb
```

已提供 Windows、macOS、Linux 的 GitHub Actions 构建流程；安装包需要在相应操作系统构建。macOS 自动加载 `src-tauri/tauri.macos.conf.json` 的免费签名配置，CI 会在上传前运行 `codesign --verify --deep --strict`。构建状态见上方徽章，实机验证范围见 [验证记录](docs/验证记录.md)。

## 测试

```powershell
npm run check
npm test
npm run test:e2e
npm run rust:fmt
npm run rust:check
npm run rust:test
```

浏览器交互测试默认使用已安装的 Edge。没有 Edge 时，先执行 `npx playwright install chromium`，再设置环境变量 `CI=1` 运行 `npm run test:e2e`；GitHub Actions 会自动安装 Chromium。覆盖地址隐藏、备注编辑与删除、跨服务器同 ID 隔离、完整配置往返导入导出、旧版数据迁移、损坏数据保护和桌面/窄屏布局。

Windows 原生冒烟测试：

```powershell
npm run tauri build -- --debug --no-bundle --config src-tauri/tauri.smoke.conf.json
npm run test:native
```

该测试使用独立应用标识启动真实 Tauri 窗口，可与已安装的管理器同时运行。通过 WebView2 调试接口操作应用，以临时替身程序记录连接参数，验证程序路径引导、旧配置迁移、备注编辑与再次连接保留、删除、完整配置导出、子进程启动、公钥编码、中继参数和持久化。数据存放在 `.tools/native-smoke/`，不连接真实远程机器。仅调试构建识别 `RDSW_TEST_DATA_DIR` 测试目录变量，发布版始终使用系统应用配置目录。

## 数据与连接方式

资料保存在 Tauri 的 `app_config_dir` 下的 `connections.json`，标识为 `com.rustdeskswitcher.desktop`。典型路径：

- Windows：`%APPDATA%\com.rustdeskswitcher.desktop\connections.json`
- macOS：`~/Library/Application Support/com.rustdeskswitcher.desktop/connections.json`
- Linux：`$XDG_CONFIG_HOME/com.rustdeskswitcher.desktop/connections.json`，默认位于 `~/.config/`。

当前配置版本为 2，支持读取和导入版本 1。JSON 保存全部服务器地址、公钥、最近连接、备注名称与说明、当前服务器选择、RustDesk 程序路径，不保存远程密码。导入会在确认后替换整个配置。换电脑后若导入的程序路径不可用，点击「去设置」重新选择即可。

旧版收藏按服务器和设备 ID 合并进最近连接，保留名称及说明；未连接过的设备使用空连接时间，避免伪造历史。最多支持 100 台服务器和 10000 条最近连接，配置文件限制为 4 MB。

应用直接启动选定的 RustDesk 程序，并将编码后的连接 URI 作为单独参数传递：

```text
rustdesk://connect/设备ID@服务器地址?key=编码后的公钥&relay=true
rustdesk://file-transfer/设备ID@服务器地址?key=编码后的公钥&relay=true
```

仅启用中继时附加 `relay=true`。操作类型由后端枚举限定为远程连接或文件传输。公钥中的 `+`、`/`、`=` 使用标准 URL 查询参数编码，避免 RustDesk URI 解析时改变公钥。不经 shell 解释，也不记录连接公钥。不修改 RustDesk 的 TOML、地址簿、本机 ID 或后台服务。

参考：[RustDesk 远程 ID 与跨服务器中继解析](https://github.com/rustdesk/rustdesk/blob/1.5.5/src/client.rs#L2817-L2843)、[RustDesk 1.4.9 连接 URI 解析](https://github.com/rustdesk/rustdesk/blob/1.4.9/flutter/lib/common.dart)、[Tauri 2 文档](https://v2.tauri.app/)、[Tailwind CSS Vite 集成](https://tailwindcss.com/docs/installation/using-vite)。

## 目录

```text
src/                    React 界面、表单与数据管理
src-tauri/src/          Rust 校验、存储、程序发现和启动
src-tauri/capabilities/ 最小窗口与对话框权限
scripts/               本地工具链适配与原生验证
tests/                 前端单元、浏览器交互和替身程序
.github/workflows/     三平台构建检查
docs/                  验证记录与演示截图
```

版本变更见 [更新记录](CHANGELOG.md)，验证范围见 [验证记录](docs/验证记录.md)。仓库保留源码、依赖锁文件、桌面图标和测试夹具；本机工具链、安装包、测试输出及用户配置均不纳入版本管理。
