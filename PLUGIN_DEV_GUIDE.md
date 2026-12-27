# 聚视 TV 插件开发规范（Plugin API v1）

> 本文档可直接发给 AI 编程工具（Cursor / Claude / ChatGPT 等）生成插件。
> 文末有「给 AI 的提示词模板」，复制后填入目标站点信息即可。
>
> **版本**：与聚视 TV v1.2.9 引擎对应。第 5 节声明式语法（sections 透传、filters
> 对象值与可选段、复合 episode id、列表选项、回退链、probe 探活、player_aaaa
> 原生解析、steps 两段式、heading 切分、groupBy 分组、镜像 mirrors 等）已全部实现，
> 文档只写已实现能力；真实限制集中列在 5.11。插件用到新语法时把
> `manifest.minAppVersion` 设为 `"1.2.9"`。

---

## 1. 插件类型与选型决策树（先选型，再写代码）

| 类型 | 适用场景 | 形态 |
|---|---|---|
| `cms` | 站点提供苹果 CMS（MacCMS）标准采集接口 | 只需源配置 JSON，无代码；多数情况连文件都不用，导入网址即可 |
| `json` | 静态 HTML 站、结构规整的 JSON 接口站 | 声明式规则 JSON 单文件，无代码 |
| `js` | 签名/加密/动态令牌/复杂逆向 | JavaScript 单文件，沙箱运行 |

### 决策树（按顺序判断，命中即停）

```
1. 站点有标准 CMS 采集接口吗？
   （/api.php/provide/vod/、/vod/list 等 MacCMS 标准接口能返回分类+列表+详情）
   └─ 是 → CMS 型。不要写任何插件文件，应用里导入网址自动探测（见第 4 节）。
           只有接口需要特殊请求头/Cookie 时才附一份源配置 JSON。
2. 不是 CMS：页面是静态 HTML（服务端直出，curl 抓回来就有分类/列表/选集），
   或有结构规整、无签名的 JSON 接口吗？
   └─ 是 → 声明式 JSON 单文件插件（第 5 节）。用 CSS 选择器提取分类树（含二级）、
           首页板块 sections、列表/详情/选集/搜索/播放页，全部写在规则里。
3. 只有出现以下情况才用 JS（第 6 节）：
   - 请求要签名/加密（如南瓜电影 HMAC 签名头、令牌从首页下发再算签名）；
   - 动态令牌流程：先取 token/验证码/登录态，再拼后续请求，且无法用声明式 steps 表达；
   - 播放地址要解密、拼装多段响应、探活选线等复杂逆向逻辑；
   - 页面是 SPA，HTML 里没有数据、接口又带签名。
```

### 为什么静态站优先声明式 JSON，而不是 JS

- **更安全**：声明式只有选择器和 URL 模板，没有可执行代码，宿主不用跑沙箱、不用担心插件偷偷发请求；权限面就是域名白名单本身。
- **可审计**：一个 JSON 文件摊开就是全部逻辑，用户/AI/维护者一眼能看清它抓哪个站、提取什么字段；JS 插件要逐行读代码才知道它干了什么。
- **易维护**：站点改版通常只是 class 名或 URL 段变了，改一行选择器即可；JS 版要在解析函数里改正则、改分支。
- **AI 生成更稳**：给 AI 一段真实页面 HTML + 本规范第 5 节，它生成选择器规则的成功率远高于生成一整套带状态的 JS 解析代码；规则错了也容易定位是哪条选择器。
- **宿主统一修复**：去重、防重复页、相对 URL 补全、player_aaaa 解码这类共性问题，宿主在声明式引擎里修一次，所有 JSON 插件同时受益；JS 插件每个都要各自改一遍（历史上每个 JS 插件都复制了一份 guardRepeatPage 就是例子）。

反过来，JS 的自由度只在真需要计算（签名、加密、令牌流程）时才值得付出审计和维护成本。**能用 cms 不用 json，能用 json 不用 js**，这条顺序不要倒。

## 2. 插件形态：全部单文件

- **CMS 源**：没有文件，直接在应用里导入网址即可（见第 4 节）。
- **JSON 插件**：一个 `.json` 文件，Manifest 内嵌在顶层 `manifest` 字段，规则同文件。
- **JS 插件**：一个 `.js` 文件，Manifest 写在文件头注释块里：

```js
/* @plugin
{
  "id": "com.example.mysource",
  "name": "示例源",
  "version": "1.0.0",
  "apiVersion": 1,
  "type": "js",
  "author": "your-name",
  "iconUrl": "https://example.com/icon.png",
  "updateUrl": "https://example.com/my-source.js",
  "permissions": { "domains": ["example.com", "*.example.com"], "cookie": true, "storage": true },
  "config": [ { "key": "baseUrl", "label": "站点地址", "type": "text", "default": "https://example.com" } ]
}
*/
// 插件代码从这里开始，导出 init/home/category/detail/search/play
```

宿主导入时先解析文件头 Manifest 展示权限，用户确认后才执行代码。没有文件头 Manifest 的 JS 按无权限处理并要求用户手动确认域名，不推荐。
更新就是下载新版单文件覆盖，`updateUrl` 指向单文件原始地址即可（GitHub raw、Gist、任意静态托管）。

### Manifest 字段（JSON 插件内嵌、JS 插件文件头，共用同一结构）

```json
{
  "id": "com.example.mysource",
  "name": "示例源",
  "version": "1.0.0",
  "apiVersion": 1,
  "type": "js",
  "author": "your-name",
  "description": "一句话说明",
  "minAppVersion": "1.2.9",
  "baseUrl": "https://example.com",
  "mirrors": ["https://www.example.com"],
  "updateUrl": "https://example.com/my-source.json",
  "permissions": {
    "domains": ["example.com", "*.example.com", "cdn.example.net"],
    "cookie": true,
    "storage": true
  },
  "config": [
    { "key": "baseUrl", "label": "站点地址", "type": "text", "default": "https://example.com" },
    { "key": "token", "label": "Token（可选）", "type": "password", "default": "" }
  ]
}
```

规则：
- `id` 全局唯一，反域名风格；同一 id 更新覆盖旧版。同站点的 JSON 版与 JS 版共用同一 `id`（是同一源的两种实现，安装其一覆盖另一），仓库里靠文件名区分（`nbyy.json` / `nbyy.js`）。
- `permissions.domains` 是网络白名单，插件所有请求（含播放直链域名）必须在内，支持 `*.` 通配子域。未声明域名请求会被宿主拦截。播放 CDN 域名会轮换的站点，把实测见过的 CDN 域名都声明上。
- `config` 定义用户可填项，TV 设置页自动生成表单，值通过 `init(cfg)` 传入（JSON 插件里可用 `{cfg.键名}` 引用，`baseUrl` 特殊：用户填了就覆盖顶层 `baseUrl`）。
- `baseUrl`（manifest 内，JS 插件用）：主站地址。JSON 插件的主站地址写顶层 `baseUrl`（见 5.1），manifest 里可省略。
- `mirrors`：镜像站地址列表（完整 baseUrl，如 `https://www.example.com`）。主站请求或取链失败时宿主依次切换镜像重试整个操作，成功后粘性保持该镜像（后续请求直接走镜像）；全部失败抛最后一个错误。**前提**：镜像与主站同构（同路径、同页面结构、同 id 体系），且镜像域名必须同时声明进 `permissions.domains`。用户在设置里手动改了 `baseUrl` 配置时不自动切镜像（尊重用户指定地址）。三类插件的切换方式见第 12 节。

## 3. 统一数据模型（所有插件输出）

