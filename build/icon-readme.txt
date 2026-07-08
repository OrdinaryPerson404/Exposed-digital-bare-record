Exposed 应用图标规范
======================

此目录下的 icon.png 为 electron-builder 三平台打包所引用的图标源文件。
当前仓库未提交真实图标二进制，需要设计师后续替换本文件同级的 icon.png。

图标要求
--------
- 格式：PNG（带透明通道）
- 尺寸：512 x 512 px（electron-builder 会自动派生 16/32/48/64/128/256 等多尺寸）
  - macOS dmg / icns 推荐 1024 x 1024 px（向下兼容）
  - Windows nsis 推荐 256 x 256 px 起步
- 色彩：sRGB / 8-bit RGBA

视觉规范
--------
- 主题：暗黑文艺风，与 renderer 暗色 UI 保持一致
- 背景：暗色（建议 #0d0d0f 或同等深灰/黑），可加微弱径向高光
- 主体：英文 "Exposed" 字样，无衬线字体，白色或浅灰 (#e8e8ea)
- 装饰：可加一道极细的描边或下划线，象征"被揭示"
- 不要包含：测试字符、Lorem ipsum、第三方商标、过于具象的人物图形

替换流程
--------
1. 设计师按上述规范产出 icon.png（512x512）
2. 直接覆盖 build/icon.png
3. 重新执行 `npm run build:mac` / `build:win` / `build:linux`
4. 验证 dist/ 下产物图标是否生效

注意：不要提交 placeholder 假二进制 PNG。在真实图标就位前，electron-builder
会使用默认 Electron 图标，仅影响外观，不影响功能。
