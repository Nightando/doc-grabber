<p align="center">
  <img src="icons/icon-128.png" alt="Doc Grabber Logo" width="96">
  <br>
  <strong>Doc Grabber</strong> — 文档抓取器
  <br>
  <em>多页文档智能抓取 · HTML/PDF 一键导出</em>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Chrome-Extension-green?logo=googlechrome" alt="Chrome Extension">
  <img src="https://img.shields.io/badge/Manifest-V3-blue" alt="Manifest V3">
  <img src="https://img.shields.io/badge/License-MIT-yellow" alt="MIT License">
  <img src="https://img.shields.io/badge/Version-1.2.0-orange" alt="v1.2.0">
</p>

---

在阅读技术文档、教程或多页资料时，你是否频繁地在标签页和笔记软件之间来回切换、手动复制粘贴？**Doc Grabber（文档抓取器）** 专为解决这个问题而设计。

只需在页面上点击悬浮工具栏，即可将当前页面的核心内容提取并保存。支持跨页面连续收集，将多篇文档整合为一份完整文件，导出时图片全部自动内嵌，告别"导出后图片全丢"的困扰。

## ✨ 功能特性

- **📄 智能内容提取** — 自动识别页面正文区域，过滤导航栏、侧边栏、广告等干扰元素，保留文章正文、标题、代码块、表格和图片
- **📑 多页连续抓取** — 翻到下一页后再次抓取，内容自动拼接，适合阅读分页文档
- **🖼️ 图片内嵌导出** — 导出时自动将图片转为 Base64 内嵌，离线也能正常查看
- **📤 多格式导出** — 支持 HTML（含图片）、PDF（打印导出）、TXT（纯文本）、剪贴板复制
- **🎯 可拖拽悬浮球** — 不遮挡阅读，支持拖拽到任意位置，双击重置
- **⌨️ 快捷键支持** — `Ctrl+Shift+C` 快速抓取当前页，`Ctrl+Shift+G` 开关工具栏
- **📊 实时统计** — 显示已抓取页数、总字符数、估算词数
- **👀 内容预览** — 在页面内弹窗预览已抓取的完整内容

## 📦 安装

### 从源码安装（推荐）

1. 克隆本仓库
   ```bash
   git clone https://github.com/your-username/doc-grabber.git
   ```
2. 打开 Chrome，进入 `chrome://extensions/`
3. 开启右上角「**开发者模式**」
4. 点击「**加载已解压的扩展程序**」
5. 选择本项目的 `doc-grabber` 目录

### Chrome Web Store

*即将上架，敬请期待。*

## 🚀 使用方法

1. **安装扩展** 后，打开任意网页，右下角会出现蓝色悬浮球
2. **点击悬浮球** 打开工具栏面板
3. 点击 **「抓取当前页」** 按钮（或按 `Ctrl+Shift+C`）
4. **翻到下一页**，再次点击抓取，内容自动拼接
5. 抓取完成后，选择 **导出格式**：
   - 🌐 **导出为 HTML** — 结构完整、样式美观的单文件 HTML，图片完全内嵌，可离线查看
   - 🖨️ **导出为 PDF** — A4 排版优化，选择「另存为 PDF」即可保存
   - 📄 **导出为 TXT** — 纯文本格式，适合二次编辑
   - 📋 **复制 HTML / 纯文本** — 直接复制到剪贴板，方便粘贴到 Notion、飞书、Word 等

## 🏗️ 项目结构

```
doc-grabber/
├── manifest.json      # 扩展配置（Chrome Extension Manifest V3）
├── background.js      # Service Worker，处理 badge 更新和消息通信
├── content.js         # 内容脚本，核心抓取逻辑和 UI 注入
├── popup.html         # 弹窗页面结构
├── popup.js           # 弹窗交互逻辑和导出功能
├── icons/             # 扩展图标
│   ├── icon-16.png
│   ├── icon-32.png
│   ├── icon-48.png
│   └── icon-128.png
├── gen_icons.py       # 图标生成脚本（可选工具）
├── README.md          # 本文件
├── LICENSE            # MIT 许可证
└── .gitignore
```

## 🔧 技术实现

| 模块 | 技术方案 |
|------|---------|
| 扩展标准 | Chrome Extension Manifest V3 |
| 内容提取 | 基于语义化 CSS 选择器（`article`, `[role="main"]`, `main` 等）+ 智能降级策略 |
| 多页管理 | `chrome.storage.local` 本地存储 |
| 图片处理 | `fetch` + `FileReader` 将图片转为 Base64 DataURL |
| PDF 导出 | 生成带 `@page` 和 `@media print` 样式的 HTML，调用 `window.print()` |
| UI 组件 | 纯原生 JavaScript + 内联样式，**零依赖** |

## 📌 适用场景

- 📖 阅读多章节技术文档（如 MDN、官方文档）时，将各章节合并导出为一份完整 PDF
- 📝 收集教程文章，整合为个人学习笔记，离线保存
- 🔬 研究报告、竞品分析时批量抓取网页内容，整理为结构化文档
- 🗂️ 将在线文章保存为带图的 HTML，长期存档，不受原网页失效影响

## ⚠️ 已知限制

- 部分网站因 CSP（Content Security Policy）限制可能无法正常注入内容脚本
- 跨域图片的内嵌转换依赖网站的 CORS 策略，不支持跨域的图片会保留原始 URL
- PDF 导出依赖浏览器打印功能，不同浏览器导出效果可能略有差异

## 🔒 隐私说明

- ✅ 所有数据仅存储在本地浏览器（Chrome Storage），**不上传任何服务器**
- ✅ 不追踪用户行为，不收集任何个人信息
- ✅ 仅请求必要权限：当前页面内容读取、标签页管理、本地存储

## 🤝 贡献

欢迎提交 Issue 和 Pull Request！

1. Fork 本仓库
2. 创建功能分支 (`git checkout -b feature/amazing-feature`)
3. 提交更改 (`git commit -m 'Add some amazing feature'`)
4. 推送到分支 (`git push origin feature/amazing-feature`)
5. 提交 Pull Request

## 📄 许可证

本项目基于 [MIT License](LICENSE) 开源。

---

<p align="center">
  Made with ❤️ · Doc Grabber
</p>