```jsonc
// Category 分类（一级 + children 二级 + filters 筛选维度）
{ "id": "movie", "name": "电影",
  "children": [ { "id": "movie&showtype=dong-zuo", "name": "动作" } ],
  "filters": { "地区": ["大陆", "香港"], "年份": ["2026", "2025"] } }

// VodItem 列表项
{
  "id": "12345",              // 源内唯一，字符串
  "title": "示例影片",
  "poster": "https://.../p.jpg",
  "year": "2026", "area": "中国大陆", "type": "电影",
  "remarks": "HD",            // 或 "更新至第12集"
  "score": "8.5"
}

// HomeResult 首页（home 返回）：分类 + 推荐 + 站点真实板块
{ "categories": [ /* Category[] */ ],
  "items": [ /* VodItem[] 推荐，可空 */ ],
  "sections": [ { "name": "热门电影", "items": [ /* VodItem[] */ ] } ] }

// VodDetail 详情（含线路与选集）
{
  "item": { /* VodItem */ },
  "director": "张三", "actors": "李四,王五", "intro": "简介…",
  "lines": [
    { "name": "线路一", "episodes": [
      { "name": "第1集", "id": "https://.../1.m3u8" },
      { "name": "第2集", "id": "ep2-token-abc" }
    ]}
  ]
}

// PlayInfo 播放信息（play 返回）
{
  "url": "https://cdn.example.net/v/1.m3u8",
  "format": "hls",                       // hls|hls-enc|dash|mp4|flv，可省略自动嗅探；hls-enc=enc! 加密清单（见 5.7）
  "headers": { "Referer": "https://example.com/", "User-Agent": "..." },
  "cookies": "session=abc; uid=123",     // 可选，只发给直链同域
  "subtitles": [ { "name": "中文", "url": "https://.../zh.srt", "lang": "zh" } ],
  "danmakuUrl": "https://.../danmaku.xml",
  "expiresAt": 1767225600000             // 直链过期时间戳(ms)，可选；过期宿主自动重新调 play
}

// PageResult 分页结果（category/search 返回）
{ "items": [ /* VodItem[] */ ], "page": 1, "pageCount": 20, "total": 400 }
```

约定：
- Episode 的 `id` 是不透明字符串：可以是直链 URL、播放页路径，也可以是需要 play 再解析的 token（如 `影片id|集slug`）。宿主只透传，不解析。
- Category 的 `id` 同样不透明：可以把拼 URL 需要的片段编码进 id（如子分类 id 写成 `movie&showtype=dong-zuo`、`/show/{catId}` 型站写成 `20/class/原创`），category 的 URL 模板只做一次替换。这是声明式插件表达「一级+二级共用一个 URL 模板」的标准做法，见 5.3。
- `filters` 的键是维度名（地区/年份/语言/类型/排序），值是可选值列表；UI 自带「全部」，列表里不要再放「全部」。值可以是字符串，也可以是对象 `{"name":"大陆","value":"cn"}`（UI 显示 name、传参用 value，排序维度同理：`{"name":"按人气排序","value":"click"}`）。用户选中的筛选以 `{维度名: 参数值}` 传给 category（宿主已做显示名→参数值映射，JS 插件收到的就是参数值），未选的维度不传（不是传空字符串，也不是传「全部」）。
- `pageCount=0` 表示总页数未知，宿主靠「某页返回空 items」判断翻完；知道总页数就如实填，宿主到页即停。

## 4. CMS 源（type=cms）：导入网址直接用，无需写任何文件

在应用「添加源」里粘贴网址即可，任意形态都行：

- 站点首页：`https://example.com`
- 采集接口：`https://example.com/api.php/provide/vod/`
- 分类接口：`https://example.com/vod/list`

宿主自动探测候选接口（`/api.php/provide/vod/?ac=list`、`/api.php/provide/vod/at/json/?ac=list`、`/vod/list`、`/api/vod/list`、`/provide/vod/?ac=list`），校验响应后选定可用接口并记住；接口失效时自动重新探测。源名称、图标自动取站点标题与 favicon。

**详细分类**：宿主优先从 `/vod/list`（及 MacCMS 响应的 `class` 字段）读取完整分类树——父子层级、子类，以及地区/年份/语言/类型等筛选维度，分类页呈现二级分类 + 筛选栏。

底层按 MacCMS V10 标准请求：
`ac=list&t=&pg=` 分类列表、`ac=detail&ids=` 详情、`ac=detail&wd=&pg=` 搜索；
`vod_play_from`/`vod_play_url` 的 `$$$`、`#`、`$` 分隔规则自动解析。

仅当站点需要特殊请求头/Cookie 时，才用可选的源配置 JSON（扫码导入文本即可）：

```json
{
  "type": "cms",
  "name": "某CMS源",
  "url": "https://example.com",
  "headers": { "User-Agent": "Mozilla/5.0 ..." },
  "cookie": "",
  "mirrors": ["https://mirror.example.com/api.php/provide/vod/"]
}
```

`mirrors` 是备用采集接口地址列表（镜像站同构接口的完整 apiUrl）：主接口请求失败时宿主依次切换备用接口重试，成功后粘性保持。

注意：很多站前端是 MacCMS 模板但采集接口关闭（`api.php/provide/vod` 返回 404）。这类站不是 CMS 型，按静态 HTML 站走声明式 JSON（第 5 节），不要硬套 CMS。

## 5. 声明式 JSON 插件（type=json）

一个 `.json` 文件 = Manifest + 顶层配置 + `requests` 五个请求定义（home/category/search/detail/play）。每个请求定义 = URL 模板 + 可选 method/headers/body + `extract` 提取规则。宿主发请求、按规则提取、映射成第 3 节统一模型，插件本身没有任何代码。

完整静态站示例见 5.10（泥巴影院真实结构）与示例文件 `json-plugin.example.json`；JSON 接口站把选择器换成 JSONPath 即可，骨架相同。

> 本节语法自 v1.2.9 起全部由引擎实现，可直接使用；用到本节语法的插件把
> `manifest.minAppVersion` 设为 `"1.2.9"`。引擎真实限制见 5.11，生成插件前先看。

### 5.1 顶层结构

```json
{
  "manifest": { "...": "同第 2 节，type=json" },
  "baseUrl": "https://www.nbyy.cc",
  "headers": { "User-Agent": "...", "Referer": "https://www.nbyy.cc/" },
  "requests": {
    "home":     { "url": "/", "extract": { "categories": "...", "items": "...", "sections": "..." } },
    "category": { "url": "/filter.html?channel={catId}&page={page}", "extract": { "items": "..." } },
    "search":   { "url": "/search.html?keyword={keyword}&page={page}", "extract": { "items": "..." } },
    "detail":   { "url": "/detail/{id}.html", "extract": { "item": "...", "lines": "..." } },
    "play":     { "url": "/d0vod/{episodeId}", "extract": { "url": "$.aps[0].pd" } }
  }
}
```

- `baseUrl`：相对 URL 的基准。请求 URL 以 `/` 开头按站点根拼，相对路径按 `baseUrl/` 拼，绝对 URL 原样用。用户在设置里改了 `baseUrl` 配置则以用户值为准（站点换域名时不用发新版插件）。
- `headers`：插件默认请求头，所有请求都带；单个请求可用自己的 `headers` 覆盖同名头。静态站通常至少给 `User-Agent`（桌面 UA，很多站对 TV UA 返回移动版或验证页）和 `Referer`（站点首页）。
- `requests.home` 可省略（无首页推荐时宿主给空首页）；`play` 可省略（episode id 本身就是直链时宿主直接播，见 5.7）。category/search/detail 必需，缺了宿主报错并指明缺哪个。
- 请求定义可选字段：`method`（默认 GET）、`body`（POST 表单/JSON，支持模板变量）、`headers`、`steps`（两段式，见 5.7/5.8）、`extra`（多请求合并，见 5.11 G10）。
- 顶层可选字段：`cookie`（固定 Cookie 串，自动注入每个请求，请求级 headers 显式给 `Cookie` 时不覆盖；用户配置的 `cookie` 项同理，见 5.9）。镜像声明写 `manifest.mirrors`（见第 2 节）。

### 5.2 提取器语法

`extract` 里每个键对应统一模型的一个字段，值是提取规格，三种形态：

```jsonc
"title": "css:h1@text"                                  // 单值：提取器字符串
"items": { "list": "css:li.qy-mod-li",                  // 列表：list 选容器，fields 逐项提取
           "fields": { "id": "...", "title": "..." } }
"categories": [ { "id": "movie", "name": "电影", ... } ] // 字面量：原样作为结果（写死分类树用，见 5.3）
```

单值提取器前缀决定类型：

