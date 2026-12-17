# ERMM「文档浏览」功能模块 — 功能需求提示词

> 用途：可直接交给 AI 复刻、改造或验收该模块。  
> 建立日期：2026-12-13  
> 适用系统：ERMM 财务模组管理系统（Node.js 18 + Express + MySQL 8 + 原生 JS 前端）

---

## 角色

你是 ERMM 财务模组管理系统（Node.js 18 + Express + MySQL 8 + 原生 JS 前端）的开发工程师。
代码注释、界面文案使用简体中文，需同时兼容繁体中文与英文三语。

## 任务

新增「文档浏览」功能模块：按文件类型分组列出服务器目录中的文档，点击后在新标签页打开预览。
该模块为管理员专属功能，非管理员完全不可用。

---

## 一、功能需求

### 1. 目录来源

- 默认读取项目内建 `docs` 目录，且递归包含全部子目录。
- 提供「选择目录」功能，可切换到服务器本机其他任意目录。
- 切换后的目录只读取当前层文件（不递归），避免扫描整个磁盘。
- 提供「回到 docs」按钮，切回内建目录。
- 页面需显示当前正在浏览的目录路径。

### 2. 支持的文件格式（大小写不敏感）

- `.html`、`.md`、`.pdf`、`.ppt`、`.pptx`
- 其他扩展名一律忽略，不出现在清单，也不可读取。

### 3. 清单分组展示（固定四组，双栏排版）

- HTML（.html）
- Markdown（.md）
- PowerPoint（.ppt / .pptx）
- PDF（.pdf）

每组显示文件数量；每条记录显示文件名、相对路径、文件大小、修改日期。
顶部显示当前目录、文件总数，以及「选择目录」「重新扫描」按钮。

### 4. 打开方式

- 点击清单任意文件，在浏览器新标签页打开。
- HTML 显示原始网页效果。
- Markdown 由服务端转换为 HTML 后显示（标题、表格、代码块、引用）。
- PDF 直接内嵌预览。
- PPT/PPTX 先由服务端转换为 PDF，再内嵌预览，转换期间显示「正在转换」提示。
- 预览页右上角提供「返回」按钮，点击后关闭当前页面。

### 5. 目录选择窗口

- 列出本机可用磁盘（Windows 取 C: 至 Z: 中实际存在的）。
- 提供路径输入框，可输入或粘贴目录路径，回车或点「前往」跳转。
- 列出当前目录的子目录，支持逐层进入与「上一级」返回。
- 「使用此目录」确认后按该目录重新加载清单；「取消」关闭窗口。

---

## 二、权限要求（强制，最高优先级）

1. 唯一判定条件：`cams_xuser.admin = 'Yes'`。
2. 权限矩阵 `cams_module_permission` 中 `docsBrowser` 配置为：
   `allow_general = 0`、`allow_operator = 0`、`allow_admin = 1`。
3. 必须同时实现三层拦截，任一层缺失都视为不合格：
   - **菜单层**：导航项标记 `data-admin-only="true"`，非管理员不显示。
   - **前端路由层**：`Auth.canAccess(moduleCode)` 遇到管理员专属模块直接返回 `false`，
     非管理员即使手动输入页面标识也无法进入。
   - **页面层**：非管理员进入页面时显示「仅限管理员使用」，不加载任何文件清单。
   - **API 层**：`moduleGuard` 维护 `ADMIN_ONLY_MODULES` 名单，命中后只认 `admin='Yes'`，
     非管理员返回 `403`，错误码 `MODULE_DENIED`，提示「此功能模組僅限管理員使用」。
4. 不允许仅依赖权限矩阵实现该限制：即使矩阵被误改为开放给一般或操作员，非管理员仍必须被拒绝。

---

## 三、后端接口

统一挂载前缀 `/api/docs-browser`，需在登录中间件与模块守卫之后。

### GET /api/docs-browser/list?dir=

说明：分组文件清单。`dir` 为空表示内建 `docs`（递归）；有值表示指定目录（仅当前层）。

返回：

```json
{
  "success": true,
  "data": {
    "root": "docs 或目录绝对路径",
    "dir": "自定义目录绝对路径，内建 docs 时为空字符串",
    "is_docs": true,
    "html": [],
    "md": [],
    "ppt": [],
    "pdf": [],
    "total": 45
  }
}
```

文件项结构：`{ name, path, type, size, modified_time }`

### GET /api/docs-browser/dirs?dir=

说明：目录导航。`dir` 为空时只返回磁盘列表。

返回：

