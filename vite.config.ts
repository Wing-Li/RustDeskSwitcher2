import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import process from "node:process";
const host = process.env.TAURI_DEV_HOST;

// 开发服务与 Tauri 桌面窗口共用固定端口。
export default defineConfig(() => ({
  plugins: [react(), tailwindcss()],

  // 保留终端中的 Rust 编译错误。
  clearScreen: false,
  // 端口被占用时直接报错，避免桌面窗口连到其他服务。
  server: {
    port: 1420,
    strictPort: true,
    host: host || false,
    hmr: host
      ? {
          protocol: "ws",
          host,
          port: 1421,
        }
      : undefined,
    watch: {
      // 排除原生编译与本地工具链目录。
      ignored: ["**/src-tauri/**", "**/.tools/**"],
    },
  },
}));