| 前缀 | 含义 | 例 |
|---|---|---|
| `$.` | JSONPath（响应是 JSON 时） | `$.data.list[*].name`、`$.aps[0].pd`、`$..url` |
| `css:` | CSS 选择器（jsoup 语法），`@text` 取文本、`@html` 取内部 HTML、`@attr:属性名` 取属性 | `css:.title@text`、`css:img@attr:data-original` |
| `re:` | 正则，取第 1 捕获组；在列表项内对该项 HTML 求值，在顶层对整页求值 | `re:/detail/(\d+)\.html` |
| `attr:` / `text` | 列表项自身属性/文本（fields 内） | `attr:href`、`attr:slug` |
| 无前缀 | 字面量 | `"hls"`、`"泥巴影院"` |

注意：
- `css:` 单值选择器匹配到**多个**元素时结果是数组，映射到字符串字段会变空。单值字段的选择器必须保证只命中一个（如标题用 `css:h1@text` 而不是会命中多处的 `css:.title@text`），或用 `re:` 取首个匹配。
- 列表项内 `css:` 是相对该项容器选后代；选容器本身用 `attr:`/`text`。
- 海报懒加载：真实地址常在 `data-original`/`data-src`，`src` 是占位图。优先选 data 属性；站内有占位图+真图双 img 时用 `:not(#占位图id)` 排除。
- 相对海报地址用 `| absUrl` 按 baseUrl 补全（相对/协议相对/根路径都行，绝对地址原样）；不要写死域名 `prefix`，站点换域名或切镜像时 absUrl 自动跟随当前站。

管道变换（`提取器 | 变换 | 变换`，空格+竖线+空格分隔）：

| 变换 | 作用 |
|---|---|
| `trim` | 去首尾空白 |
| `replace(旧,新)` | 字面替换（只按第一个逗号分参，新值可含逗号） |
| `split(分隔符,下标)` | 切分取段，下标可为负（-1 为最后一段）；从 href 抠 id 的标准写法：`attr:href \| split(/,-1) \| split(.,0)` |
| `join(分隔符)` | 数组拼字符串 |
| `urlEncode` / `urlDecode` | URL 编解码 |
| `base64Decode` / `base64Encode` | Base64 编解码（解码失败原样返回） |
| `prefix(s)` / `suffix(s)` | 加前后缀 |
| `default(s)` | 结果为空时用 s |
| `absUrl` | 相对地址按当前站 baseUrl 补全 |
| `re(正则)` | 对当前值再做正则捕获（第 1 捕获组），如 `attr:href \| re(/detail/(\d+)/)` |
| `replaceRe(正则,替换)` | 正则替换（清标题后缀、去标签等），替换串可用 `$1`；只按第一个逗号分参，正则内避免裸逗号 |

**回退链**：`提取器A || 提取器B` 取第一个非空结果，用于海报 data-original/src 双写、标题多候选等场景。两侧各自可带管道。注意切分按括号深度 0 处的 `||`，正则里含 `||` 时用括号组包住（如 `re:(a||b)`）。

模板变量（URL、body、headers 值里可用）：`{catId} {page} {id} {keyword} {episodeId}`、筛选维度 `{地区}` 等、`{cfg.键名}` 用户配置。编码规则：`{keyword}` 全 URL 编码；其余变量只编码非 ASCII 与空格（中文分类值进 URL 路径自动编码，catId 里的 `&showtype=`、路径 `/`、复合 id 的 `|` 等结构字符保留）；`{变量|raw}` 不编码（JSON body 需要原文时用）。未提供的变量保留字面量 `{变量}`（方便发现配置错误），带 `default()` 时用默认值：`{地区|default()}`、`{排序|default(3)}`（位置段 URL 空占位用，见 5.3 毒舌形态）。
模板变量可带管道变换：`{episodeId|split(|,0)}`、`{episodeId|replace(|,-)}`（括号内的 `|` 不作分隔）。fields 的字面量与变换参数可引用请求变量（可带管道）：`"id": "attr:slug | prefix({id}|)"`（把影片 id 拼进 episode id，见 5.6）、`"poster": "/nnimg/{id|split(/,-1)}.jpg | absUrl"`。

### 5.3 分类树：categories 一级 + children 二级 + filters

三种写法，按站点情况选：

**① 字面量写死（静态站最常用）**：分类表从站内导航/筛选页抄录后写进 home 的 extract。`children` 的 id 把拼 URL 的片段编码进去，category 只用一个模板：

```json
"categories": [
  { "id": "movie", "name": "电影",
    "filters": { "地区": ["大陆","香港","台湾"], "年份": ["2026","2025"] },
    "children": [ { "id": "movie&showtype=dong-zuo", "name": "动作" },
                  { "id": "movie&showtype=xi-ju", "name": "喜剧" } ] }
]
```
配 `"category": { "url": "/filter.html?channel={catId}[&region={地区}][&year={年份}]&page={page}" }`：
一级 id `movie` → `channel=movie`；二级 id 自带 `&showtype=` → `channel=movie&showtype=dong-zuo`。路径型站点同理：子分类 id 写 `20/class/原创`，模板 `/show/{catId}/page/{page}.html` 一级二级都通；位置段型（如 `/show/{id}-{class}-{area}-...-{page}.html`）子分类 id 写 `1-剧情`、一级 id 写 `1-` 占位对齐段数。

**② 选择器提取**：导航本身就是分类树时，从首页 HTML 提取（容器内嵌套 children）：

```json
"categories": { "list": "css:.nav > li", "fields": {
  "id": "css:a@attr:href | split(/,-1) | split(.,0)",
  "name": "css:a@text",
  "children": { "list": "css:.sub a", "fields": {
    "id": "attr:href | split(/,-1) | split(.,0)", "name": "text" } } } }
```

**③ JSON 接口**：`$.data.types[*]` 同理，children 嵌套 `$.children[*]`。

filters 规则：
- 每个一级/二级分类可带自己的 `filters`（各频道筛选表不同时分别写）。只给一级、二级不带时，UI 在二级行下显示一级筛选表，传参映射同样查一级（宿主已适配，见第 12 节）；各频道表不同就逐个一级抄录。
- 显示名与参数值不同时（地区显示「大陆」、参数 `region=cn`）：值写对象 `{"name":"大陆","value":"cn"}`，UI 显示 name、传参用 value。排序维度同理（`按人气排序`→`ob=click`）。
- category URL 里引用筛选变量必须用**可选段** `[...]` 包裹：段内任一变量未选（未传/空/「全部」）时整段省略，选了才拼入。不要写裸 `{地区}`（未选时会把字面量发出去）。可选段不支持嵌套。
- 位置段 URL（如毒舌 `/show/{id}-{class}-{area}-{lang}-{year}-{by}-{page}.html`）不能用可选段（省略会错位），用 default 占位：`"/show/{catId}-{地区|default()}-{语言|default()}-{年份|default()}-{排序|default(3)}-{page}.html"`，子分类 id 编码前段（`1-剧情`、一级 `1-`）。

### 5.4 首页板块 sections

`extract.sections` 是板块列表，每块 `name` + `items`，items 提取规则与列表页共用一份：

```json
"sections": { "list": "css:.tl-layout", "fields": {
  "name": "css:.qy-mod-text@text",
  "items": { "list": "css:li.qy-mod-li", "fields": { "...": "同 items" } } } }
```

- 板块名照抄站内真实标题（热门电影/最近更新/连载中…），不要自己编「推荐」。
- 板块容器选择器要选「标题+条目」的共同祖先（Animoe `div.module`、韩剧达达 `div.box`、毒舌 `.section-box`、威视 `div.box-width` 都是这种结构）。标题与条目是兄弟节点、无共同容器时用标题切分模式：`{"heading":"css:h2.板块标题","items":{...}}`，引擎按标题在文档中的位置切分，条目归入最近的前置标题（泥巴 `h2.qy-mod-title .qy-mod-text`、努努 `h3` 即此模式；heading 模式仅适用于 HTML 响应）。
- home 的 `items`（推荐）通常就是首页全部条目或第一板块条目；条目很多时用列表选项 `"limit":60,"dedupeBy":"id"` 截断去重（见 5.5），sections 的 items 同理加 `"limit":24`，避免年份板块一次提取几百条拖慢首页。

### 5.5 列表与分页（category / search）

```json
"category": {
  "url": "/show/{catId}/page/{page}.html",
  "extract": { "items": { "list": "css:a.module-poster-item", "fields": {
                 "id": "attr:href | split(/,-1) | split(.,0)",
                 "title": "attr:title",
                 "poster": "css:img@attr:data-original",
                 "remarks": "css:.module-item-note@text",
                 "score": "css:.module-item-douban@text" } },
               "pageCount": "re:共(\\d+)页" } }
```

