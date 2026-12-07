# Agenda Studio · 头马会议议程制作工具

用浏览器编辑头马会议议程，自动排定时间、预览 A4 版式，并离线导出 PDF。项目使用原生 HTML、CSS 和 JavaScript，无运行时依赖。

**在线 Demo：[打开 Agenda Studio](https://jccc95.github.io/toastmasters-agenda-studio/)**

## 功能

- 编辑会议信息、环节、分组、负责人和时长
- 自动顺延议程时间并显示跨日安排
- 预览 A4 竖版议程，长议程自动分页
- 上传俱乐部 Logo 与二维码，并在本地生成 PDF
- 在当前浏览器保存草稿，支持 JSON 备份和恢复

## 本地使用

需要 Python 3 和 Node.js（仅用于构建和测试）。在项目目录启动静态服务：

```sh
npm start
```

打开 <http://127.0.0.1:5188/agenda-studio/>。也可构建独立 HTML 后直接打开：

```sh
npm run build
open dist/index.html
```

## 部署到 GitHub Pages

仓库包含 GitHub Actions 工作流。将 `main` 推送到 GitHub 后，在仓库 **Settings → Pages → Build and deployment → Source** 选择 **GitHub Actions**。工作流会构建 `dist/index.html` 并发布到 GitHub Pages。

## 隐私

议程草稿和导出都在浏览器本地处理，不会由本工具上传。公开部署前，请勿把含个人信息的会议 JSON/HTML、PDF、二维码或俱乐部内部素材提交到仓库。

## 素材

`assets/toastmasters-logo@2x.png` 是随项目提供的示例 Logo，供预览与测试使用；此商标图片不属于本仓库的 MIT 代码许可证范围。会员二维码、会议投票二维码及会议导出图片不包含在公开仓库中。
