/* @plugin
{
  "id": "fun.kpkuang.kp",
  "name": "看片狂人",
  "version": "1.0.0",
  "apiVersion": 1,
  "type": "js",
  "author": "JuTV",
  "description": "看片狂人 kpkuang.fun 公开页面插件：一级+子分类二级（vodtype 页真实筛选链接）、年份/地区筛选、首页真实板块（热门影视/近期推荐/追剧日历/最新视频/本周热门），搜索走站内快搜接口（kpdata esearch），详情多线路选集，播放页 embed 配置取 m3u8 直链（VIP解析/超清等 iframe 线路无直链，请换线路）；分类列表优先 vodshow 分页，被站点 Cloudflare 验证拦截时回退 vodtype 落地页（仅第一页）",
  "minAppVersion": "1.2.0",
  "permissions": {
    "domains": [
      "kpkuang.fun",
      "*.kpkuang.fun",
      "kpdata.flixfiend.top",
      "*.flixfiend.top",
      "image.tmdb.org",
      "m.media-amazon.com",
      "*.doubanio.com",
      "*.ffzy-ting.com",
      "bfikuncdn.com",
      "*.bfikuncdn.com",
      "*.yzzy33-play.vip",
      "*.yzzy37-play.vip",
      "*.ffzy-plays50.com",
      "*.ffzy-online6.com",
      "*.xluuss.com",
      "*.bfvvs.com",
      "*.gsuus.com",
      "*.ukubf5.com",
      "*.jisuzyv.com",
      "*.fengbao15.com",
      "*.phimgood.com",
      "*.lfthirtytwo.com",
      "*.sbjxc.com",
      "*.vvvip-plays33.cc",
      "*.mtzy2.com",
      "*.imgzy360.com",
      "*.yzzyimg.online",
      "*.dytt-film.com"
    ],
    "cookie": true,
    "storage": false
  },
  "config": [
    {
      "key": "baseUrl",
      "label": "站点地址",
      "type": "text",
      "default": "https://kpkuang.fun"
    }
  ]
}
*/
// 看片狂人（kpkuang.fun）JS 单文件插件，2026-12-27 实测。
// 只用公开页面/接口，不绕登录/付费/验证码；播放 CDN 域名会轮换，白名单含实测常见域名。
// 实测要点：
// - /vodtype/{id}/ 为分类落地页（子分类+年份/地区筛选链接+板块），子分类同形态；
//   部分响应是 JSON 编码的 HTML 字符串，需先 JSON.parse 还原。
// - /vodshow/{id}.html 为分页列表，但本站 Cloudflare 对该路径常返回验证页（403），
//   category 先试 vodshow，失败回退 vodtype 落地页条目（仅第一页，翻页返回空）。
// - 搜索页 /vodsearch.html 同样被验证拦截；站内快搜走 kpdata.flixfiend.top/esearch
//   JSONP 接口（data.js 为 base64 的 JSON 数组），插件直接用该公开接口。
// - 播放：/vodplay/{id}-{sid}-{nid}.html?embed=1 的 #al-playback-config JSON 中
//   engine=hls 时 url 为 m3u8 直链；engine=iframe（VIP解析/超清线路）只有第三方
//   解析页，无直链，抛人话错误提示换线路。详情里 VIP解析 线路排到最后。

var BASE = "https://kpkuang.fun";
var UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120 Safari/537.36";
var CATS = [
  { id: "1", name: "电影" }, { id: "2", name: "连续剧" },
  { id: "4", name: "动漫" }, { id: "3", name: "综艺" }, { id: "37", name: "短剧" }
];
function init(cfg) { if (cfg && cfg.baseUrl) BASE = String(cfg.baseUrl).replace(/\/$/, ""); return { name: "看片狂人" }; }