- `items` 容器选「一条影片一个容器」：卡片 div、li、或整卡 a 标签。fields 里 id/title 必填（缺任一的条目被宿主过滤），poster/remarks/score/year/area 按站内有无填。
- 分页 URL 三种常见形态：query 参数 `?page={page}`、路径段 `/page/{page}.html`、位置段 `-{page}.html`，模板里把 `{page}` 放对位置即可。多数站第一页带 `page=1` 也通，先实测再决定是否用可选段表达第一页无后缀。
- `pageCount` 能提取就提取（分页器总页数、接口 pagecount 字段），字符串数字也认（`re:共(\d+)页` 直接可用）。提取不到就不写（=0 未知），靠空页判断结束。
- **防重复页**：不少站越界页返回最后一页/第一页内容而不是空页。宿主统一防：分类新一页条目 id 全部已在已加载集合中时视为末页、停止翻页且不重复追加，插件不用自己防。站点一次列全无分页时用 `pageSlice` 本地切片（下条）或写死 `"pageCount": 1`。
- 列表选项（写在 list 规格旁）：`"limit":60` 截断、`"dedupeBy":"id"` 按字段去重、`"reverse":true` 倒序、`"reverseIfFirstMatches":"第\d+集"` 首项名称匹配正则时倒序（选集新集在前转正序）、`"pageSlice":60` 本地切片分页（站内一页列全时按 `{page}` 切，`pageCount` 由引擎按切片前总数补算）。执行顺序：去重 → 倒序 → 切片 → 截断。

### 5.6 详情与选集（detail）

```json
"detail": {
  "url": "/info/{id}.html",
  "extract": {
    "item": { "fields": { "title": "css:h1@text",
                          "poster": "css:.module-info-poster img@attr:data-original" } },
    "director": "re:导演:\\s*</em>[\\s\\S]*?content-paragraph\">([\\s\\S]*?)</span>",
    "actors":   "re:主演:\\s*</em>[\\s\\S]*?content-paragraph\">([\\s\\S]*?)</span>",
    "intro":    "re:简介:\\s*</em>[\\s\\S]*?content-paragraph\">([\\s\\S]*?)</span>",
    "lines": { "list": "css:.module-list", "fields": {
      "name": "Animoe",
      "episodes": { "list": "css:.module-play-list-content a", "fields": {
        "name": "text", "id": "attr:href" } } } } } }
```

- `item.id` 可不写，宿主用请求的 `{id}` 回填。title 优先 `h1`，没有就用 `<title>` 正则抠（如 `re:<title>《([^》]+)》`）。
- **多线路**：lines 的 list 选「一条线路一个容器」（播放面板/playlist 盒子），episodes 在容器内选集链接，episode id 存播放页路径，play 再解析（5.7）。线路名在容器内就提取，提取不到写站名常量（多条线路同名能用，只是标签不区分）；线路名在独立 tab 栏、与面板分开时用 `"names":"css:.tab-item@text"` 按下标配对覆盖；选集链接全平铺、靠 href 里的 sid 分组时用 `"groupBy":"/play/\\d+-(\\d+)-"` 分组（毒舌形态），组名可用 `names` 配对或 `"nameTemplate":"线路{group}"`。
- 单线路站：lines 容器选 `css:body`（整页一个容器），episodes 选集列表，如泥巴示例。
- episode id 需要拼影片 id 时（播放接口是 `/d0vod/{影片id}-{集slug}` 型）：`"id": "attr:slug | prefix({id}|)"`，play 模板 `{episodeId|replace(|,-)}` 还原（泥巴/努努即此形态）。
- 选集站内倒序（新集在前）用 `"reverseIfFirstMatches":"第\\d+集"` 或 `"reverse":true` 转正序方便连播。
- 详情页没有选集链接、只有「立即播放」时，episodes 就一条，id 存播放页路径。

### 5.7 播放提取（play）

四种形态，按站点选：

**① episode id 就是直链**（详情选集 href 直接是 m3u8/mp4）：省略 `requests.play`，宿主直接用 id 播，带插件默认 headers。

**② 播放页 HTML 里有直链**（MacCMS 前端最常见，`player_aaaa` 变量）：

```json
"play": { "url": "{episodeId}", "headers": { "Referer": "https://example.com/" },
  "extract": {
    "url": "re:(?s)player_aaaa.*?\"url\":\"([^\"]+)\" | replace(\\/,/) | base64Decode | urlDecode | split(*,0)",
    "format": "hls",
    "headers": { "Referer": "https://example.com/", "User-Agent": "..." } } }
```

**首选原生解析**：`"url": "playerAaaa"`，引擎解析 `player_aaaa` JSON、按 encrypt 字段分支解码（0 明文 / 1 百分号编码 / 2 Base64(百分号编码)），字幕后缀 `主链*语言^字幕名^字幕URL` 自动拆成 subtitles。上面那条正则管道是旧写法，新插件不要再用（明文直链带签名参数且含 `%XX` 时 urlDecode 可能改坏签名）。
没有 player_aaaa、页面直出 m3u8 时：`"url": "re:(https?://[^\"'\\\\ ]+\\.m3u8[^\"'\\\\ ]*)"` 取首个 m3u8。
回退数组：`"url": ["playerAaaa", "re:(https?://[^\"'\\\\ ]+\.m3u8[^\"'\\\\ ]*) | split(*,0)"]` 依次尝试取第一个非空（毒舌等部分线路有 player_aaaa、部分只有直出 m3u8 的站用这个）。extract 任一字段写字符串数组都是回退链语义。

**③ 播放接口返回 JSON**（泥巴 `/d0vod/{id}-{slug}` → `{aps:[{pd:直链}]}`、努努 `/_gp/{id}/{slug}` → `{video_plays:[{play_data:直链}]}`）：

```json
"play": { "url": "/d0vod/{episodeId}", "headers": { "X-Requested-With": "XMLHttpRequest" },
  "extract": { "url": "$.aps[0].pd", "format": "hls", "headers": { "Referer": "..." } } }
```

多条候选直链且部分失效时 `"url": "$.aps[*].pd", "probe": true`：引擎按域名白名单优先排序、并发探活（最多 6 条，HEAD 优先、拒 HEAD 时 Range GET 首字节，单条约 6 秒超时）选原序首个可用，全灭回退首条（泥巴/努努即此形态，实测能跳过 444 死链选到活链）。

**④ 两段式**（播放页里是 iframe/解析接口地址，要再请求一层；搜索要先取令牌同理）：`steps` 数组（最多 5 步），前一步 extract 的标量字段并入变量，后一步 URL/body/headers 可用 `{字段名}` 引用：

```json
"play": { "steps": [
  { "url": "{episodeId}", "extract": { "frame": "css:iframe@attr:src" } },
  { "url": "{frame}", "extract": { "url": "re:(https?://[^\"']+\\.m3u8[^\"']*)" } } ] }
```

play 的 extract 还可给 `format`、`headers`、`cookies`、`subtitles`、`expiresAt`，语义同 PlayInfo（第 3 节）。直链域名必须在 manifest 白名单内，否则播放被拦——生成插件时把实测到的 CDN 域名都写上。

**enc! 加密清单（v1.3.2，Animoe 实测）**：个别站的 m3u8 内容以 `enc!` 开头加密，
站点播放器（定制 hls.js）在浏览器内解密。插件不要自己解密（JS 沙箱拿到的是
文本、JSON 引擎也无字节处理），照常回直链并把 `format` 写成 `"hls-enc"`，
宿主 ExoPlayer 侧拦截 `.m3u8` 清单请求、按同一公开算法解密后喂播放器，
分片/key/字幕原样透传；该格式强制走 ExoPlayer 内核（mpv 解不了 enc 清单，
手动指定 mpv 时也会切 Exo 并说明）。分片 CDN 域名（如 Animoe 的
`*.music.126.net`）仍要写进 manifest 白名单。站点若轮换密钥，解密不出
`#EXTM3U` 时宿主保留原始响应走正常报错/换线兜底，不喂半截清单。

### 5.8 搜索（search）

