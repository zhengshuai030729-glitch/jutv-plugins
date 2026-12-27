/* @plugin
{
  "id": "com.zip0.www",
  "name": "ZIP0",
  "version": "1.0.0",
  "apiVersion": 1,
  "type": "js",
  "author": "JuTV",
  "description": "ZIP0 zip0.com 公开接口插件：官方 OpenAPI 搜索/正在热播 + 分类页 SSR 列表（一级频道+类型二级）+ 观看页选集 m3u8 直链。限制：搜索接口不返回海报；其他播放线路需站内动态加载，详情只给当前线路；地区/年份筛选为站内动态按钮，插件以类型二级替代",
  "minAppVersion": "1.2.0",
  "permissions": {
    "domains": ["zip0.com", "*.zip0.com",
      "*.jisuimage.com", "*.bfp261211.com", "*.ry-pic.com", "*.mdzypic.com",
      "*.dytt-tupian.com", "*.feifeiacc.vip", "*.jisuzyv.com", "*.dytt-film.com",
      "*.ffzy-plays50.com", "*.ffzy-online6.com", "*.xluuss.com", "*.bfvvs.com",
      "*.gsuus.com", "*.ukubf5.com", "*.fengbao15.com", "*.yzzy33-play.vip",
      "*.yzzy37-play.vip", "*.sbjxc.com", "*.vvvip-plays33.cc", "*.cdn1.vip",
      "*.mtzy2.com", "*.imgzy360.com", "*.yzzyimg.online", "*.phimgood.com"],
    "cookie": false,
    "storage": false
  },
  "config": [
    { "key": "baseUrl", "label": "站点地址", "type": "text", "default": "https://zip0.com" }
  ]
}
*/
// ZIP0（zip0.com）JS 单文件插件。
// - 搜索/热播：官方公开 OpenAPI（/.well-known/openapi.json），无需认证
//   GET /api/videos/search?query=&page=&limit= ；GET /api/danmaku-rooms（正在热播）
// - 分类列表：/category/{movie|tv|variety|documentary|short|sports}?page=N 服务端直出卡片
//   二级为卡片上的真实类型字段（剧情片/国产剧/大陆综艺…），本地过滤多页凑齐
// - 详情/播放：/watch?source=&id=&episode=1 服务端直出全部选集 m3u8（当前线路）
// 只用公开接口/页面，不绕登录/付费/验证码。
var BASE = "https://zip0.com";
var UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120 Safari/537.36";

// 二级类型取自各频道分类页卡片真实类型字段（2026-12-27 实测）
var CHANNELS = [
  { id: "movie", name: "电影", genres: ["剧情片", "喜剧片", "动作片", "恐怖片", "爱情片", "科幻片", "悬疑片", "战争片"] },
  { id: "tv", name: "电视剧", genres: ["国产剧", "韩国剧", "欧美剧", "日本剧", "泰国剧", "台湾剧"] },
  { id: "variety", name: "综艺", genres: ["大陆综艺", "日韩综艺", "港台综艺", "欧美综艺"] },
  { id: "documentary", name: "纪录片", genres: ["纪录片", "记录片"] },
  { id: "short", name: "短剧", genres: ["短剧", "爽文短剧", "现代都市", "反转爽文", "女频恋爱", "古装仙侠"] },
  { id: "sports", name: "体育", genres: ["篮球", "足球"] }
];

function init(cfg) {
  if (cfg && cfg.baseUrl) BASE = String(cfg.baseUrl).replace(/\/$/, "");
  return { name: "ZIP0" };
}
function get(path) {
  var url = path.indexOf("http") === 0 ? path : BASE + path;
  var r = http.get(url, { headers: { "User-Agent": UA, "Referer": BASE + "/" } });
  if (r.status === 403) throw new Error("ZIP0 触发站点安全验证（HTTP 403），请稍后重试或换源");
  if (r.status !== 200) throw new Error("ZIP0 请求失败 HTTP " + r.status + "，站点可能改版或暂时不可达");
  return r.body;
}
function getJson(path) {
  var body = get(path);
  try { return JSON.parse(body); } catch (e) { throw new Error("ZIP0 接口返回异常（非 JSON），站点可能改版"); }
}
function clean(s) {
  return String(s || "").replace(/<[^>]*>/g, "").replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/\s+/g, " ").trim();
}

