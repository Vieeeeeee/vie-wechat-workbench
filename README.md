# Vie WeChat Workbench · 公众号工作台

Format Markdown notes for WeChat Official Accounts: pick one of eight restrained templates, check the result in a phone-size preview, copy, and paste into the WeChat editor. The same note can also be copied as an X Article. The interface is in Chinese.

把 Obsidian 笔记排成公众号图文：选模板，看手机预览，一键复制，粘进微信编辑器。同一篇笔记还能出一份 X 长文版。

![公众号工作台](images/screenshot.png)

## 特点

- **八款克制的模板**：杂志长文、极简专栏、设计提案、温和随笔、研究手记、作品画廊、一封来信、清晰简报。靠字号、间距、对齐和一个点色区分，不堆装饰。
- **明暗都能读**：默认继承微信的文字颜色，只给章节和细线留点色。
- **一篇笔记，两个版本**：顶部切换“公众号”和“X 长文”，正文共用，只有不同的段落分开写。
- **图片一起走**：仓库里的图片随正文复制，超过 1.5MB 的自动缩小，原图不动。
- **不会悄悄丢内容**：遇到微信放不进去的内容会说明原因并停止复制。
- **完全本地**：不需要公众号账号、AppSecret 或任何登录。

## 使用

1. 打开一篇笔记，点左侧的报纸图标，或在命令面板运行“打开工作台”。
2. 选模板，按需调整点色、字号和行距。
3. 点“复制正文”，到微信公众平台的编辑器里粘贴。
4. 标题、作者、摘要在“文章信息”里分别复制。封面在微信里单独上传。

笔记属性里的 `标题`、`作者`、`摘要`、`封面`（或 `title`、`author`、`digest`、`cover`）会自动读取。

命令“复制公众号正文图文”和“复制 X 长文正文”可以一步完成，适合绑定快捷键。

## 同步发 X 长文

X 长文需要有发布 Articles 权限的 X 账号。

1. 顶部切到“X 长文”，点“复制正文”，粘进 X 的 Articles 编辑器。
2. X 不接收粘贴进来的图片，所以正文里会留下“【图 1】”这样的占位。选中占位，在工作台点对应的图片按钮，再粘贴替换。
3. 封面在 X 里单独上传，按 5:2 显示。点封面旁的“复制路径”，在 Mac 的上传窗口按 ⌘⇧G 粘贴，就能直接选中文件。

X 版只保留标题、段落、列表、引用、粗斜体和链接，不带模板样式；表格会画成图片，代码块和提示框转为引用，分隔线省略。

只给一个平台看的段落，写成提示框：

```markdown
> [!公众号]
> 只出现在公众号版

> [!x]
> 只出现在 X 版
```

标题和封面不同时，在笔记属性里加 `X标题`、`X封面`（或 `x_title`、`x_cover`），不加就用通用的。

## 支持的内容

| 内容 | 处理方式 |
| --- | --- |
| 标题、段落、列表、引用、粗斜体、高亮、分隔线 | 按模板排版 |
| 表格、代码块、行内代码、任务清单、提示框、脚注 | 转为微信可粘贴的样式 |
| PNG、JPEG | 直接复制 |
| WebP、AVIF、BMP、SVG | 自动转成 PNG 或 JPEG |
| 外部链接 | 保留链接，可在设置里改为文末列出网址 |
| GIF、网络图片、数学公式、Mermaid、嵌入笔记、音视频 | 给出提示，不复制 |

预览是本地模拟，最终显示以手机微信为准。

## 隐私

插件不联网，不收集任何数据，不读取仓库以外的文件。只在你点击复制时写入剪贴板。设置和暂存的文章信息保存在插件自己的 `data.json` 里。

*This plugin makes no network requests, needs no account, collects no data, and does not access files outside your vault.*

## 开发

```bash
npm ci
npm run build
npm run lint
```

## 许可

MIT。模板在编写时参考了 [doocs/md](https://github.com/doocs/md) 与 [wechat-design-html](https://github.com/brucecbi/wechat-design-html) 的排版思路，详见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。

本项目与腾讯、微信及 Obsidian 官方无关联。