```json
"search": { "url": "/search.html?keyword={keyword}&page={page}", "extract": { "items": "...同列表..." } }
```

- URL 模板：`{keyword}` 自动编码，`{page}` 同分类分页。站内搜索无分页就写死 `"pageCount": 1`，避免翻页重复。
- POST 搜索：`"method":"POST","body":"wd={keyword}&page={page}","headers":{"Content-Type":"application/x-www-form-urlencoded"}`。注意 body 里 `{keyword}` 同样被编码，JSON body 需要原文时用 `{keyword|raw}`。
- 搜索要令牌（先抓首页 hidden input 的 t 再拼搜索 URL，如毒舌）：用 5.7 的 steps 两段式，令牌变量记得 `|urlEncode`（令牌常含 `/`、`+`、`=`，不编码会校验失败）。
- **搜索页被验证拦截时先试 suggest 接口**：MacCMS 站搜索页常被 Cloudflare/系统安全验证拦截（实测威视、韩剧达达、Animoe 搜索页任何 UA/Referer/Accept 请求头组合都 403 或验证页——**不是请求头问题**，不要在请求头上反复试），但站内搜索框联想接口 `/index.php/ajax/suggest?mid=1&wd={keyword}&limit=100` 通常可直达，返回 JSON `{list:[{id,name,pic}],total}`。搜索改走 suggest：`items` 用 `$.list[*]` 提取 id/name/pic，`pageCount` 写死 1（该接口忽略 page 参数，limit 放大一次取完）。不要试图绕验证码；suggest 也不可用时如实让它报错并在 description 注明，分类浏览不受影响。

### 5.9 请求头与 Cookie（声明式）

- 顶层 `headers` 是插件默认头（UA/Referer），请求级 `headers` 覆盖同名头，play extract 的 `headers` 注入播放器（HLS 分片/key 同样携带）。合并优先级见第 7 节。
- headers 值可引用模板变量（如 `"Referer": "https://example.com/detail/{id}.html"`）。切镜像时 headers 里的主站 origin 自动替换为镜像 origin。
- Cookie：响应 Set-Cookie 自动进按源隔离的 Cookie Jar，同域请求自动带上，声明式插件不用管。需要固定 Cookie 时写顶层 `"cookie"` 字段或 headers 的 `Cookie` 字段；用户配置的 `cookie` 项同样自动注入。需要登录态的站用 manifest.config 让用户填，不要把账号密码写死在插件里。
- `permissions.cookie=true` 表示插件依赖 Cookie Jar，导入时展示给用户。

### 5.10 完整静态站示例：泥巴影院（真实结构）

泥巴影院 nbyy.cc：非 MacCMS（采集接口 404），分类 `/filter.html?channel=movie|tv|show|anime`、二级类型 `showtype`、地区 `region`、年份 `year`、搜索 `/search.html?keyword=&page=`、详情 `/detail/{id}.html` 选集 `#play_list_0 li[slug]`、播放接口 `/d0vod/{id}-{slug}` 返回 JSON 多线路直链。完整文件见示例包 `json-plugin.example.json`，骨架如下（分类表节选）：

```json
{
  "manifest": { "id": "cc.nbyy.mud", "name": "泥巴影院", "version": "1.0.0", "apiVersion": 1,
    "type": "json", "author": "JuTV",
    "permissions": { "domains": ["nbyy.cc", "*.nbyy.cc", "*.ffzy-plays50.com", "...CDN域名..."],
                     "cookie": true, "storage": false },
    "config": [ { "key": "baseUrl", "label": "站点地址", "type": "text", "default": "https://www.nbyy.cc" } ] },
  "baseUrl": "https://www.nbyy.cc",
  "headers": { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) ... Chrome/120 Safari/537.36",
               "Referer": "https://www.nbyy.cc/" },
  "requests": {
    "home": { "url": "/", "extract": {
      "categories": [
        { "id": "movie", "name": "电影",
          "filters": { "地区": [ {"name":"大陆","value":"cn"}, {"name":"香港","value":"hk"} ],
                       "年份": ["2026","2025","2024"] },
          "children": [ {"id":"movie&showtype=dong-zuo","name":"动作"},
                        {"id":"movie&showtype=xi-ju","name":"喜剧"} ] }
      ],
      "items":    { "list": "css:li.qy-mod-li", "fields": { "...": "见下" } },
      "sections": { "heading": "css:h2.qy-mod-title .qy-mod-text",
                    "items": { "list": "css:li.qy-mod-li", "limit": 24,
                               "fields": { "...": "同 items" } } }
    } },
    "category": { "url": "/filter.html?channel={catId}[&region={地区}][&year={年份}]&page={page}",
                  "extract": { "items": { "...": "同 items" } } },
    "search":   { "url": "/search.html?keyword={keyword}&page={page}",
                  "extract": { "items": { "...": "同 items" } } },
    "detail":   { "url": "/detail/{id}.html", "extract": {
      "item": { "fields": { "title": "re:<title>([^<]*?)\\s*-\\s*泥巴影院 | trim", "poster": "/imgs1/{id}.jpg | absUrl" } },
      "lines": { "list": "css:body", "fields": { "name": "泥巴影院",
        "episodes": { "list": "css:#play_list_0 li[slug]",
                      "fields": { "name": "css:a@text", "id": "attr:slug | prefix({id}|)" } } } } } },
    "play":     { "url": "/d0vod/{episodeId|replace(|,-)}",
                  "headers": { "X-Requested-With": "XMLHttpRequest" },
                  "extract": { "url": "$.aps[*].pd", "probe": true, "format": "hls",
                               "headers": { "Referer": "https://www.nbyy.cc/" } } }
  }
}
```

items 字段（首页/分类/搜索/板块共用）：
```json
{ "list": "css:li.qy-mod-li", "limit": 60, "dedupeBy": "id", "fields": {
  "id": "css:a.qy-mod-link@attr:href | split(/,-1) | split(.,0)",
  "title": "css:img@attr:alt | trim || css:.title-wrap .link-txt@text | trim",
  "poster": "css:img@attr:src | absUrl || re:background-image:\\s*url\\(([^)]+)\\) | absUrl",
  "score": "css:.label-score@text",
  "remarks": "css:.qy-mod-label@text | trim" } }
```
（泥巴海报首页是 img、列表页是 background-image，所以要回退链。泥巴/努努完整 JSON 版见插件仓库 `nbyy.json`/`nnyy.json`，已实测通过。）

### 5.11 引擎支持矩阵与真实限制（v1.2.9）

声明式引擎已支持：五请求执行（单步/steps 两段式/extra 多请求合并）、GET/POST、
请求级 headers 与模板变量、顶层 cookie、JSONPath/CSS/正则/字面量提取、嵌套 list
（children/sections/lines/episodes）、字面量分类树、管道变换与回退链、列表选项、
heading 切分、names 配对、groupBy 分组、player_aaaa 原生解析、probe 探活选线、
episode 直链省略 play、Cookie Jar 自动带、镜像 mirrors 自动切换。

原缺口清单 G1–G10 已全部补齐，对应写法见各小节：G1 sections 透传（5.4）、
G2 可选段+filters 对象值+变量编码（5.2/5.3）、G3 复合 episode id（5.6）、
G4 列表选项+防重复页+pageCount 字符串（5.5）、G5 回退链/absUrl/re/replaceRe（5.2）、
G6 probe+player_aaaa+url 回退数组（5.7）、G7 steps（5.7/5.8）、
G8 heading 切分/names/groupBy（5.4/5.6）、G9 headers 模板/cookie 字段（5.9）、
G10 home extra 多请求（下）。

**home extra 多请求**：分类树不在首页、要单独抓页时，home 定义加 `extra` 数组，
依次执行后只补主结果缺失/为空的键：

```json
"home": { "url": "/", "extract": { "items": { "...": "首页推荐" } },
  "extra": [ { "url": "/types", "extract": { "categories": { "...": "分类树" } } } ] }
```

**真实限制**（生成插件时避开，不要假设引擎能处理）：

- `css:` 单值选择器匹配多个元素时结果是数组，映射到字符串字段会变空。单值字段
  选择器必须保证只命中一个：用属性过滤（`img[title]`）、`:first-child`、更窄的
  容器限定，或改用 `re:` 取首个匹配。实测毒舌搜索条目有真图+占位图两个 img，
  `css:img@attr:title` 即因此变空，改 `.pic img:first-child` 才对。