function rawGet(url, ref) {
  return http.get(url, { headers: { "User-Agent": UA, "Referer": ref || (BASE + "/") } });
}
function unwrap(body) {
  // vodtype 子分类页有时返回 JSON 编码的 HTML 字符串
  var s = String(body || "").trim();
  if (s.charAt(0) === '"') {
    try { var v = JSON.parse(s); if (typeof v === "string") return v; } catch (e) {}
  }
  return body;
}
function get(path, ref) {
  var url = path.indexOf("http") === 0 ? path : BASE + path;
  var r = rawGet(url, ref);
  if (r.status === 403) throw new Error("看片狂人触发站点安全验证（HTTP 403），请稍后重试或换源");
  if (r.status !== 200) throw new Error("看片狂人请求失败 HTTP " + r.status + "，站点可能改版或暂时不可达");
  return unwrap(r.body);
}
function clean(s) {
  return String(s || "").replace(/<[^>]*>/g, "").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"')
    .replace(/&#x[0-9a-f]+;/gi, "").replace(/\s+/g, " ").trim();
}
function abs(u) {
  if (!u) return "";
  if (u.indexOf("//") === 0) return "https:" + u;
  if (u.indexOf("http") === 0) return u;
  return BASE + (u.charAt(0) === "/" ? "" : "/") + u;
}

function parseItems(body, limit) {
  var items = [], seen = {}, re = /href="\/voddetail\/(\d+)\.html"/g, m;
  limit = limit || 60;
  while ((m = re.exec(body)) !== null) {
    var id = m[1];
    if (seen[id]) continue;
    var seg = body.slice(m.index, m.index + 3000);
    var title = "";
    var card = seg.match(/data-video-card="\{&quot;name&quot;:&quot;([^&]+)&quot;/);
    var aria = seg.match(/aria-label="([^"]{1,60})的更多操作"/);
    var altM = seg.match(/<img[^>]*alt="([^"]{1,80})"/);
    var smallT = seg.match(/class="small-title" title="([^"]{1,80})"/);
    var h4T = seg.match(/<h4 title="([^"]{1,80})">/);
    var cands = [card, aria, smallT, h4T, altM];
    for (var ci = 0; ci < cands.length; ci++) {
      if (!cands[ci]) continue;
      var t = clean(cands[ci][1]).replace(/封面图$/, "");
      if (t && !/placeholder|广告/.test(t)) { title = t; break; }
    }
    if (!title) continue;
    var poster = "", imgRe = /<img[^>]*>/g, im;
    while ((im = imgRe.exec(seg)) !== null) {
      var u = (im[0].match(/data-original="([^"]+)"/) || im[0].match(/data-src="([^"]+)"/) ||
        im[0].match(/\ssrc="([^"]+)"/) || [])[1] || "";
      if (!u || /placeholder|load\.gif|logo|avatar|data:image/.test(u)) continue;
      poster = u; break;
    }
    seen[id] = true;
    var status = seg.match(/&quot;status&quot;:&quot;([^&]*)&quot;/);
    var year = seg.match(/&quot;year&quot;:&quot;(\d{4})&quot;/);
    var area = seg.match(/&quot;area&quot;:&quot;([^&]*)&quot;/);
    var score = seg.match(/(?:IMDb|TMDB|豆瓣)\s*([\d.]+)/);
    var item = { id: id, title: title, poster: poster ? abs(poster) : "",
      remarks: status ? clean(status[1]) : "" };
    if (year) item.year = year[1];
    if (area) item.area = clean(area[1]);
    if (score) item.score = score[1];
    items.push(item);
    if (items.length >= limit) break;
  }
  return items;
}

// 分类树：各一级分类 vodtype 落地页的真实筛选链接。
// /vodshow/{子id}.html（无 query、非本级 id）= 子分类 children；
// ?year= / ?area= = 年份/地区 filters。
function buildTree() {
  return CATS.map(function (c) {
    var cat = { id: c.id, name: c.name, children: [], filters: {} };
    try {
      var body = get("/vodtype/" + c.id + "/");
      var re = /href="\/vodshow\/(\d+)\.html(\?[^"]*)?"[^>]*>([^<]{1,16})</g, m, seen = {};
      while ((m = re.exec(body)) !== null) {
        var name = clean(m[3]), q = m[2] || "";
        if (!name || name === "全部" || name === "筛选" || name === "更多" || name === "更多…") continue;
        if (!q && m[1] !== c.id && !seen[m[1]]) {
          seen[m[1]] = 1;
          cat.children.push({ id: m[1], name: name });
        } else if (q.indexOf("?year=") === 0 && m[1] === c.id) {
          if (!cat.filters["年份"]) cat.filters["年份"] = [];
          if (cat.filters["年份"].indexOf(name) < 0) cat.filters["年份"].push(name);
        } else if (q.indexOf("?area=") === 0 && m[1] === c.id) {
          if (!cat.filters["地区"]) cat.filters["地区"] = [];
          if (cat.filters["地区"].indexOf(name) < 0) cat.filters["地区"].push(name);
        }
      }
    } catch (e) { if (typeof log !== "undefined") log.warn("分类树抓取失败 " + c.name + ": " + e.message); }
    if (!cat.children.length && cat.filters["地区"]) {
      // 动漫/综艺站内无子分类，地区提升为 children（不编造不存在的子分类）
      cat.children = cat.filters["地区"].map(function (a) {
        return { id: c.id + "|area|" + a, name: a };
      });
      delete cat.filters["地区"];
    }
    cat.children.forEach(function (ch) { ch.filters = cat.filters; });
    return cat;
  });
}

