#![cfg_attr(windows, windows_subsystem = "windows")]

// 仅记录启动参数，不发起网络连接，用于验证桌面应用到外部程序的完整调用。
fn main() {
    let destination = std::env::current_exe().unwrap().parent().unwrap().join("captured-arguments.txt");
    let arguments = std::env::args().skip(1).collect::<Vec<_>>().join("\n");
    std::fs::write(destination, arguments).unwrap();
}