- `replace`/`replaceRe` 只按第一个逗号分参：正则内避免裸逗号（如 `\d{1,3}`），
  改写成 `\d{1,3}` 的等价式或拆两步。
- 回退链按括号深度 0 处的 `||` 切分：正则内含 `||` 必须用括号组包住。
- 可选段 `[...]` 不支持嵌套；URL 里字面量方括号（如 IPv6 host）会被当可选段，
  这类站点不要用可选段。
- 未提供的模板变量保留字面量 `{变量}` 发出（方便定位配置错误）；筛选变量必须
  用可选段或 `default()` 兜底，不要裸写。
- `steps` 最多 5 步；前一步只有标量字段（字符串/数字）并入变量，列表/对象不传。
- `probe` 最多探 6 条候选；探活只判可达（HEAD/Range GET 首字节），不验内容
  是否加密、是否地区限制——直链内容加密（如 Animoe 的 enc! m3u8）或 CDN 地区
  封锁时探活通过也播不了，靠播放失败兜底链换线/换源（第 12 节）。
- `heading` 切分仅适用于 HTML 响应，items 必须是 CSS list 规格。
- 镜像 mirrors 前提是镜像与主站同构（同路径/同结构/同 id）；CDN 直链签名绑定
  域名的站，换镜像取链得到的新直链可用，但已取到的旧直链换域名拼不活。
- 声明式表达不了的：请求签名/加密、验证码、登录流程、播放地址解密。这类站
  按决策树用 JS（第 6 节），不要用选择器硬凑。

## 6. JS 插件（type=js）

只在第 1 节决策树第 3 步命中时用：签名/加密、动态令牌流程、播放地址解密/探活选线等复杂逆向（如南瓜电影）。静态 HTML 站不要用 JS 重写选择器能表达的提取——先看第 5 节声明式能不能表达（含 steps/probe/groupBy 等），确实表达不了（签名/加密/验证码/解密）才用 JS，并在 description 注明原因。

### 6.1 导出函数（全部必需，同步返回）

```js
function init(cfg) { /* cfg 为 manifest.config 用户填写值 + 全局设置 */ 
  return { name: "示例源" };
}
function home() {
  return { categories: [{id:"1",name:"电影"}], items: [ /* VodItem[] 推荐，可空数组 */ ] };
}
function category(catId, page, filters) {   // filters: {year:"2026", area:"中国大陆"}，可忽略
  return { items: [], page: page, pageCount: 1, total: 0 };
}
function detail(vodId) { return { item: {}, lines: [] }; }
function search(keyword, page) { return { items: [], page: page, pageCount: 1, total: 0 }; }
function play(episodeId) { return { url: "https://.../x.m3u8", headers: { Referer: "..." } }; }
```

### 6.2 宿主 API（沙箱内可用，其余一律不可用）

```js
// HTTP（同步，经宿主代理，受域名白名单约束）
var r = http.get(url, { headers: { "Referer": "..." }, timeout: 10000 });
var r2 = http.post(url, "a=1&b=2", { headers: { "Content-Type": "application/x-www-form-urlencoded" } });
// r = { status: 200, headers: {...}, body: "响应文本" }
// http.get 自动带上该源 Cookie Jar 中的同域 Cookie；响应 Set-Cookie 自动入 Jar。

// HTML 解析（Jsoup 桥接）
var doc = html.parse(r.body);
var els = doc.select(".vod-item");        // 返回元素数组
els[0].text(); els[0].attr("href"); els[0].html();
doc.selectFirst(".title").text();

// JSON 直接用语言内置 JSON.parse
// 加密工具
crypto.md5(str); crypto.sha1(str); crypto.sha256(str);
crypto.hmacSha256(key, str);
crypto.aesDecrypt(base64Cipher, key, iv);   // AES/CBC/PKCS5，返回明文
crypto.base64Encode(str); crypto.base64Decode(str);

// 插件私有存储（需 permissions.storage，限 1MB）
storage.set("token", "abc"); storage.get("token");

// 日志（进插件日志页）
log.info("msg"); log.warn("msg"); log.error("msg");

// 时间与编码
time.now();            // 毫秒时间戳
encodeURIComponent(s); // 语言内置
```

### 6.3 沙箱限制

- 无文件、无系统 API、无 `eval` 远程代码、无定时器长驻；单次调用超时 15 秒、内存 64MB。
- 所有网络请求域名必须在 `manifest.permissions.domains` 内，含播放直链域名（CDN 域名也要声明，可用 `*.` 通配）。
- 函数必须同步返回统一模型对象；抛异常时宿主显示人话错误并记日志，异常信息请写清原因（如 `throw new Error("站点要求登录")`）。

### 6.4 完整示例（HTML 站点解析）

```js
var BASE = "https://example.com";
var UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120 Safari/537.36";

function init(cfg) { if (cfg.baseUrl) BASE = cfg.baseUrl.replace(/\/$/, ""); return { name: "示例源" }; }

function get(path) {
  var r = http.get(BASE + path, { headers: { "User-Agent": UA, "Referer": BASE + "/" } });
  if (r.status !== 200) throw new Error("请求失败 HTTP " + r.status + " " + path);
  return r.body;
}

function parseItems(doc) {
  return doc.select(".vod-item").map(function (el) {
    var a = el.selectFirst("a");
    return {
      id: a.attr("href").match(/\/detail\/(\d+)/)[1],
      title: a.attr("title"),
      poster: el.selectFirst("img").attr("data-src"),
      remarks: el.selectFirst(".remarks") ? el.selectFirst(".remarks").text() : ""
    };
  });
}

function home() {
  var doc = html.parse(get("/"));
  var cats = doc.select(".nav a").map(function (a) {
    return { id: a.attr("href").match(/type\/(\d+)/)[1], name: a.text() };
  });
  return { categories: cats, items: parseItems(doc) };
}

function category(catId, page, filters) {
  var doc = html.parse(get("/type/" + catId + "/page/" + page + ".html"));
  return { items: parseItems(doc), page: page, pageCount: 0, total: 0 }; // pageCount=0 表示未知，宿主以空页判断结束
}

function search(keyword, page) {
  var doc = html.parse(get("/search?wd=" + encodeURIComponent(keyword) + "&page=" + page));
  return { items: parseItems(doc), page: page, pageCount: 0, total: 0 };
}

function detail(vodId) {
  var doc = html.parse(get("/detail/" + vodId + ".html"));
  var lines = doc.select(".play-line").map(function (lineEl) {
    return {
      name: lineEl.selectFirst(".line-name").text(),
      episodes: lineEl.select("a").map(function (a) {
        return { name: a.text(), id: a.attr("href") };  // id 存播放页路径，play() 再解析
      })
    };
  });
  return {
    item: { id: vodId, title: doc.selectFirst("h1").text(),
            poster: doc.selectFirst(".poster img").attr("src") },
    intro: doc.selectFirst(".intro") ? doc.selectFirst(".intro").text() : "",
    lines: lines
  };
}

function play(episodeId) {
  var body = get(episodeId);
  var m = body.match(/"url"\s*:\s*"([^"]+\.m3u8[^"]*)"/);
  if (!m) throw new Error("未找到播放地址，可能需要登录或站点已改版");
  return { url: m[1].replace(/\\\//g, "/"), format: "hls",
           headers: { "Referer": BASE + "/", "User-Agent": UA } };
}
```

## 7. 请求头与 Cookie 规则（重要）

- 插件在 `play()` 返回的 `headers/cookies` 会注入播放器，HLS 分片与 key 请求同样携带。
- 合并优先级：PlayInfo > 线路 > 源配置 > 插件默认 > 全局。插件只需给自己必需的头（通常 Referer + User-Agent）。
- `cookies` 只发给直链同域；通过 `http.*` 请求获得的 Set-Cookie 自动进按源隔离的 Cookie Jar，播放时同域自动带上。需要登录态时，在 `init` 或首次请求时完成登录并靠 Jar 保持，不要把账号密码写死在插件里——用 `manifest.config` 让用户填。
- 直链会过期就填 `expiresAt`；播放 403 时宿主会自动重调 `play()` 一次，所以 `play()` 必须可重复调用、每次返回新直链。

## 8. 错误处理约定

