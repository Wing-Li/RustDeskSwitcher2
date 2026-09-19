import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { spawn } from "node:child_process";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const env = { ...process.env };
const pathKey = Object.keys(env).find((key) => key.toLowerCase() === "path") ?? "PATH";
env[pathKey] = `${path.dirname(process.execPath)}${path.delimiter}${env[pathKey] ?? ""}`;
const localCargo = path.join(root, ".tools", "cargo");
const cargoName = process.platform === "win32" ? "cargo.exe" : "cargo";
if (existsSync(path.join(localCargo, "bin", cargoName))) {
  env.CARGO_HOME = localCargo;
  env.RUSTUP_HOME = path.join(root, ".tools", "rustup");
  env[pathKey] = `${path.join(localCargo, "bin")}${path.delimiter}${env[pathKey] ?? ""}`;
}
const [mode, ...args] = process.argv.slice(2);
const command =
  mode === "tauri" ? process.execPath : process.platform === "win32" ? `${mode}.exe` : mode;
const parameters =
  mode === "tauri"
    ? [path.join(root, "node_modules", "@tauri-apps", "cli", "tauri.js"), ...args]
    : args;
const child = spawn(command, parameters, {
  cwd: mode === "cargo" ? path.join(root, "src-tauri") : root,
  env,
  stdio: "inherit",
  windowsHide: true,
});
child.on("error", (error) => {
  console.error(`无法启动构建工具：${error.message}。请参考 README 安装 Rust 和平台依赖。`);
  process.exitCode = 1;
});
child.on("exit", (code) => {
  process.exitCode = code ?? 1;
});