// 首页板块：站内真实 h2 板块标题（热门影视/近期推荐/追剧日历/最新视频/本周热门），
// 按标题切分取条目；影视解说推荐为解说视频、友情链接非影片，跳过。
function parseSections(body) {
  var heads = [], re = /<h2>([^<]{2,12})<span>/g, m;
  while ((m = re.exec(body)) !== null) heads.push({ name: clean(m[1]), start: m.index, end: re.lastIndex });
  var sections = [];
  for (var i = 0; i < heads.length; i++) {
    if (/解说|友情链接/.test(heads[i].name)) continue;
    var seg = body.slice(heads[i].end, i + 1 < heads.length ? heads[i + 1].start : body.length);
    var items = parseItems(seg, 30);
    if (heads[i].name && items.length) sections.push({ name: heads[i].name, items: items });
  }
  return sections;
}

function home() {
  var body = get("/");
  var items = parseItems(body);
  if (!items.length) throw new Error("看片狂人首页未解析到影片，站点可能改版或触发验证");
  return { categories: buildTree(), items: items, sections: parseSections(body) };
}

function category(catId, page, filters) {
  filters = filters || {};
  var parts = String(catId).split("|");
  if (parts[1] === "area" && parts[2] && !filters["地区"]) filters["地区"] = parts[2];
  catId = parts[0];
  var qs = [];
  if (filters["年份"]) qs.push("year=" + encodeURIComponent(filters["年份"]));
  if (filters["地区"]) qs.push("area=" + encodeURIComponent(filters["地区"]));
  if (filters["排序"] === "按最热") qs.push("by=hits_week");
  if (page > 1) qs.push("page=" + page);
  // 先试 vodshow 分页列表（带筛选/翻页）；被 Cloudflare 验证拦截时回退 vodtype 落地页
  try {
    var path = "/vodshow/" + encodeURIComponent(catId) + ".html" + (qs.length ? "?" + qs.join("&") : "");
    var items = parseItems(get(path));
    if (items.length) return { items: items, page: page, pageCount: 0, total: 0 };
    if (page > 1) return { items: [], page: page, pageCount: page, total: 0 };
  } catch (e) {
    if (typeof log !== "undefined") log.warn("vodshow 列表失败，回退 vodtype: " + e.message);
    if (page > 1) return { items: [], page: page, pageCount: page, total: 0 };
  }
  var body = get("/vodtype/" + encodeURIComponent(catId) + "/");
  // 落地页前部是全站 hero/近期推荐，优先取「最新X / X推荐」板块段，避免子分类串台
  var fallback = [], heads = [], hre = /<h2[^>]*>([\s\S]*?)<\/h2>/g, hm;
  while ((hm = hre.exec(body)) !== null) heads.push({ name: clean(hm[1]), start: hm.index, end: hre.lastIndex });
  for (var hi = heads.length - 1; hi >= 0; hi--) {
    if (!/最新|推荐/.test(heads[hi].name) || /近期|解说/.test(heads[hi].name)) continue;
    var seg = body.slice(heads[hi].end, hi + 1 < heads.length ? heads[hi + 1].start : body.length);
    var segItems = parseItems(seg, 60);
    if (segItems.length >= 10) { fallback = segItems; break; }
  }
  if (!fallback.length) fallback = parseItems(body, 60);
  return { items: fallback, page: 1, pageCount: 1, total: fallback.length };
}