- 抛 `Error` 且消息为人话：`"站点要求登录"`、`"搜索无结果"`、`"接口返回异常: ..."`。宿主原样展示并记日志。
- 空结果返回空数组，不要抛错（搜索无结果是正常情况）。
- 不要吞掉 HTTP 非 200，带上状态码抛出，方便定位。

## 9. 版本与更新

- `version` 用 semver；`updateUrl` 指向新版单文件（`.json`/`.js`）原始地址，宿主比对版本后提示/自动更新，校验 sha256（仓库 index 中声明），失败保留旧版并可回滚。
- `apiVersion` 固定为 1；宿主不兼容时拒绝安装并说明。

## 10. 给 AI 的提示词模板（复制使用）

```
你是一名插件开发工程师。请严格按照《聚视 TV 插件开发规范 Plugin API v1》为我开发一个插件。

目标站点：<站点地址>
站点类型：<CMS采集接口 / JSON接口 / 静态HTML页面 / 需要签名加密，不确定就写不确定>
我已知的接口或页面结构：<粘贴接口返回示例或页面 HTML 片段，越具体越好>
是否需要登录/Cookie：<是/否，说明>
播放直链特征：<m3u8/mp4，是否需要 Referer/UA/Cookie>

要求：
1. 按规范第 1 节决策树选型并说明理由：有标准 CMS 接口就只给源配置；
   静态 HTML/规整 JSON 接口用声明式 JSON 单文件（选择器提取分类树含二级、
   首页板块 sections、列表/详情/选集/搜索/播放页）；
   只有签名加密、动态令牌、复杂逆向才用 JS。
2. 输出单个文件：JSON 插件一个 .json（manifest 内嵌），JS 插件一个 .js
   （manifest 写文件头 /* @plugin ... */ 注释块），domains 白名单写全（含 CDN 域名）。
3. 声明式语法以规范第 5 节为准（v1.2.9 引擎全部支持），minAppVersion 设 "1.2.9"；
   避开 5.11 列出的真实限制（css 单值多命中、replaceRe 裸逗号等）。
   搜索页被验证拦截时优先试 MacCMS suggest 接口（5.8），不要在请求头上反复试。
   站点有同构镜像域名时声明 manifest.mirrors（镜像域名同时进 domains）。
4. 所有输出符合规范的统一数据模型；play 必须带必需的 headers，可重复调用。
5. 错误抛人话 Error（JS）/ 空结果返回空数组；声明式插件不要用选择器硬凑不存在的数据。
6. 最后给出自测清单：每个请求/函数用什么参数测、预期返回什么。
不要编造不存在的接口字段、分类或筛选维度；我没提供的信息先列出问题问我。
```

## 11. 插件自测清单（提交前逐项过）

- [ ] 选型对：CMS 站没写插件文件；静态站是声明式 JSON；JS 只用于签名/加密/令牌/逆向
- [ ] home 返回分类非空（一级+二级 children 齐全），推荐可空，sections 板块名是站内真实标题
- [ ] category 一级、二级各测一类，第 1、2 页都有数据，id 不重复，越界页不重复返回同一页
- [ ] filters 每个维度选一个值测过，未选时列表正常（不把 `{维度}` 字面量发出去）
- [ ] search 搜一个确定存在的词有结果，搜乱码返回空数组不抛错；搜索需验证/令牌的在 description 注明
- [ ] detail 线路与选集完整，episode id 能传给 play，集序符合连播习惯
- [ ] play 返回直链可播，headers 齐全，重复调用仍有效；多线路逐条测过
- [ ] 海报是真实图不是占位图/懒加载图，相对地址已补全
- [ ] domains 白名单覆盖接口域 + 图片域 + 直链 CDN 域
- [ ] 单文件自包含：Manifest 内嵌/文件头齐全，不依赖外部文件
- [ ] minAppVersion 与所用语法匹配（第 5 节语法需 1.2.9）；限制项（5.11）已避开
- [ ] 声明了 mirrors 的：镜像与主站同构实测过、镜像域名在 domains 内、主站不可达时能切镜像
- [ ] 断网/站点 500 时错误信息人话可读

---

## 12. 客户端已适配什么（插件作者不用重复做）

下表是宿主已实现的行为，插件只管给对数据；「什么情况会怎样」是边界语义，
生成插件时按此预期，不要在插件里重复实现（JS 插件尤其不要复制防重复页、
探活、镜像切换等逻辑）。

| 方面 | 客户端已适配 | 插件作者需要做 | 什么情况会怎样 |
|---|---|---|---|
| 请求头 | 全局 UA 兜底；合并优先级 PlayInfo > 线路 > 源配置 > 插件默认 > 全局，键大小写不敏感；play 的 headers 注入播放器，HLS 分片/key 同样携带 | 只给必需头（通常桌面 UA + Referer）；静态站至少给桌面 UA，很多站对 TV UA 返回移动版/验证页 | 插件不给 UA 时用全局 TV UA，可能拿到移动版页面导致选择器失效 |
| Cookie | 按源隔离 Cookie Jar，Set-Cookie 自动存、同域请求自动带、持久化；播放时同域 Cookie 自动注入 | 固定 Cookie 写顶层 `cookie`/headers；登录态用 config 让用户填 | 跨域直链不带 Cookie（防泄漏）；需要登录的集如实报错，不要绕 |
| 重定向 | 自动跟随 http/https 重定向（含跨协议） | URL 写最终地址或可重定向地址均可 | 重定向到未声明域名会被白名单拦截，镜像/跳转域名要声明进 domains |
| 编码 | 响应 charset 嗅探（GBK 等）、gzip/zip 响应自动解压；模板变量按 5.2 规则编码；海报 URL 规范化（协议相对补 https、尺寸占位符替换） | 海报相对地址用 `\| absUrl`；标题等文本该 trim 就 trim | 海报非 http(s) 或为空时 UI 显示占位图，不报错 |
| 超时与重试 | 连接 10s/读 20s/写 15s，连接失败自动重试；直播列表/EPG 大文件长超时；probe 单条约 6s | 不要在插件里自己循环重试请求 | 站点慢/挂时用户看到人话错误+重试入口，不会无限转圈 |
| 空结果 | 分类/搜索空结果走空状态文案，不与错误面板混显；搜索聚合多源流式增量渲染（快源先显示、慢源后补，进度显示已搜完源数；单源超时按等待计时、阻塞源不拖住聚合），单源失败不拖垮全部，错误单独列出 | 空结果返回空数组，不要抛错；搜索无结果是正常情况 | 插件抛错时该源显示人话错误，其他源不受影响 |
| 错误人话 | 宿主清洗技术原文（JS 异常类型、堆栈定位、URL、网络英文错误映射成人话）后展示，原文进日志 | 抛错消息写人话原因（如「站点要求登录」），带状态码方便定位 | 消息里带 URL/堆栈会被清洗掉，不要把关键信息只放在 URL 里 |
| 分页 | pageCount 到页即停；未知页数靠空页停；分类防重复页（新页 id 全重复视为末页）；pageSlice 本地分页补算页数 | 知道总页数就填 pageCount；一页列全用 pageSlice | 越界页返回旧内容不会无限翻页；pageCount 填错会提前停或多翻一页空页 |
| 去重 | 首页板块/聚合按标题归一去重；列表 dedupeBy 按 id 去重（声明式选项） | 条目 id 必须源内唯一且稳定 | id 不稳定（每次变）会导致历史/收藏对不上、翻页重复 |
| 筛选 | 显示名→参数值映射（含父分类筛选表）、「全部」剔除、未选维度不传 | filters 对象值写清 name/value；URL 用可选段/default 兜底 | 未选筛选时可选段整段省略，不会把 `{地区}` 字面量发出去 |
| 首页板块 | sections 按站内板块名成行展示；无 sections 回退分类行/网格；条目 limit 截断在引擎层 | 板块名照抄站内真实标题；items 加 limit/dedupeBy | 板块提取为空自动不显示该行，不报错 |
| 播放兜底 | 点播失败依次：自动内核切 mpv 同址重试 → 重解析 play 一次 → 换同源其他线路同集 → 换源同集 → 人话错误面板；缓冲 15s 不前进触发兜底；直播失败先切 mpv 同线、再自动切下一线路、12s 超时切线、手动切线保留 | play 必须可重复调用、每次返回新直链；多线路如实给全，线路名可区分 | 单线路死链/过期不会卡死；全部失败给明确提示而不是无限缓冲 |
| 播放内核 | 双内核：ExoPlayer（Media3）+ libmpv（mpv 0.42/FFmpeg，armeabi-v7a+arm64-v8a）；设置「播放内核」自动/ExoPlayer/mpv，播放页「更多」也可切换；自动时 Exo 不支持容器（avi/flv/rm/rmvb/wmv/asf 等）直切 mpv，Exo 失败/缓冲超时切 mpv 同进度重试一次；请求头/Cookie/外挂字幕两内核都注入，进度/倍速/音轨/字幕轨/画面比例 UI 共用 | 插件不感知内核，照常给 PlayInfo（url/format/headers/cookies/subtitles）；冷门容器在 format 写明扩展名有助于自动直切 mpv | DRM（Widevine）只能 ExoPlayer；API<26 或非 ARM 设备无 mpv，自动走 Exo 并提示；mpv 的 Cookie 不按域区分（见下） |
| 镜像（点播） | manifest.mirrors：主站请求/取链失败依次切镜像重试整个操作，成功粘性保持；JSON 换 baseUrl+headers origin 跟随，JS 替换源码主站 origin，CMS 换备用 apiUrl | 声明 mirrors + 镜像域名进 domains；JS 插件另声明 manifest.baseUrl 且源码含主站 origin 字符串 | 镜像须与主站同构；用户手动改 baseUrl 时不自动切；CDN 签名绑域名的旧直链换域名拼不活，靠重新取链 |
| 镜像（直播） | 多直播源同名频道跨源聚合为镜像线路（频道名归一：CCTV-1/央视一套等别名合并）；播放前并发测速选最快线（最多测 12 条、单条 2.5–4s/整体 4–5s 自适应、结果缓存通 30 分钟/不通 5 分钟，频道列表与线路面板展示延迟，播放页可手动测速全部线路并按速度选线），失败自动切线；导入时统计字面 IPv6 线路占比并警告（占比≥50% 明确提示不支持 IPv6 的网络多数频道播不了），源管理行内显示 IPv6 占比；EPG 支持 x-tvg-url 逗号分隔多地址逐个尝试、.gz 压缩 XMLTV 自动解压 | 直播源只需给 M3U/TXT 列表；频道名尽量用标准名（CCTV-1、湖南卫视）利于归一合并；面向无 IPv6 用户优先给 IPv4 线路，IPv6 线路与 IPv4 线路同频道并列时宿主会自动选通的 | 单源保持原分组不变；测速不通的线排最后保留，不删除；IPv6 占比只统计字面 IPv6 地址，域名线路是否仅 IPv6 解析无法预判、不计入 |
| 导入与更新 | 扫码/链接/文件/仓库导入，Manifest 权限预览确认；仓库 index sha256 校验；同 id 更新覆盖、旧版可回滚 | 单文件自包含；updateUrl 指向单文件原始地址；version 用 semver | 校验失败拒绝安装并保留旧版；apiVersion 不兼容拒绝安装并说明 |
| 布局 | TV/手机自适应布局、遥控焦点、手机竖屏分类/设置适配，插件不感知 UI | 只给数据；海报给竖版图（约 2:3）显示效果最好 | 海报横图/缺图时 UI 裁剪或占位，不影响功能 |
| 弱网 | 连接失败重试、播放缓冲看门狗（直播正常 12s 切线，弱网/已知慢线放宽 18s）、直播测速缓存与弱网自适应探活（样本失败率≥50% 或延迟中位数>1.5s 判定弱网：探活单条/整体超时放宽、并发减半，避免误杀慢线）、EPG 缓存秒显后台刷新 | 不要假设请求必成功；大列表用 limit 控制条数 | 弱网下先出骨架/缓存，失败给重试入口，不冻屏不闪退 |

