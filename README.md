# 密匣 Mixia

个人账号与自部署服务管理工具。按平台查账号，按项目记录部署地址、登录信息和维护备注。支持搜索、快捷复制、可选 TOTP、到期提醒、批量导入导出和深浅色外观。

**每个实例只供一个人使用。** 想与朋友分享，请分享本仓库，让每个人独立部署。一个实例共用一套主密码、数据库和解锁会话，另一设备解锁会替换当前会话。请勿将已使用的项目目录、数据库或导出包发给他人。

## 快速开始

### Windows 桌面版

**[下载密匣 Windows x64 单文件版](https://github.com/qcq14119/mixia/releases/latest/download/Mixia-Windows-x64.exe)** · [版本说明与校验文件](https://github.com/qcq14119/mixia/releases/latest)

适用于 Windows 10 / 11 x64（使用系统自带的 .NET Framework 4.7.2 或更高版本）。只下载 EXE 即可，无需安装 Node.js、npm 或数据库，也无需管理员权限。

1. 双击新版 EXE 在独立窗口中使用。内置界面使用 [Microsoft Edge WebView2 运行时](https://developer.microsoft.com/microsoft-edge/webview2/)，若系统缺少运行时，可临时改用浏览器。首次使用设置主密码，旧库沿用原密码。
2. 最小化保留任务栏图标，点 × 隐藏到托盘。单击托盘或再开一次 EXE 唤回窗口。未锁定时保留页面。平台和服务链接在默认浏览器打开。没有开机自启。
3. 在托盘右键菜单选择「立即锁定」「自动锁定」或「退出」。默认无操作 30 分钟自动锁定，可调为 5、15、30、60 或 120 分钟。系统锁屏、挂起时也会锁定。退出时会关闭本地服务。
4. 升级或备份前，在桌面版解锁后点击「更多操作」→「打开数据目录」确认位置，再从托盘选择「退出」并备份整个目录。请勿分享已使用的项目目录、账号库或导出包。

#### 便携目录与更新

请把下载的 EXE 放在自己有写入权限、准备长期存放密匣的目录里。首次双击会在旁边创建并打开以下目录中的程序。若所在目录已经叫「密匣」，会直接使用该目录。首次启动成功后可移走外层下载文件，日常使用文件夹内的程序。

```text
密匣/
  密匣.exe         桌面程序
  data/            账号库 accounts.db 和数据库附属文件
  config/          窗口、锁定时间、WebView 数据和便携标记
  runtime/         自动解包的运行组件
  backup/          更新前保留的旧 EXE，不含账号库
```

- 「更多操作」→「设置」→「创建桌面快捷方式」会指向当前程序。需要移动时先从托盘退出，整目录一起移动，再重新创建快捷方式。请勿删除 `config/portable-v1`，也不要把用过的目录发给别人。
- 「检查更新」手动访问本仓库 GitHub Releases。确认后下载新版 EXE 与校验文件，核对 SHA-256 和版本后替换当前程序，重启生效。程序备份不能恢复账号数据，升级前请单独备份 `data/`。
- 旧版升级请先备份并退出旧版。首次运行会检查旧版登记的路径和默认位置 `%LOCALAPPDATA%\Mixia\data\accounts.db`。若检测到目录外的旧库且本地无库，会先询问是否复制。原库保留，两份不再同步。旧库仍在使用或有未写回的数据时请先正常打开并退出旧版，再运行目录内的程序。
- EXE 只监听本机回环地址，默认端口为 17331。端口被占用时会尝试其他空闲端口。没有 WebView2 时可在浏览器中使用，桌面专属操作需在桌面窗口执行。

#### Windows 版共用账号库

在源码目录创建 `release/`，将同一份发行文件放在 `release/Mixia-Windows-x64.exe`。桌面版会直接以项目根目录为便携目录。原有的 `data/accounts.db` 留在原位，无需再导入，也不会嵌套创建「密匣」文件夹。

- 新版「启动.bat」和上述 EXE 可轮流使用项目库。切换前在托盘选择「退出」或在 BAT 窗口按 Ctrl+C。点 × 只会隐藏桌面窗口。两者的解锁状态、封面和外观偏好分别保存。
- 首次切换如检测到两份不同的库，请先退出程序，分别备份并确认哪份最新。要使用项目库，可在项目根目录运行 `node scripts/windows/vault.cjs project` 登记位置。该操作不移动或合并文件。已有便携标记时，默认按项目相对路径找库，缺库会停止启动。
- 源码启动器显式设置的 `DB_PATH` 优先。开发模式、直接运行 `npm start`、Linux 和 Docker 不使用 Windows 共享配置。请勿用多个进程同时写入同一库。
- 桌面更新只替换运行中的 EXE，`git pull` 只更新源码。两种启动方式需要分别更新到同一发行版本。可在桌面「设置」核对正式版本号和 Git 提交标识。

此版本没有代码签名。请从本仓库的 Releases 下载。可在下载目录打开 PowerShell，运行 `Get-FileHash .\Mixia-Windows-x64.exe -Algorithm SHA256`，与同版本发布页的 SHA-256 核对。

### 从源码运行或部署

[下载源码 ZIP](https://github.com/qcq14119/mixia/archive/refs/heads/main.zip) 并完整解压，或运行以下命令。

```sh
git clone https://github.com/qcq14119/mixia.git
cd mixia
```

#### Windows 和 Linux 源码版

安装 [Node.js 24 LTS](https://nodejs.org/) 及其附带的 npm。首次启动需要联网下载依赖。如果当前平台没有可用的 SQLite 原生预编译包，请准备 Python 和 C++ 编译环境，或使用下方的 Docker 方式。

- Windows 双击 `启动.bat`，保留启动窗口。可为该文件建立快捷方式，并用 `ico/dt.ico` 设置快捷方式图标。
- Linux 在项目根目录运行 `sh start.sh`。使用普通用户权限即可。
- 两个平台也都可以在项目根目录执行 `npm run launch`。首次运行自动安装依赖并构建，之后按文件变化重新构建。

浏览器打开 [http://localhost:7330](http://localhost:7330)。首次使用时设置主密码，旧库沿用原主密码。按 Ctrl+C 停止服务。

使用 Git 克隆时，源码目录不含打包好的 EXE。更新网页版前，先停止服务并备份数据，在无本地改动的项目根目录执行 `git pull --ff-only`，再用原来的 BAT 或 SH 启动。源码更新不会改变独立下载的 EXE。需要自行构建桌面版时见下方「构建 Windows 发行文件」。

#### 主密码

主密码不限制最少位数或字符组合，不能留空或只填空白。建议使用独立的长口令并妥善保存。密匣不会保存主密码，忘记后无法恢复加密内容。早期版本的解锁页会拦截不足 4 位的密码，共用账号库时请同步升级各个启动端。

在「更多操作」→「设置」→「修改主密码」中输入当前主密码和两次新主密码。确认后重新加密当前库中的账号凭据、平台网址及头像、项目服务信息，成功后自动锁定。如有记录无法解密，整次操作回滚。改密前请先备份，并在完成后重新备份。此前的数据库备份仍需当时的主密码，已有加密导出的独立密码不受影响。

#### Linux 服务器与 Docker Compose

推荐使用 Docker Engine 28 或更高版本及 Compose v2。进入源码目录后执行

```sh
docker compose up -d --build
docker compose ps
```

默认只发布到服务器的 `127.0.0.1:7330`。**无需向公网开放 7330 端口。** 在自己的电脑上运行下面的命令，将 `user@server` 换成 SSH 登录目标。隧道保持连接时，在本机浏览器访问 [http://localhost:17330](http://localhost:17330) 完成初始化并使用。端口选择也适用于远程原生启动。

```sh
ssh -N -L 127.0.0.1:17330:127.0.0.1:7330 user@server
```

- 重启用 `docker compose restart`，停止用 `docker compose down`。在同一个目录运行这些命令，Compose 默认按项目名区分卷。
- SQLite 保存在命名卷 `vault` 的 `/app/data`。**不要使用 `docker compose down -v`，它会删除卷。** 本机启动和 Compose 默认各有独立的数据库。
- 升级前先按下文备份。拉取新代码后再次执行 `docker compose up -d --build`。修改宿主机端口可用 `MIXIA_PORT=7340 docker compose up -d`，相应调整隧道目标端口。
- 可选 HTTPS 域名访问。先通过 SSH 完成初始化，在可信反向代理上启用 HTTPS、访问控制和请求限速。设置 `PUBLIC_ORIGIN=https://vault.example.com` 后重新创建容器，域名替换为实际站点，不带路径或尾斜杠。反向代理需保留原始 Host，代理整个站点到本机 7330，拒绝非预期域名，禁止缓存与记录请求正文、Authorization 等敏感内容。域名入口不允许初始化。请勿直接公开开发服务器或容器内部端口。
- 服务端在解锁期间持有密钥并处理明文。仅使用自己信任的主机和代理。此个人项目未经独立安全审计。

## 从旧版升级

- 首次启动后端会自动在事务中将旧库升级至 v8，已有账号的项目关联会自动保留。原凭证、平台和备注保留。不会自动分析或改写备注中的网址。
- 在「所有项目」新建项目，可只保存网址，不添加账号。项目可分别记录正式站、后台、预览环境等入口。在「所有平台」编辑共享的平台网址。仅支持 HTTP 和 HTTPS，省略协议时使用 HTTPS。
- 在「所有账号」点多选，勾选旧账号，再点「关联项目」。每个账号属于一个平台，可同时关联多个项目。删除项目只清除该项目的关联，保留账号及其他关联。删除平台仍可选择迁移或连同账号删除。
- 平台网址、账号凭证和项目服务详情（包括服务备注）采用现有密钥加密存储。项目名、平台名、用途、收藏、状态、来源、到期日、关联编号和平台账号备注为明文。请勿在这些字段放置敏感内容。网址建议使用稳定入口，避免带登录票据的临时链接。
- 页面封面、外观和折叠偏好保存在当前浏览器，随站点数据清理而移除。网址、项目及账号保存在本机数据库。封面不加密，请勿使用隐私图片。

## 项目与服务

- 平台按账号计数，项目按服务计数。可以为一台服务器建立项目，再把控制面板、部署工具和各个应用分别记为服务。原有项目网址会直接显示为服务，无需重新录入。
- 在「服务目录」打开某项服务，点「编辑服务」填写类型、部署位置、维护备注和一组可选的独立账密。修改其他信息时留空密码会保留原密码。每个项目最多保存 100 项服务。
- 在「关联平台账号」中选择「关联已有账号」，可以按平台筛选、搜索并勾选多个账号。已有其他项目关联的账号也可选。多选后点「解除关联」只解除当前项目。也可在编辑账号时一次勾选多个项目。服务独立账密与平台账号互不更新，即使使用了相同的用户名。
- 「所有项目」在宽屏显示前两个服务，点击「+N」可检索完整列表。手机上点「服务」。账号详情里的关联项目行可展开搜索服务，点击项目名可进入服务目录。
- 删除项目会同时删除其服务和独立账密，保留关联的平台账号。补充服务详情后请避免用旧版程序编辑该项目，旧版本可能只保留网址。

## 技术栈

- 前端：React + Vite + TypeScript + Tailwind CSS
- 后端：Node.js + Express + TypeScript
- 数据库：SQLite（`better-sqlite3`，单文件）
- 加密：Node 内置 `crypto`（scrypt 派生密钥 + AES-256-GCM）
- TOTP：`otplib`

## 主要功能

- 所有账号、个人收藏、即将到期（含今天至第七天）与已过期。默认根据平台名称分类，在筛选菜单可改为按平台分组并单独折叠，或按更新时间、到期日、账号名称排序。
- Ctrl + K 聚焦当前页面搜索框。可搜索账号、用途、备注、平台、项目、网址、来源、状态、手机号和辅助邮箱。筛选还可只看未关联项目的账号。
- 点击账号打开右侧详情，查看、复制、收藏、编辑或删除。密钥和备用码在「恢复信息与密钥」。2FA 选填，已配置的账号可在详情查看并复制动态码。
- 新建或编辑项目时可以设置到期日，留空或清空日期即为不限期。项目到期前 7 天内及过期后会在项目区提示，不会禁用服务、删除记录或改变账号到期日。
- 在账号列表顶部导入账号，在更多操作中切换外观或导出。导入时可以统一指定项目。平台管理保留调序、头像设置、迁移功能。在「更多操作」中选择「更换封面」，或将鼠标移到封面上点击右上角的图片图标。选取或拖入一张 8 MB 以内的 JPG、PNG、WebP 或 AVIF 图片。拖动选区、拉动边角或使用缩放滑杆取景，可用方向键微调。预览后点「应用封面」，账号、项目和平台等所有页面共用同一张封面，恢复默认也对所有页面生效。升级后优先沿用「所有账号」的封面，其次是「所有项目」「所有平台」或其他已设置的页面。原图和选区仅保存在本机当前浏览器或桌面端，可随时重新裁剪。

## 目录结构

```
密匣/
├─ package.json      # 根目录启动、构建与测试命令
├─ data/             # SQLite 文件存放处（已被 .gitignore 忽略）
├─ local-tests/      # 可选的本地测试材料，不进 Git 和 Docker 构建上下文
├─ server/           # Express 后端
│  └─ src/
│     ├─ routes/projects.ts # 项目和服务管理
│     ├─ index.ts          # 入口：同源 API、静态资源、请求来源校验和错误处理
│     ├─ db.ts             # SQLite 连接、建表 / 迁移
│     ├─ crypto.ts         # scrypt 派生密钥 + AES-256-GCM + verifier 校验
│     ├─ totp.ts           # otplib 动态码、base32 密钥识别
│     ├─ session.ts        # 内存会话（token + 密钥）、超时自动锁定
│     ├─ middleware.ts     # requireUnlock 鉴权中间件
│     ├─ accounts-util.ts  # 账号字段加 / 解密、行映射、搜索匹配
│     ├─ import-parser.ts  # `----` 分隔文本解析
│     └─ routes/           # auth / platforms / accounts / importer / exporter
└─ web/              # React 前端
   └─ src/
      ├─ App.tsx            # 顶层：解锁判定、布局、弹窗编排
      ├─ api.ts             # fetch 封装、token 管理、401 自动锁定
      ├─ types.ts / utils.ts / Toast.tsx
      ├─ vault/             # 账号库、导航、项目与平台、详情、封面、外观
      └─ components/        # 解锁、账号表单、平台管理、导入导出、动态码
```

## 开发和构建

在项目根目录使用 Node.js 24。依赖根据各目录的锁文件执行 `npm ci`，会重建对应的 node_modules。开发时使用独立的临时数据库，避免影响日常账号。

```sh
npm run install:all
npm run build
npm test
```

- `npm start` 使用已编译的文件，默认由一个进程提供页面和 API，地址为 `http://localhost:7330`。
- `npm run dev` 启动 Vite 和后端开发进程，默认端口分别为 7330 和 7331。Linux 可执行 `DB_PATH=:memory: npm run dev`，PowerShell 可先执行 `$env:DB_PATH=':memory:'` 再运行 `npm run dev`，关闭该终端后环境设置失效。
- `npm test` 使用内存或临时测试库。不要在测试、截图、日志和反馈中使用真实密码或密钥。

| 环境变量 | 作用 | 默认值 |
|---|---|---|
| `PORT` | 原生正式服务端口 | 7330 |
| `HOST` | npm start 监听地址，本地启动器固定为回环地址 | 127.0.0.1 |
| `DB_PATH` | 数据库路径，建议传绝对路径 | 项目根目录下 data/accounts.db，Windows 本机启动器见共用账号库说明 |
| `PUBLIC_ORIGIN` | 额外允许的 HTTPS 站点 | 空 |
| `LOCK_TIMEOUT_MIN` | 自动锁定分钟数 | 30 |
| `MIXIA_PORT` | Compose 宿主机本地端口 | 7330 |

### 构建 Windows 发行文件

在 Windows x64 上使用 Git、Node.js 24 x64、Windows PowerShell 5.1 和 .NET Framework 自带的 C# 编译器。正式打包前请统一根目录、前后端和桌面启动器的版本号，提交更改并保持工作区干净，再执行 `npm run package:win`。构建器从同一 Git 提交提取桌面启动器、前后端和测试，在独立目录中安装锁定依赖、构建并运行测试。正式版只构建一次，本地验证和发布使用同一份 EXE 和 SHA-256 文件。开发预览可先暂存待测文件，再执行 `powershell -NoProfile -File scripts/windows/build.ps1 -Preview`，输出标有「本地预览」和暂存树标识的 `Mixia-preview.exe`，不用于发布。运行时来自 [Node.js 官方 v24.24.0 发行目录](https://nodejs.org/dist/v24.24.0/)，下载后核对固定 SHA-256。Windows 构建同时校验微软 WebView2 SDK 1.0.3650.58，并打包其运行库加载器、托管组件及许可文件。输出在 `release/`，只分发 EXE 和对应的校验文件。

## API 速览

除认证类外，所有接口都需在请求头带 `Authorization: Bearer <token>`（解锁后由后端下发）。

| 分组 | Method & Path | 用途 |
|---|---|---|
| 认证 | `GET /api/status` | 初始化 / 解锁状态、剩余锁定时间 |
| 认证 | `POST /api/setup` | 首次设置主密码并解锁 |
| 认证 | `POST /api/unlock` | 校验主密码、建立会话 |
| 认证 | `POST /api/change-password` | 已解锁时校验当前主密码并重新加密，完成后注销会话 |
| 认证 | `POST /api/lock` | 锁定、清除内存密钥 |
| 项目 | GET /api/projects、POST /api/projects | 列表、新建，包含 name 和 links |
| 项目 | PUT /api/projects/:id、DELETE /api/projects/:id | 修改、删除时带上当前 revision，修改时保留已有服务的 index |
| 服务 | PATCH /api/projects/:id/services | 携带 revision、index 和 service，新增用 null 下标，删除用 remove 替代 service |
| 服务 | GET /api/projects/:id/services/:index/password?revision=… | 解锁后查看或复制单项密码，项目列表仅返回是否有密码 |
| 账号 | PATCH /api/accounts/:id/favorite | 设置收藏 |
| 账号 | POST /api/accounts/bulk-project | ids 数组配合 project_id，action 为 add 添加、remove 单独解除、replace 替换（兼容旧版，默认），replace 配合 null 清空 |
| 平台 | `GET /api/platforms` | 平台列表（含账号计数） |
| 平台 | `POST /api/platforms` | 新增平台 |
| 平台 | `PUT /api/platforms/:id` | 改名 / 更换头像 / 排序 / 修改网址 |
| 平台 | `POST /api/platforms/reorder` | 批量调序 |
| 平台 | `DELETE /api/platforms/:id` | 删除（可迁移 / 连带删除账号） |
| 账号 | `GET /api/accounts` | 列表 + 搜索（`q`）+ 筛选（`status` / `platform`） |
| 账号 | `GET /api/accounts/statuses` | 已出现的状态值（前端补全用） |
| 账号 | `GET /api/accounts/:id` | 单条详情（解密） |
| 账号 | `POST /api/accounts/totp-preview` | 临时试算动态码（不入库） |
| 账号 | `GET /api/accounts/:id/totp` | 实时 TOTP 动态码 |
| 账号 | `POST /api/accounts` | 新增账号 |
| 账号 | `PUT /api/accounts/:id` | 修改账号（含改所属平台） |
| 账号 | `DELETE /api/accounts/:id` | 删除单条 |
| 账号 | `POST /api/accounts/bulk-delete` | 批量删除（事务） |
| 导入 | `POST /api/import/preview` | 解析 `----` 文本返回逐行映射 |
| 导入 | `POST /api/import/commit` | 校正后的行批量加密入库 |
| 导出 | `POST /api/export` | 导出 txt / json / csv，可加密为 `.enc` |
| 导出 | `POST /api/export/decrypt` | 用导出密码解开 `.enc` 包 |

## 数据模型

SQLite v8 使用 account_projects 记录账号与项目的多对多关系。projects 存储名称、可选到期日 expires_at（毫秒时间戳）及加密的 links 数组，每项包括名称、网址和可选的服务详情。

**`platforms`**：`id`、`name`（唯一）、`color`（旧版兼容）、加密的 `avatar` 和 `url`、`sort_order`、`created_at`。列表接口额外返回计算列 `account_count`。

**`accounts`**：

| 字段 | 加密 | 说明 |
|---|---|---|
| `id` / `platform_id` | — | 主键 / 所属平台（外键，平台删除时连带） |
| `account` | 是 | 账号 |
| `password` | 是 | 密码 |
| `recovery_email` | 是 | 辅助邮箱 |
| `totp_secret` | 是 | 2FA 密钥 |
| `phone` | 是 | 手机号 |
| `backup_codes` | 是 | 备用验证码 |
| project_ids / purpose / favorite / expires_at | 否 | 关联项目列表、用途、收藏、到期日。关联存于 account_projects 表，API 中 project_id 为兼容字段 |
| `note` | 否 | 备注 / 用途（可搜索） |
| `status` | 否 | 状态（可筛选） |
| `source` | 否 | 来源 |
| `created_at` / `updated_at` | — | 时间戳（毫秒） |

加密字段在内存中解密后返回，附加 `platform_name` 与 `has_totp`（是否有 2FA）。

## 使用流程

1. 首次打开设置**主密码**（用于加密，不会保存，务必牢记）。
2. 左下角「管理平台」新增平台（如 Google、ChatGPT），可改名、换头像、调序。默认按平台名称或网址匹配内置头像，未匹配时显示名称首字。点击头像可以选择内置图标、上传或拖入不超过 5 MB 的 PNG、JPG、WebP、ICO 文件，也可以恢复默认。上传图片在浏览器中等比缩放为 128 × 128 的 PNG，保存后随平台存入数据库。
3. 在平台或账号列表顶部点「导入账号」，粘贴文本或拖入 TXT。单条添加可点「新增账号」。
4. 在「所有账号」分组浏览，或选中单个平台查看平铺列表；点开账号看详情、逐项复制；有 2FA 的账号显示实时 6 位码与倒计时。
5. 「多选」可批量删除或批量导出；「导出」支持当前所选 / 当前平台 / 全部，格式为 `----` txt、JSON、CSV，并可选加密打包。

### 导入格式

每行一条，同一批尽量使用相同的分隔符和列顺序。例如下面三种格式可以分别导入。

```
账号----密码----辅助邮箱----2FA密钥
账号----密码----辅助邮箱
账号----密码
```

- 浏览器会比较整批文本中出现的连续符号、分隔符长度和拆分后的列数。支持三条、四条或其他长度的横线、竖线、制表符等。分隔符只提供「自动识别」和「自定义」。单列账号名或邮箱可自动识别，特殊分隔符可自行输入，制表符可输入 `\t`。
- 核对实际识别的符号和列数。相邻的分隔符可能代表空列，也可能是更长的分隔符。无法确定时请指定实际分隔符。带引号的复杂 CSV 和跨行字段请先转换为普通分隔文本。
- 预览和核对时直接显示各列原文。默认前两列为账号、密码，第三、四列按内容识别辅助邮箱和 2FA 密钥，支持两者互换顺序。无法判断时可在表头指定字段。选中已分配的字段会交换两列的用途，不会重新切分原文。多余的列请选择「忽略此列」。
- 点「核对账号」后可逐行勾选和修改，异常行默认不勾选。确认平台和勾选数量后再导入。网页在浏览器本地预览，只有确认时才提交所选账号。

## 安全说明

- **主密码不入库**：用 `scrypt(主密码, salt)` 派生 32 字节密钥，仅解锁后存在内存中。`meta` 表保存 `salt` 和用于校验主密码的 `verifier` 等元数据。
- **遗忘主密码 = 无法恢复已加密数据**，请务必牢记或自行妥善备份。
- 解锁后默认 30 分钟无操作自动锁定，密钥从内存清除；可点侧栏锁形按钮手动锁定，验证码自动刷新不延长会话。
- 前端 token 存于内存 + `sessionStorage`，建议离开前手动锁定；任一请求遇到 401 会自动退回锁屏。
- 加密只在 `.db` 文件被拷走 / 误传时保护明文，不影响你正常查看和复制。

## 数据备份

平台账号、项目、服务及其独立账密都在 SQLite 数据库中。Windows 请先确认「打开数据目录」指向的位置。先停止应用，再将实际使用的整个 `data` 目录（含可能的 WAL 文件）复制到仓库外的安全位置。若设置了 DB_PATH，以实际路径为准。恢复前关闭应用，保留当前库副本并整套恢复备份，避免混用不同时刻的附属文件。

在 Linux 服务器上用 Docker Compose 备份时，在项目目录执行以下命令。每次写入用户目录下的新文件夹。

```sh
umask 077
backup="$HOME/mixia-backup-$(date +%Y%m%d-%H%M%S)"
mkdir -m 700 "$backup"
docker compose stop mixia
docker compose cp mixia:/app/data/. "$backup/"
docker compose start mixia
```

确认备份中有 accounts.db。恢复到新的空卷时先创建容器但不要启动，用 `docker compose cp` 将备份目录内容复制到 `mixia:/app/data/`，确保容器用户 node 对数据库和目录有读写权限，然后启动。不要并发运行多个进程写同一数据库。浏览器本地保存的封面和偏好不在数据库内。

## 导出文件安全提醒

原有导出格式保持兼容，只包含原平台账号字段。项目服务及其账密、网址、用途、收藏、平台头像及封面不包含在内。完整的业务数据备份请使用上面的数据库备份方式。

- **明文导出**（txt / JSON / CSV）包含真实密码、2FA 密钥等敏感信息，方便迁移到别处，但请妥善保管、用完即删，切勿随意上传或转发。
- **加密导出**会另设一个「导出密码」（可与主密码不同），打包为 `.enc` 文件，更适合长期备份；解开时需要该导出密码，本应用也可反向解密。