// 分类页卡片：article.video-card，含海报/备注/标题/年份/类型/评分
function parseCards(body) {
  var items = [], seen = {};
  var re = /<article class="video-card">([\s\S]*?)<\/article>/g, m;
  while ((m = re.exec(body)) !== null) {
    var card = m[1];
    var link = card.match(/href="\/watch\?source=([^&"]+)&(?:amp;)?id=(\d+)/);
    if (!link) continue;
    var id = link[1] + "|" + link[2];
    if (seen[id]) continue; seen[id] = 1;
    var poster = (card.match(/<img[^>]+src="([^"]+)"/) || [])[1] || "";
    var remarks = clean((card.match(/video-card__remarks">([^<]*)</) || [])[1] || "");
    var title = clean((card.match(/video-card__title"[^>]*>([\s\S]*?)<\/a>/) || [])[1] || "");
    if (!title) title = clean((card.match(/aria-label="播放 ([^"]*)"/) || [])[1] || "");
    var year = "", genre = "", score = "";
    var gm = card.match(/video-card__meta[^>]*>([\s\S]*?)<\/div>/);
    if (gm) {
      var spans = (gm[1].match(/<span>([^<]*)<\/span>/g) || []).map(function (x) { return clean(x); });
      spans.forEach(function (t) {
        if (/^(19|20)\d{2}$/.test(t)) year = t;
        else if (/^\d\.\d$/.test(t)) score = t;
        else if (t) genre = t;
      });
    }
    var sm = card.match(/<strong>([^<]*)<\/strong>/);
    if (sm && /^\d\.\d$/.test(clean(sm[1]))) score = clean(sm[1]);
    if (!title) continue;
    items.push({ id: id, title: title, poster: poster, year: year, type: genre,
                 remarks: remarks, score: score });
  }
  return items;
}

function categoryPage(chan, page) {
  return parseCards(get("/category/" + chan + "?page=" + page));
}

function home() {
  var categories = CHANNELS.map(function (c) {
    return { id: c.id, name: c.name,
      children: c.genres.map(function (g) { return { id: c.id + "|" + g, name: g }; }) };
  });
  var sections = [];
  // 正在热播：官方公开接口（当前有人观看的点播内容）
  try {
    var rooms = (getJson("/api/danmaku-rooms").rooms || []).filter(function (r) { return r.kind === "vod"; });
    var hot = [], seen = {};
    rooms.forEach(function (r) {
      var m = String(r.href || "").match(/source=([^&]+)&id=(\d+)/);
      if (!m || seen[m[1] + "|" + m[2]]) return; seen[m[1] + "|" + m[2]] = 1;
      hot.push({ id: m[1] + "|" + m[2], title: r.title || "", poster: r.image || "",
                 remarks: (r.subtitle || "") + (r.viewerCount ? " · " + r.viewerCount + " 人在看" : "") });
    });
    if (hot.length) sections.push({ name: "正在热播", items: hot.slice(0, 18) });
  } catch (e) { /* 单板块失败不拖垮首页 */ }
  // 各频道近期更新（分类页默认按最近更新排序）
  [["movie", "电影近期更新"], ["tv", "电视剧近期更新"], ["variety", "综艺近期更新"]].forEach(function (def) {
    try {
      var items = categoryPage(def[0], 1).slice(0, 18);
      if (items.length) sections.push({ name: def[1], items: items });
    } catch (e) { /* 单板块失败不拖垮首页 */ }
  });
  if (!sections.length) throw new Error("ZIP0 首页加载失败，站点可能改版或暂时不可达");
  return { categories: categories, items: sections[0].items, sections: sections };
}

function category(catId, page, filters) {
  page = page || 1;
  var parts = String(catId).split("|");
  var chan = parts[0], genre = parts[1] || "";
  if (!genre) {
    var items = categoryPage(chan, page);
    return { items: items, page: page, pageCount: items.length ? 0 : page, total: 0 };
  }
  // 二级类型：站内筛选为动态按钮无公开参数，按卡片类型字段本地过滤，
  // 逐页累积凑够本页 30 条（最多扫 8 页），扫空则返回已有。
  var need = page * 30, collected = [], seen = {}, p = 1, exhausted = false;
  while (collected.length < need && p <= 8) {
    var batch = categoryPage(chan, p);
    if (!batch.length) { exhausted = true; break; }
    batch.forEach(function (it) {
      if (it.type === genre && !seen[it.id]) { seen[it.id] = 1; collected.push(it); }
    });
    p++;
  }
  var slice = collected.slice((page - 1) * 30, page * 30);
  return { items: slice, page: page,
           pageCount: (exhausted || slice.length < 30) ? page : 0, total: collected.length };
}

function search(keyword, page) {
  page = page || 1;
  var d = getJson("/api/videos/search?query=" + encodeURIComponent(keyword) +
                  "&page=" + page + "&limit=30");
  if (d.success === false) throw new Error("ZIP0 搜索失败：" + (d.message || "接口异常"));
  var items = (d.data || []).map(function (v) {
    var m = String(v.url || "").match(/source=([^&]+)&id=(\d+)/);
    if (!m) return null;
    return { id: m[1] + "|" + m[2], title: v.title || "", poster: "",
             year: v.year || "", area: v.area || "", type: v.category || "",
             remarks: v.remarks || (v.episodeCount > 1 ? "共" + v.episodeCount + "集" : ""),
             score: (v.score && v.score !== "0.0") ? v.score : "" };
  }).filter(function (i) { return i && i.title; });
  // 接口无匹配时回退返回最新内容，按标题包含关键词过滤，乱码搜索返回空
  var kw = String(keyword).replace(/[\s·・:：\-]/g, "");
  var matched = items.filter(function (i) {
    return i.title.replace(/[\s·・:：\-]/g, "").indexOf(kw) >= 0;
  });
  if (!matched.length) return { items: [], page: page, pageCount: 1, total: 0 };
  items = matched;
  var pg = d.pagination || {};
  return { items: items, page: page, pageCount: pg.pages || 1, total: pg.total || items.length };
}

function detail(vodId) {
  var parts = String(vodId).split("|");
  if (parts.length < 2) throw new Error("ZIP0 影片 id 无效");
  var body = get("/watch?source=" + encodeURIComponent(parts[0]) +
                 "&id=" + encodeURIComponent(parts[1]) + "&episode=1");
  var title = clean((body.match(/<h1[^>]*>([\s\S]*?)<\/h1>/) || [])[1] || "") ||
              clean((body.match(/detail-copy">[\s\S]*?<h2>([\s\S]*?)<\/h2>/) || [])[1] || "");
  var poster = (body.match(/property="og:image" content="([^"]*)"/) || [])[1] || "";
  var facts = [];
  var fm = body.match(/detail-facts">([\s\S]*?)<\/div>/);
  if (fm) facts = (fm[1].match(/<span>([^<]*)<\/span>/g) || []).map(function (s) { return clean(s); });
  var intro = clean((body.match(/detail-facts">[\s\S]*?<\/div>\s*<p>([\s\S]*?)<\/p>/) || [])[1] || "");
  var director = clean((body.match(/<dt>导演<\/dt><dd>([\s\S]*?)<\/dd>/) || [])[1] || "");
  var actors = clean((body.match(/<dt>主演<\/dt><dd>([\s\S]*?)<\/dd>/) || [])[1] || "");
  var lineName = clean((body.match(/source-tag">([^<]*)</) || [])[1] || "") || "线路 1";
  // 观看页服务端直出当前线路全部选集 m3u8，按出现顺序去重即集序
  var urls = [], seen = {}, re = /https?:\/\/[^"\\ ]+\.m3u8[^"\\ ]*/g, m;
  while ((m = re.exec(body)) !== null) {
    var u = m[0].replace(/&amp;/g, "&");
    if (!seen[u]) { seen[u] = 1; urls.push(u); }
  }
  if (!urls.length) throw new Error("ZIP0 未找到播放地址，可能已下架或站点改版");
  var countM = body.match(/共\s*(\d+)\s*集/);
  if (countM && parseInt(countM[1], 10) > 0) urls = urls.slice(0, parseInt(countM[1], 10));
  var episodes = urls.map(function (u, i) {
    return { name: urls.length === 1 ? "正片" : "第" + (i + 1) + "集", id: u };
  });
  return {
    item: { id: vodId, title: title, poster: poster, year: facts[0] || "",
            type: facts[1] || "", area: facts[2] || "",
            remarks: urls.length > 1 ? "共" + urls.length + "集" : "" },
    director: director, actors: actors, intro: intro,
    lines: [{ name: lineName, episodes: episodes }]
  };
}

function play(episodeId) {
  if (!/^https?:\/\//.test(episodeId)) throw new Error("ZIP0 播放地址无效");
  return { url: episodeId, format: "hls",
           headers: { "Referer": BASE + "/", "User-Agent": UA } };
}
