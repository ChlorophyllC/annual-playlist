# 开发歌单主题

想改配色、字体、页眉或作者信息，先试本地 JSON。要更换封面构图、制作新的刊物或编排内页，可以在本地开发代码主题。两条路径都可以从仓库里的例子开始。

## 五分钟试用

在项目根目录运行 `python3 server.py`，用 Chrome 打开 [本地工作室](http://127.0.0.1:8000/)。如果服务已经启动，刷新即可。

1. 进入示例榜单，打开「主题 → 本地主题 → 导入主题 JSON」，下载并选中 [夜航示例](../themes/community/example.json)。
2. 尝试把 `base` 改为 `vinyl`，修改 `name`、`author` 和三种颜色后再次导入。黑胶的布局、光盘和序号来自现有渲染器。
3. 点其他主题再切回来。下载工程 ZIP 并重新导入，检查署名、配色和封面。主题文件在浏览器内解析，随当前设计和工程保存，不单独上传。在线专辑图片仍按原来的方式加载。

每个工程保留一个本地主题槽位。替换前可以备份工程。文件须为 UTF-8 JSON，最大 16 KB。所有字段必填，额外字段会被拒绝。下表的长度按 JavaScript 字符串长度计算。

| 字段 | 值 |
| --- | --- |
| `version` | 数字 1 |
| `name`、`author` | 各 1–24 个字符，单行 |
| `kicker` | 1–48 个字符的单行页眉，可在海报里改写 |
| `base` | `swiss` 瑞士网格、`vinyl` 黑胶目录、`editorial` 出版物 |
| `paper`、`ink`、`accent` | 背景、正文、强调色，均为六位十六进制颜色，如 `#152539` |
| `font` | `default`、`serif`、`sans`、`mono` |

本地配置只接受上述值。脚本、样式表、字体文件、素材包和外部资源引用不在这个格式里。

## 代码主题

常规主题参考 [基础配置](../themes/regular/catalog.js)。特刊参考 [Studio](../themes/issues/studio/theme.js) 及其 [样式](../themes/issues/studio/style.css)。[Kitschfork](../themes/issues/kitschfork/theme.js) 展示了两种带动画的封面。

### 独立常规主题

例如在 `themes/community/breeze/theme.js` 中写入以下内容。

```js
ThemeRegistry.register({
  id: 'breeze', name: '海风', caption: '蓝调网格', author: '作者署名',
  kicker: 'RECORDS  /  SELECTIONS'
});
```

在同目录的 `style.css` 内限定作用范围。

```css
.poster--breeze { --paper:#dcefff; --ink:#123954; --accent:#ba3c12; }
.poster--breeze .poster-kicker { color:var(--accent); }
.theme-choice--breeze {
  --sw-paper:#dcefff; --sw-ink:#123954;
  --sw-cover:#123954; --sw-cover-2:#ba3c12; --sw-cover-3:#83badb;
}
```

在 `index.html` 的海报样式组末尾加 link，在注册脚本组里、`themes.js` 之前加 script。示例中的路径使用小写字母、数字和连字符。修改后更新资源版本参数，刷新本地页面。

```html
<link rel="stylesheet" data-poster-style href="themes/community/breeze/style.css?v=1">
<script src="themes/community/breeze/theme.js?v=1"></script>
```

`scripts/build_pages.py` 会复制 HTML 中显式引用的主题 JS、CSS 和 JSON。主题图片放入 `materials/`，按需使用真实 img 标签加载。无需改动服务端或导出代码。提交前检查构建目录内的 `dist/index.html` 和 [静态预览](http://127.0.0.1:8000/dist/)。

### 扩展特刊

- 新版式放在对应 `families[].variants` 下。Studio 的 Gallery、Orbit 和 Typography 共用刊物设置，分类切换时各自保留上次选中的版式。只有一款版式时省略选择器。
- 在同一层级使用唯一且长期稳定的 ID。显示名可以改。相同编号可以出现在不同分类，已发布 ID 不重复分配给其他设计。
- 日期、榜单、短评和名次分段在特刊间共用。刊名、刊标和分页模式按刊物保存。封面大标题、配色按版式保存，大标题还区分榜单和歌曲／专辑模式。
- `frontLayout(state,variant,total)` 返回正整数 `columns`、`rows`、`slots`。公共分页器按实际条目数限制封面数量，分级特刊的内页和完整索引仍覆盖整份榜单。
- 需要连续海报时，在版式上设置 `sequence: {size: 7, includeFront: false}`，并在刊物提供 `composeSheet({poster,grid,format,total,range,page,pages,variant,state,text,editable})`。`size` 是内页容量。仅当封面完整列出曲名和艺人时才设 `includeFront: true`，分页和搜索会把封面计入榜单。[Typography](../themes/issues/studio/typography.js) 的数字拼图用 `total` 确定数字，用 `grid.children` 获取当页作品。
- `template(state,total)` 返回默认大标题，支持 `{时间}` 和 `{数量}`。`headline(state,title,period)` 接收替换后的纯文本，返回带 viewBox 和可读 aria-label 的 SVG。预览和标题编辑框调用同一函数。
- `composeFront({poster,grid,format,total,type,text,editable,variant,state})` 编排已经生成的卡片，返回标题容器。`frontCaptions:true` 保留歌名、音乐人和可选序号。保留原来的图片节点和编辑字段，避免重新请求图片或破坏编辑同步。
- 配色项提供 `id, name, bg, panel, face, ink, line, accent`。每个版式的 `palette` 必须指向现有配色。未接入动画的版式保持 `motion` 未设置。Studio 的 [动效模块](../themes/issues/studio/motion.js) 从首页测量图文边界，将要移动的元素加入 `parts`。导出器会分开绘制背景、活动元素和用户贴图。预览与录制共用同一绘制函数，参数 `t` 从 0 到 1 表示一个循环，首尾应与静态封面一致。

### 预览、导出与测试

预览与导出使用相同的 `buildPoster`、分页计划和样式顺序。导出会将海报装入 SVG，测量封面，用 Canvas 单独绘制封面后再叠加前景。对封面使用父级变换、非矩形遮罩、滤镜或覆盖图片的装饰时，需要同时验证 Canvas 绘制路径。Orbit 使用 `round-cover` 标记圆形封面，预览通过 CSS 裁切，Canvas 使用相同图框的内切椭圆。普通页面 CSS 不会自动进入导出。

在 Chrome 检查 3∶4、1∶1、16∶9，覆盖短榜、长标题、中日韩字符、末页、无序号、歌曲与专辑、手机视口和整期 ZIP。先构建静态目录并保持本地服务运行，然后在仓库根目录运行下列检查。

```bash
python3 scripts/build_pages.py
python3 tests/theme_registry_browser.py
python3 tests/issue_browser.py
python3 tests/gallery_browser.py
python3 tests/orbit_browser.py
python3 tests/typography_browser.py
python3 tests/studio_motion_browser.py
python3 tests/visual_browser.py
python3 tests/mobile_browser.py
```

开发依赖和完整测试命令见 [README](../README.md#验证)。如果增加代码主题，请同步扩充对应测试和 [贡献说明](../CONTRIBUTING.md) 中涉及的例子。
