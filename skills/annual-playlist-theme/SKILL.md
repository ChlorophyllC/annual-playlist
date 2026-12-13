---
name: annual-playlist-theme
description: 为 Annual Playlist 年度歌单项目制作本地主题 JSON、开发常规主题或特刊版式，验证 Chrome 海报导出和工程兼容。用于改动项目主题，不用于撰写社交平台文案。
---

# 年度歌单主题开发

先定位包含 `themes/registry.js` 和 `poster.js` 的仓库根目录。阅读仓库的 `docs/theme-development.md`，按需求选择最小改动。

- 只改配色、字体、署名和页眉时，复制 `themes/community/example.json`，遵循 `themes/community/local.js` 的字段校验。在浏览器里导入，检查样式、署名和工程重开。不要在 JSON 里放代码。
- 新增代码主题时，沿用 `ThemeRegistry.register`。独立文件夹由 `index.html` 引用，海报样式标注 `data-poster-style`。用主题类限定 CSS。图片素材放在 `materials/`。
- 做特刊先检查 `themes/issues/studio/theme.js`，复用已有分页、编辑和标题入口。确定是在现有分类加版式，还是另开系列。保留已发布 ID 和旧工程映射，别把显示编号当作全局唯一键。未实现动画的版式不显示视频导出。
- 海报长边按 1600 个布局单位计算，缩放只影响工作区。沿用 `poster.js` 创建的封面节点。若设计使用蒙版、旋转或前景，核对 `export.js` 实际绘制顺序，不能仅凭页面截图判断。

在仓库根目录运行 `python3 scripts/build_pages.py`。复用已运行的 8000 端口工作室，或用 `python3 server.py` 启动。用 Chrome 检查源站和 /dist/。变更版式时扩充 `tests/visual_browser.py`，对比三种画幅的实际下载文件。按改动范围运行 `tests/theme_registry_browser.py`、`tests/mobile_browser.py`、`tests/issue_browser.py`。注意单曲、末页、长标题和歌曲／专辑切换。

交付时说明入口、实际验证、兼容范围和已知限制。准备贡献时参考仓库的 `CONTRIBUTING.md`。
