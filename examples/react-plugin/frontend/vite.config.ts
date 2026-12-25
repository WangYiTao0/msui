import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// 关键配置：
// 1. base: "./" 确保打包后的脚本与样式使用相对路径，兼容 Tauri 自定义协议 msplugin://；
// 2. outDir: "../pages" 直接产出到 plugin.toml 声明的 pages_dir。
export default defineConfig({
  base: "./",
  plugins: [react(), tailwindcss()],
  build: {
    outDir: "../pages",
    emptyOutDir: true,
  },
});