```json
{
  "success": true,
  "data": {
    "dir": "E:\\finance",
    "parent": "E:\\",
    "dirs": [{ "name": "docs", "path": "E:\\finance\\docs" }],
    "drives": ["C:\\", "D:\\", "E:\\"]
  }
}
```

### GET /api/docs-browser/content?path=&dir=

说明：读取 HTML/Markdown 文本，Markdown 转为完整 HTML 页面。

返回：`{ success, data: { name, path, type, html } }`

### GET /api/docs-browser/file?path=&dir=

说明：输出 PDF 二进制；PPT/PPTX 先转 PDF。

响应头：`Content-Type: application/pdf`，转换时附 `X-Preview-Converted: 1`。

### 错误约定

| 情况 | 状态码 | 提示 |
|---|---|---|
| 目录不存在或不可访问 | 404 | 目录不存在或无法访问 |
| 文件不存在或扩展名不允许 | 404 | 文件不存在或格式不允许 |
| 二进制接口读取文本类型 | 400 | 二进制文档请使用文件预览接口 |

---

## 四、安全要求

1. 所有读取必须做路径安全校验：
   - 拒绝包含空字符的路径。
   - 以所选目录为基准解析绝对路径，解析结果必须仍位于该目录内。
   - 使用 `realpath` 复核真实路径，防止符号链接跳出目录。
   - 目标必须是已存在的普通文件。
2. 扩展名白名单校验必须发生在读取文件之前。
3. 禁止写入、修改、删除被浏览目录中的任何文件。
4. 转换产物只能写入系统临时目录，不得污染 `docs` 或项目目录。
5. 预览页不得把 JWT 放在 URL 中；由同源页面从 `localStorage` 读取令牌并携带 `Authorization` 头请求接口。

---

## 五、技术约束

1. Markdown 渲染复用项目已内置的 `public/vendor/marked.min.js`，不新增依赖。
2. PowerPoint 转换调用 LibreOffice：
   - 优先读取环境变量 `SOFFICE_PATH`；
   - Windows 默认 `C:\Program Files\LibreOffice\program\soffice.exe`，其他平台默认 `soffice`；
   - 使用 `--headless` 与独立 `UserInstallation` 配置目录，避免并发冲突；
   - 转换结果按「文件绝对路径 + 大小 + 修改时间」计算哈希缓存到系统临时目录，重复预览不重复转换。
3. PDF 预览使用非 sandbox 的 `iframe` 承载 Blob URL。
4. 新增脚本需在 `public/index.html` 中引入，并更新版本号参数避免浏览器缓存。
5. 新增模块权限需通过幂等 SQL 迁移写入，可重复执行。

---

## 六、涉及文件

### 后端

| 文件 | 职责 |
|---|---|
| `routes/docsBrowser.js` | 扫描、目录导航、内容读取、格式转换 |
| `middleware/moduleGuard.js` | API 前缀映射与管理员专属名单 |
| `app.js` | 挂载 `/api/docs-browser` |

### 前端

| 文件 | 职责 |
|---|---|
| `public/js/pages/docsBrowser.js` | 清单页、目录选择窗口 |
| `public/docViewer.html` | 新标签页预览器与返回按钮 |
| `public/js/app.js` | `canAccess` 管理员专属判断 |
| `public/index.html` | 导航项与脚本引入 |
| `public/js/i18n.js` | 三语文案 |

### 迁移

| 文件 | 职责 |
|---|---|
| `migrations/065_docs_browser_module.sql` | 写入 `docsBrowser` 权限行（一般 0／操作员 0／管理员 1） |

---

## 七、验收标准

1. 管理员登录后可在「系统文件」分组看到「文档浏览」，内建 `docs` 显示 45 个文件：
   HTML 11、Markdown 26、PowerPoint 5、PDF 3。
2. 点击 HTML：新标签页渲染网页内容，非 JSON、非空白。
3. 点击 Markdown：新标签页显示已渲染的标题与表格。
4. 点击 PDF：内嵌 PDF 正常显示。
5. 点击 PPTX：转换后内嵌 PDF 正常显示，页面标注已转 PDF。
6. 预览页右上角「返回」可关闭页面。
7. 选择 `E:\finance` 后清单切换为该目录当前层文件，「回到 docs」可恢复原有 45 个文件。
8. 一般用户与操作员：菜单不可见；直接调用任一 `/api/docs-browser` 接口返回 403；
   手动进入页面显示「仅限管理员使用」。
9. 使用 `..\app.js` 做路径穿越、使用 `package.json` 做扩展名测试，均被 404 拒绝。
10. 不存在的目录返回 404「目录不存在或无法访问」。
