# When2meet 成员筛选工具（When2meet Filter）

一个保留 When2meet 原生视觉风格的轻量级网页工具。只需粘贴任意 When2meet 活动链接或事件 ID，就可以**自由勾选一个或多个成员**，实时查看他们之间的共同空闲时间。

> **在线体验（GitHub Pages）：** https://vvvharry.github.io/when2meet-filter/  
> 支持直接通过 URL 分享指定活动，例如：`https://vvvharry.github.io/when2meet-filter/?40392392-6nVrE`

---

## 为什么做这个工具？

When2meet 很适合快速收集大家的时间，但原生页面在成员较多时有一个明显痛点：**只能看到所有人叠加后的结果，无法只看某几个人（例如核心成员或某一组人）的共同空闲时间**。

这个工具在不改动任何 When2meet 原数据的前提下，帮你把“筛选成员”补上了：

- 还原 When2meet 原版绿色热力图与黑白顶部导航风格，零学习成本。
- 无需登录、无需安装插件、不存储任何个人隐私数据。

## 主要功能

- **多选成员筛选**：左侧成员列表支持勾选 / 取消勾选任意成员，也可一键 `All` / `None`。
- **单人快速查看**：点击成员右侧的 `only` 按钮，立即只看该成员的空闲时段。
- **动态热力图重算**：颜色深浅与 `min/max` 图例会根据当前已选人数实时重新计算。
- **悬停 & 点击固定查看名单**：鼠标移到日历格子上即可在左侧查看该时段 `Available` / `Unavailable` 的具体成员；点击格子可固定显示，再次点击取消。
- **自动识别粘贴链接**：支持完整链接（`https://www.when2meet.com/?40392392-6nVrE`）、简写（`?40392392-6nVrE`）或纯事件 ID（`40392392-6nVrE`）。
- **时区切换**：支持切换常用时区（默认读取活动或浏览器时区），网格日期与时间自动重排。
- **兼容按周循环活动**：同时支持“具体日期（Specific Dates）”和“每周固定星期（Days of the week）”两种活动类型。
- **可分享 URL**：加载活动后会自动更新地址栏查询参数（保留站点子路径），复制地址即可分享给他人。

## 工作原理

本项目采用 **Node.js + 浏览器共用的零依赖解析器**（`public/parser.js`）：

1. **GitHub Pages 纯静态模式**  
   部署在 `*.github.io` 等纯静态环境时，浏览器无法直接请求 `when2meet.com`（受 CORS 跨域策略限制）。前端会自动通过公共 CORS 代理（优先使用 `proxy.cors.dev`）获取活动 HTML，再由浏览器端的 `When2meetParser` 直接解析 `TimeOfSlot`、`PeopleNames`、`PeopleIDs`、`AvailableAtSlot` 等字段并渲染日历。  
   当某个公共代理不可用或超时时，会自动切换下一个备用代理。

2. **本地 Node.js 服务模式**  
   本地运行 `npm start` 时，前端优先请求本地后端接口 `/api/when2meet`，由 Node.js 服务端直接抓取并解析 When2meet 页面，速度更快且不依赖第三方 CORS 代理。如果接口不可用，也会自动回退到浏览器端代理模式。

## 本地运行与测试

需要 Node.js >= 18，**无需安装任何第三方依赖**。

```bash
# 启动本地服务（默认 http://localhost:3000）
npm start

# 运行解析器单元测试
npm test
```

## GitHub Pages 部署说明

本项目的静态页面位于 `public/` 目录下，因此不能直接用默认的“Deploy from a branch (`main` / `/root`)”方式部署。仓库已内置 GitHub Actions 工作流 [`.github/workflows/pages.yml`](.github/workflows/pages.yml)：

1. 推送代码到 `main` 分支。
2. 打开仓库的 **Settings → Pages → Build and deployment**。
3. 将 **Source** 设为 **GitHub Actions**。
4. 等待 Actions 中的 `Deploy to GitHub Pages` 运行完成，即可通过 `https://vvvharry.github.io/when2meet-filter/` 访问。

## 项目结构

```text
.
├── .github/workflows/pages.yml   # GitHub Pages 自动部署工作流（发布 public/）
├── public/                       # 纯静态前端文件
│   ├── index.html                # 页面结构
│   ├── style.css                 # 原生风格样式表
│   ├── parser.js                 # When2meet HTML 解析器（浏览器与 Node 共用）
│   └── app.js                    # 筛选交互、网格渲染与请求/代理逻辑
├── api/when2meet.js              # 可选的后端代理接口（本地 Node 使用）
├── lib/parse-when2meet.js        # 导出 public/parser.js 供 Node 引用
├── server.js                     # 本地无依赖 HTTP 开发服务器
├── test/parse.test.js            # 解析器单元测试
└── package.json
```

## 注意事项

- When2meet 公共活动链接中的信息本身就是公开可见的；本工具仅做**只读**展示与筛选，不会修改任何活动数据。
- 在 GitHub Pages 静态模式下，数据拉取依赖公共 CORS 代理，偶发较慢或失败时可点击右上角 `Refresh` 重试。

## License

MIT