function search(keyword, page) {
  if (!keyword) return { items: [], page: page, pageCount: 1, total: 0 };
  if (page > 1) return { items: [], page: page, pageCount: 1, total: 0 };
  // 站内快搜公开接口（搜索框同款）：JSONP 返回 {code:1, js: base64(JSON 数组)}
  var url = "https://kpdata.flixfiend.top/esearch/index?kw=" + encodeURIComponent(keyword) +
    "&callback=cb&ts=" + Date.now();
  var r = rawGet(url, BASE + "/");
  if (r.status !== 200) throw new Error("看片狂人搜索接口请求失败 HTTP " + r.status + "，请稍后重试或换源");
  var m = String(r.body).match(/cb\(([\s\S]*)\)\s*;?\s*$/);
  var data;
  try { data = JSON.parse(m ? m[1] : r.body); } catch (e) { throw new Error("看片狂人搜索接口返回异常，站点可能改版"); }
  if (!data || Number(data.code) !== 1 || !data.js) return { items: [], page: 1, pageCount: 1, total: 0 };
  var rows;
  try { rows = JSON.parse(crypto.base64Decode(data.js)); }
  catch (e) { throw new Error("看片狂人搜索结果解析失败，站点可能改版"); }
  var items = (rows || []).map(function (row) {
    var d = (row && row.data) || {};
    var poster = d.vod_imdb_poster || d.vod_douban_cover || d.vod_pic || "";
    return { id: String(row.id), title: d.vod_name || "", poster: poster ? abs(poster) : "",
      year: d.vod_year ? String(d.vod_year) : "", remarks: d.vod_update || d.vod_remarks || "" };
  }).filter(function (it) { return it.id && it.title; }).slice(0, 60);
  return { items: items, page: 1, pageCount: 1, total: items.length };
}

function detail(vodId) {
  var body = get("/voddetail/" + encodeURIComponent(vodId) + ".html");
  var t = body.match(/<title>([^<]+)<\/title>/);
  var title = t ? clean(t[1]).split(/\s+-\s+/)[0].trim() : ("影片 " + vodId);
  // 线路容器 al-episode-line：data-label 为线路名，容器内链接 /vodplay/{id}-{sid}-{nid}.html
  var lines = [], parts = body.split('class="al-episode-line"');
  for (var i = 1; i < parts.length; i++) {
    var seg = parts[i];
    var lab = seg.match(/data-label="([^"]*)"/);
    var eps = [], seenEp = {}, re = /href="(\/vodplay\/\d+-\d+-\d+\.html)"[^>]*>([^<]*)</g, m;
    while ((m = re.exec(seg)) !== null) {
      if (seenEp[m[1]]) continue;
      seenEp[m[1]] = 1;
      eps.push({ name: clean(m[2]) || "正片", id: m[1] });
    }
    if (eps.length) lines.push({ name: lab ? clean(lab[1]) : ("线路" + i), episodes: eps });
  }
  if (!lines.length) throw new Error("看片狂人详情页未解析到选集，可能需登录或站点改版");
  // VIP解析/超清为第三方 iframe 解析线路（无直链），排到最后
  lines.sort(function (a, b) {
    var av = /VIP解析|超清线路/.test(a.name) ? 1 : 0, bv = /VIP解析|超清线路/.test(b.name) ? 1 : 0;
    return av - bv;
  });
  var poster = "";
  var pm = body.match(/data-image-sources="\[&quot;([^&]+)&quot;/);
  if (pm && !/placeholder/.test(pm[1])) poster = abs(pm[1].replace(/\\\//g, "/"));
  var introM = body.match(/简介\s*(?:<[^>]+>)*([^<]{10,600})/);
  var dirM = body.match(/导演\s*(?:<[^>]+>)*([^<]{1,60})/);
  return { item: { id: String(vodId), title: title, poster: poster },
    director: dirM ? clean(dirM[1]) : "", intro: introM ? clean(introM[1]) : "", lines: lines };
}

function play(episodeId) {
  var id = String(episodeId);
  if (/^https?:\/\//.test(id) && /\.(m3u8|mp4)/.test(id))
    return { url: id, format: /\.mp4/.test(id) ? "mp4" : "hls", headers: { "Referer": BASE + "/", "User-Agent": UA } };
  var path = id + (id.indexOf("?") >= 0 ? "&embed=1" : "?embed=1");
  var body = get(path, BASE + "/");
  var m = body.match(/id="al-playback-config"[^>]*>([\s\S]*?)<\/script>/);
  var cfg = null;
  if (m) { try { cfg = JSON.parse(m[1]); } catch (e) {} }
  var url = cfg && cfg.url ? String(cfg.url) : "";
  if (!url) {
    var mm = body.match(/https?:\/\/[^"'\\ ]+\.m3u8[^"'\\ ]*/);
    if (mm) url = mm[0].replace(/\\\//g, "/");
  }
  if (!url) throw new Error("看片狂人该线路为第三方解析页，无直链，请换一条线路播放");
  if (!/^https?:\/\//.test(url)) url = abs(url);
  return { url: url, format: /\.mp4/.test(url) ? "mp4" : "hls",
    headers: { "Referer": BASE + "/", "User-Agent": UA } };
}
