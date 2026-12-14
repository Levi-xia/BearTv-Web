# 熊熊TV · BearTV Web

熊熊TV Web 是基于 Vue 3 的在线影视聚合播放器，支持多 CMS 资源搜索、
多线路播放、弹幕、本机与云端播放记录，以及多人实时同步观看。

Web 可以部署在 Cloudflare Pages、Vercel、NAS、Docker 或普通静态服务器。
配置统一后端地址后，可以连接 BearTV Server 使用账号、云端记录和一起看房间。

> 本项目不内置、不存储、不分发影视文件或播放源。播放地址由用户配置的第三方
> CMS 接口在运行时解析。请遵守当地法律法规并尊重版权。

## 界面

<table>
  <tr>
    <td width="33%"><img src="img/home.jpg" alt="熊熊TV Web 首页"><br><sub>首页 · 多源搜索与最近搜索</sub></td>
    <td width="33%"><img src="img/settings.jpg" alt="熊熊TV Web 设置页"><br><sub>设置 · 数据源、弹幕与播放选项</sub></td>
    <td width="33%"><img src="img/watch-room.jpg" alt="熊熊TV Web 一起看"><br><sub>一起看 · 实时进度、状态与聊天</sub></td>
  </tr>
</table>

## BearTV 生态

| 项目 | 定位 |
| --- | --- |
| [BearTV App](https://github.com/Levi-xia/BearTV-App) | Android TV、Android 手机/平板和 iOS/iPadOS 客户端 |
| [BearTV Web](https://github.com/Levi-xia/BearTv-Web) | 当前仓库。浏览器端影视搜索、播放、弹幕、播放记录和一起看 |
| [BearTV Server](https://github.com/Levi-xia/BearTV-Server) | 统一账号、云端播放记录和一起看房间后端 |

三个项目可以分别使用，也可以连接同一套 BearTV Server。客户端使用统一的 CMS
`sourceId` 标识资源，云端记录和本地游客记录保持隔离。

## 功能

### 搜索与内容

- 按片名并发搜索多个 CMS 资源站。
- 自动合并分页结果，单个资源站失败不会阻塞其他来源。
- 使用稳定的资源 `sourceId` 区分同名内容。
- 本地保存最近搜索记录。

### 播放

- 支持 HLS、M3U8、MP4 和 CMS 多线路播放。
- 支持选集、跨线路切换、跨源切换和自动下一集。
- 播放器支持倍速、断点续播、片头片尾跳过和网页全屏。
- 支持移动端手势操作、屏幕锁定和全屏覆盖状态栏。
- 自动探测在线视频清晰度并在结果卡片中显示。
- 播放进度只在播放器有效起播后写入，避免加载中退出覆盖已有记录。

### 弹幕

- 兼容 dandanplay 弹幕协议。
- 支持自动匹配、手动搜索、手动选择弹幕库和切换来源。
- 支持开关、字号、透明度、显示区域、速度和偏移配置。
- 提供弹幕省电模式，弹幕密集时自动抽稀并限制同屏数量。
- 弹幕 Host 和 Token 默认遮罩，可单独显示。

### 账号与播放记录

- 用户名和密码登录，会话默认保持 15 天。
- 未登录时使用浏览器本地播放记录。
- 登录后使用独立的云端播放记录，可手动选择是否合并本机游客记录。
- 播放中定时同步；暂停、拖动、切集和离开页面时立即提交。
- 登录期间定时拉取其他设备的进度，并保留明确的同步状态。
- 云端记录保留最近 30 天。

### 一起看

- 登录后可创建、分享和加入观看房间。
- 房主负责播放、暂停、进度、倍速和选集控制。
- 支持成员状态、延迟提示、手动同步、聊天、房主转移和离开房间。
- 房间最多 8 人，默认 24 小时到期。
- 使用一次性连接票据和 WebSocket 传输房间状态。

### 配置与访问控制

- 兼容 App `secrets.json` 配置格式。
- 支持环境变量或设置页链接导入配置。
- 设置页可以手动配置 CMS、弹幕 Host 和统一后端地址。
- Web 访问密码与 BearTV Server 账号密码相互独立。
- 保持各部署平台的 CMS 代理和密码校验能力。

## 技术栈

| 组件 | 技术 |
| --- | --- |
| 前端 | Vue 3、Pinia、Vue Router、Vite、Tailwind CSS |
| 播放器 | ArtPlayer、hls.js |
| 云端能力 | BearTV Server HTTP API、WebSocket |
| Cloudflare | Pages、Pages Functions、`/proxy/*` 代理 |
| Vercel | Vite Build、API Function、Routing Rewrite |
| 自托管 | Docker、Nginx、Node 媒体代理 |

## 快速开始

需要 Node.js 20 或更高版本及 npm。

```bash
npm ci
cp .env.example .env.local
npm run dev
```

浏览器访问 `http://localhost:5173`。

`.env.local`示例：

```dotenv
PASSWORD=本地访问密码
BEARTV_API_URL=http://localhost:8787
PUBLIC_WEB_URL=http://localhost:5173

CMS_SITES_JSON=[{"id":"demo","name":"示例资源","api":"https://cms.example.com/api.php/provide/vod"}]
DEFAULT_SELECTED_JSON=["demo"]

DANMAKU_BASE_URL=https://danmaku.example.com
DANMAKU_TOKEN=弹幕Token
DANMAKU_NAME=默认弹幕源
```

所有配置键直接使用无 `VITE_` 前缀的名称。未配置后端时仍可搜索和播放，登录、
云端记录和一起看功能需要可访问的 BearTV Server。

## 配置

| 字段 | 用途 |
| --- | --- |
| `PASSWORD` | Web 页面和媒体代理的共享访问密码 |
| `BEARTV_API_URL` | BearTV Server 的完整 HTTP(S) origin |
| `PUBLIC_WEB_URL` | 生成房间邀请链接时使用的公网 Web origin |
| `CMS_SITES_JSON` | CMS 资源数组，或其 JSON 字符串 |
| `DEFAULT_SELECTED_JSON` | 默认启用的 CMS `sourceId` 数组 |
| `DANMAKU_BASE_URL` | dandanplay 兼容弹幕服务地址 |
| `DANMAKU_TOKEN` | 弹幕服务 Token |
| `DANMAKU_NAME` | 弹幕源显示名称 |

CMS 数据格式：

```json
[
  {
    "id": "demo",
    "name": "示例资源",
    "api": "https://cms.example.com/api.php/provide/vod",
    "detail": "",
    "headers": {
      "Referer": "https://cms.example.com/"
    }
  }
]
```

`id` 必须唯一，并与其他客户端保持一致。`DANMAKU_BASE_URL`和`DANMAKU_TOKEN`
需要同时填写。

设置页也可以从链接导入配置。链接支持 App 使用的单元素 Base64 JSON 数组，
也支持直接返回配置 JSON 对象：

```json
["eyJ..."]
```

导入内容只保存在当前浏览器。TMDB、IPTV 等 Web 未使用的字段会被忽略。
这些配置最终会发送到浏览器，不能用于保存只能由服务器持有的机密。

## 构建

Cloudflare Pages 或普通静态部署：

```bash
npm run build
```

输出目录为 `dist/`。

需要在构建时写入站点密码并注入运行时配置：

```bash
npm run build:server
```

本地预览构建结果：

```bash
npm run preview
```

## 部署

### Cloudflare Pages

```text
Build command: npm run build
Build output directory: dist
```

在 Pages 项目 Production 环境变量中配置上一节的环境字段。Pages Functions 会自动
处理页面配置注入、站点密码和 `/proxy/*` 媒体代理。

### Vercel

项目使用根目录的 `vercel.json`。配置与 Cloudflare Pages相同的环境变量即可。
Vercel 通过 API Function 处理媒体代理，账号 HTTP 和房间 WebSocket 由浏览器直接
连接 BearTV Server。

### Docker / NAS

```bash
docker build --build-arg PASSWORD='站点密码' -t beartv .
docker run -d --name beartv -p 80:80 \
  -e PASSWORD='站点密码' \
  -e BEARTV_API_URL='https://api.example.com' \
  -e PUBLIC_WEB_URL='https://watch.example.com' \
  beartv
```

容器内由 Nginx 提供静态页面，Node 进程处理媒体代理。CMS、弹幕和后端地址也可以
通过运行时环境变量提供。

### 统一后端

BearTV Server 必须允许 Web 最终域名发起 HTTP CORS 和 WebSocket 连接。部署方需按
Server 的 Origin 配置规则允许实际使用的域名。邀请链接在不同 Web 部署地址之间
可以互相粘贴加入，但各客户端必须配置相同的 CMS `sourceId`。

## 项目结构

```text
src/                       Vue 页面、状态、播放器、账号、同步与房间客户端
functions/                 Cloudflare Pages Functions、配置注入和媒体代理
api/                       Vercel API Function
dev/                       本地 Vite 代理
docker/                    Docker、Nginx 和启动脚本
scripts/                   构建注入、运行时配置和独立代理
public/                    PWA 图标、Manifest 和运行时配置
img/                       README 界面截图
tests/                     配置、账号、播放器、代理和房间测试
```

## 验证

```bash
npm test
```

测试覆盖配置解析、会话隔离、云端记录同步、房间连接、代理鉴权、播放器控制和
多平台运行时配置。

## 许可证

本项目采用 [GNU Affero General Public License v3.0](LICENSE)，SPDX 标识为
`AGPL-3.0-only`。

- 可以自由使用、修改和分发本项目及其衍生作品。
- 分发修改版本时，必须继续使用 AGPL-3.0，并按许可证要求提供对应源码。
- 如果修改后的程序通过网络向用户提供服务，必须按 AGPL-3.0 第 13 条向这些用户
  提供对应源码。
- AGPL-3.0 是 OSI 认可的开源许可证。

## 声明

本项目仅提供影音浏览、搜索、播放器、弹幕、下载、访问控制、账号同步和一起看等
Web 客户端能力，不提供影视内容、CMS 资源、直播源或服务器内容，也不提供破解、
绕过 DRM 或其他版权保护的功能。

第三方 CMS、接口、配置和播放内容由部署者或使用者自行选择，并自行承担相应责任。
部署者还应确保所使用的域名、资源接口、代理服务、账号、日志和存储符合当地法律
及第三方服务条款。

Web 访问密码与 BearTV Server 账号密码相互独立，部署者应妥善保管相关配置。房间
邀请链接包含加入房间所需的凭据，仅应发送给可信成员，不应公开传播。