**播放内核适配说明（v1.3.0）**：插件无需为内核做任何适配，同一份 PlayInfo
两内核共用。请求头合并优先级不变；mpv 侧 User-Agent/Referer 走 mpv 专用选项，
其余头（含 Cookie）走 http-header-fields，对主请求与 HLS 分片/key 一并生效。
与 ExoPlayer 的差异：Exo 侧 Cookie 按域判断、跨域分片不带；mpv 侧宿主只把
直链同域的 Cookie（PlayInfo.cookies + Cookie Jar 同域部分）交给 mpv，但 mpv
对后续所有请求（包括跨域分片）都会带上这组头，插件不要把只应发给单域的
敏感 Cookie 放进 PlayInfo.cookies 之外的 headers 里。外挂字幕两内核都加载
（mpv 用 sub-add，ASS 特效字幕渲染优于 Exo）。直播与点播都走同一套内核
决策与兜底；手动指定内核时失败不切内核、直接走换线/换源兜底链。mpv 硬解
走 mediacodec-copy，「解码模式=软解」时 mpv 纯软解；缓冲策略同样映射到
mpv demuxer 缓存。已知限制：mpv 不支持 Widevine DRM；画面比例「填充/裁切
放大」在 mpv 用 panscan/video-zoom 近似，与 Exo 的裁切结果可能略有差别。

**镜像可行性边界**：同构镜像站（www/备用域名同路径同结构）可换，取链与浏览都走
镜像；CDN 直链本身一般不可换域名（签名/地区/Referer 绑定），正确做法是换镜像站
重新取链，而不是改直链域名。IPTV 同频道多线路即镜像，宿主已做跨源聚合+测速+
自动切线；单条直播流地址换域名通常不通（路径含签名/token），不要在插件里拼。

**直播适配说明（v1.3.1）**：直播源作者只需提供标准 M3U/TXT 列表，宿主负责
多源聚合与选线：同名频道跨源合并为镜像线路，播放前并发探活（HEAD，拒 HEAD
时 Range GET 首字节，带线路自带请求头、无 UA 时用 okhttp UA）按延迟升序选
最快线，测速结果缓存（通 30 分钟/不通 5 分钟）并在频道列表（最快延迟）与
播放页线路面板（每条延迟/不通/未测速）展示，用户可手动「测速全部」强制
重测并按速度点选线路；播放失败/缓冲超时自动切下一条。弱网（测速样本不通
占比≥50% 或延迟中位数>1.5s）时探活超时放宽、并发减半，缓冲看门狗由 12s
放宽到 18s。导入直播源时宿主统计字面 IPv6 线路占比：占比≥50% 在导入预览
明确警告不支持 IPv6 的网络多数频道播不了（域名线路的解析类型无法预判，
不计入统计），源管理列表也显示该占比——给无 IPv6 用户的源请优先 IPv4
线路。EPG：x-tvg-url 可写逗号分隔的多个地址，宿主逐个尝试；.gz/.zip
压缩 XMLTV 自动解压；fanmingming 域名不通时自动走 jsDelivr 镜像。应用不
内置任何真实直播源，源的可用性随维护方与用户网络而变，宿主只做聚合选线，
不保证任一第三方源长期可播。

**搜索与历史推荐说明（v1.3.3）**：聚合搜索多源并发、流式增量渲染——快源
结果先上屏，慢源返回后合并补入（按标题+年份去重，进度文案显示已搜完
源数/已找到部数）；单源超时（设置→网络，默认 12 秒）按等待计时，阻塞式
慢源超时后不再等待、不阻塞其他源与整体完成，失败/超时源单独列出人话
原因。插件作者无需适配，search 正常返回即可；search 越快返回越早被看到。
首页「根据观看历史推荐」行：宿主按观看历史的类型（VodItem.type，如
「动漫,奇幻」）与常看源，对各源首页板块已拉到的真实条目打分排序、排除
已看片子后置于板块之前；无历史、设置→界面关闭该开关、或无命中时不
显示、只显板块。插件把 type 填准（复合类型用逗号/斜杠分隔）即可被
正确推荐，宿主不编造候选数据。插件仓库分发：官方仓库 index 内插件
文件走 jsDelivr 镜像（cdn.jsdelivr.net/gh/<owner>/<repo>@main/<文件>），
订阅链接同样给 jsDelivr 版，安装仍按 index 的 sha256 校验；第三方仓库
可照此把 index 内 url 换镜像域名，sha256 不变。
