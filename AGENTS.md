# 项目约定

- 文档、代码注释和 Git 提交说明使用中文，文本使用 UTF-8。
- 技术栈：Tauri 2、React、TypeScript、Tailwind CSS 4。
- 只管理自己的连接资料，不修改 RustDesk 的配置、身份文件或服务。
- 调用外部程序使用参数数组，不拼接 shell 命令，不记录公钥或密码。
- 交付前运行 `npm run check`、`npm test` 和适用平台的 Rust 测试。
