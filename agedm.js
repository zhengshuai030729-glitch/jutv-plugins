/* @plugin
{
  "id": "io.agedm.age",
  "name": "AGE动漫",
  "version": "1.0.0",
  "apiVersion": 1,
  "type": "js",
  "author": "JuTV",
  "description": "AGE动漫 agedm.io 公开页面插件：TV/剧场版/OVA一级+类型二级分类、地区/年份/季度/状态/排序筛选、首页本周放送/最近更新板块、搜索、详情多线路选集（非凡/暴风/无尽/红牛/计算云，西瓜线为WASM加密不展示），播放页解析 m3u8 直链",
  "minAppVersion": "1.2.0",
  "permissions": {
    "domains": [
      "agedm.io", "*.agedm.io", "*.wuzhoupai.com", "*.aqdstatic.com",
      "*.baidu.com", "*.bdxiguaimg.com",
      "*.ffzy-plays50.com", "*.ffzy-plays.com", "*.ffzy-online6.com",
      "*.xluuss.com", "*.bfvvs.com", "*.gsuus.com", "*.ukubf5.com",
      "*.jisuzyv.com", "*.fengbao15.com", "*.yzzy33-play.vip", "*.yzzy37-play.vip",
      "*.phimgood.com", "*.lfthirtytwo.com", "*.sbjxc.com", "*.vvvip-plays33.cc",
      "*.cdn1.vip", "*.mtzy2.com"
    ],
    "cookie": true,
    "storage": false
  },
  "config": [
    { "key": "baseUrl", "label": "站点地址", "type": "text", "default": "https://www.agedm.io" }
  ]
}
*/
// AGE动漫（agedm.io）JS 单文件插件，只用公开页面，不绕登录/付费/验证码。
// 播放：/play/{id}/{线路}/{集} 页内 iframe（wuzhoupai 云播放器）含 var Vurl 直链。
// 播放 CDN 域名会轮换，白名单含实测与常见资源站域名。

var BASE = "https://www.agedm.io";
var UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120 Safari/537.36";
var TAGS = ["搞笑","运动","励志","热血","战斗","竞技","校园","青春","爱情","恋爱","冒险","后宫","百合","治愈","萝莉","魔法","悬疑","推理","奇幻","科幻","游戏","神魔","恐怖","血腥","机战","战争","犯罪","历史","社会","职场","剧情","伪娘","耽美","童年","教育","亲子","真人","歌舞","肉番","美少女","轻小说","吸血鬼","女性向","泡面番","欢乐向"];
var LINE_NAMES = ["西瓜", "非凡", "暴风", "无尽", "红牛", "计算云"];

function init(cfg) { if (cfg && cfg.baseUrl) BASE = String(cfg.baseUrl).replace(/\/$/, ""); return { name: "AGE动漫" }; }
function clean(s) {
  return String(s || "").replace(/<[^>]*>/g, "").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/\s+/g, " ").trim();
}
function get(path, ref) {
  var url = path.indexOf("http") === 0 ? path : BASE + path;
  var r = http.get(url, { headers: { "User-Agent": UA, "Referer": ref || (BASE + "/") } });
  if (r.status !== 200) throw new Error("AGE动漫请求失败 HTTP " + r.status + "，站点可能改版或暂时不可达");
  return r.body;
}
function parseItems(body, limit) {
  var items = [], seen = {};
  // 首页卡片/放送列表：链接文本为标题；目录页：a[title] 包海报
  var re = /<a href="https?:\/\/[^"]*\/detail\/(\d+)"([^>]*)>([^<]*)<\/a>/g, m;
  limit = limit || 60;
  while ((m = re.exec(body)) !== null) {
    var id = m[1];
    var titleAttr = (m[2].match(/title="([^"]+)"/) || [])[1] || "";
    var title = clean(titleAttr || m[3]);
    if (seen[id] || !title || /资源详情|在线播放/.test(title)) continue;
    var seg = body.slice(Math.max(0, m.index - 900), m.index + 700);
    var imgM = body.slice(m.index, m.index + 700).match(/data-original="([^"]+)"/);
    // 海报取卡片内最后一张 data-original（目录页在链接内、首页在链接前）
    var imgs = seg.match(/data-original="([^"]+)"/g) || [];
    var poster = "";
    if (titleAttr && imgM) poster = imgM[1];
    else if (imgs.length) poster = imgs[imgs.length - 1].match(/data-original="([^"]+)"/)[1];
    poster = poster.replace(/&amp;/g, "&");
    if (!poster) poster = "https://cdn.aqdstatic.com:966/age/covers/" + id + ".jpg";
    var remM = seg.match(/video_item--info[^"]*">([^<]+)</) || seg.match(/video_play_status[^"]*">([^<]+)</)
      || body.slice(m.index, m.index + 500).match(/title_sub[^"]*">([^<]+)</);
    seen[id] = true;
    items.push({ id: id, title: title, poster: poster, remarks: remM ? clean(remM[1]) : "" });
    if (items.length >= limit) break;
  }
  return items;
}
function filters() {
  var years = [];
  for (var y = 2026; y >= 2000; y--) years.push(String(y));
  years.push("2000以前");
  return {
    "地区": ["日本", "中国", "欧美"], "年份": years,
    "季度": ["1月", "4月", "7月", "10月"], "状态": ["连载", "完结", "未播放"],
    "排序": ["时间排序", "点击量"]
  };
}
function home() {
  var body = get("/");
  var f = filters();
  var categories = ["TV", "剧场版", "OVA"].map(function (t) {
    return {
      id: t, name: t, filters: f,
      children: TAGS.map(function (tag) { return { id: t + "|" + tag, name: tag, filters: f }; })
    };
  });
  var sections = [];
  // 首页顺序：最近更新（卡片）→ 本周放送列表 → 最近更新（文本列表），取前两块
  var pos = [
    { name: "最近更新", idx: body.indexOf("最近更新") },
    { name: "本周放送列表", idx: body.indexOf("本周放送列表") },
    { name: "最近更新", idx: body.lastIndexOf("最近更新") }
  ].filter(function (x) { return x.idx >= 0; })
    .sort(function (a, b) { return a.idx - b.idx; }).slice(0, 2);
  for (var i = 0; i < pos.length; i++) {
    var seg = body.slice(pos[i].idx, i + 1 < pos.length ? pos[i + 1].idx : body.length);
    var items = parseItems(seg, 30);
    if (items.length) sections.push({ name: pos[i].name, items: items });
  }
  var all = parseItems(body, 60);
  if (!all.length) throw new Error("AGE动漫首页未解析到影片，站点可能改版或触发验证");
  if (!sections.length) sections = [{ name: "最近更新", items: all.slice(0, 30) }];
  return { categories: categories, items: sections[sections.length - 1].items, sections: sections };
}
function category(catId, page, flt) {
  flt = flt || {};
  var parts = String(catId).split("|");
  var type = parts[0] || "all", tag = parts[1] || "all";
  var year = flt["年份"] || "all";
  var order = flt["排序"] === "点击量" ? "点击量" : "time";
  var area = flt["地区"] || "all";
  var season = flt["季度"] ? flt["季度"].replace("月", "") : "all";
  var status = flt["状态"] || "all";
  var seg = [type, year, "all", tag, "all", order, page, area, season, status]
    .map(function (x) { return encodeURIComponent(x); }).join("-");
  var items = parseItems(get("/catalog/" + seg), 60);
  return { items: items, page: page, pageCount: items.length ? 0 : page, total: 0 };
}
function search(keyword, page) {
  if (!keyword) return { items: [], page: page, pageCount: 1, total: 0 };
  if (page > 1) return { items: [], page: page, pageCount: 1, total: 0 };
  var body = get("/search?query=" + encodeURIComponent(keyword));
  var items = [], seen = {};
  var re = /href="https?:\/\/[^"]*\/detail\/(\d+)"/g, m;
  // 搜索结果卡片结构与首页不同：按 detail 链接切段取标题/海报
  var hits = [];
  while ((m = re.exec(body)) !== null) if (!seen[m[1]]) { seen[m[1]] = true; hits.push({ id: m[1], idx: m.index }); }
  hits.forEach(function (h, i) {
    var seg = body.slice(h.idx, i + 1 < hits.length ? hits[i + 1].idx : h.idx + 3000);
    var t = seg.match(/class="[^"]*(?:title|name)[^"]*"[^>]*>([^<]{1,60})</) || seg.match(/<h\d[^>]*>([^<]{1,60})</) || seg.match(/alt="([^"]{1,60})"/);
    var img = seg.match(/data-original="([^"]+)"/) || seg.match(/<img[^>]*src="([^"]+)"/);
    var title = t ? clean(t[1]) : "";
    if (title) items.push({ id: h.id, title: title, poster: img ? img[1].replace(/&amp;/g, "&") : "" });
  });
  if (!items.length) items = parseItems(body, 60);
  return { items: items, page: 1, pageCount: 1, total: items.length };
}
function detail(vodId) {
  var body = get("/detail/" + encodeURIComponent(vodId));
  var titleM = body.match(/video_detail_title">([^<]+)</);
  var title = titleM ? clean(titleM[1]) : ("影片 " + vodId);
  var posterM = body.match(/video_detail_cover[\s\S]{0,600}?data-original="([^"]+)"/)
    || body.match(/property="og:image" content="([^"]+)"/);
  var introM = body.match(/video_detail_desc[^"]*">([\s\S]*?)<\/div>/);
  var lineMap = {}, order = [];
  var re = /href="(\/play\/\d+\/(\d+)\/\d+)"[^>]*>([^<]*)</g, m;
  while ((m = re.exec(body)) !== null) {
    var sid = m[2];
    if (!lineMap[sid]) { lineMap[sid] = []; order.push(sid); }
    var dup = false;
    for (var i = 0; i < lineMap[sid].length; i++) if (lineMap[sid][i].id === m[1]) dup = true;
    if (!dup) lineMap[sid].push({ name: clean(m[3]) || "正片", id: m[1] });
  }
  // 西瓜线（sid=1）直链为 WASM 混淆加密，沙箱内无法解密，不展示该线路
  var lines = order.filter(function (sid) { return sid !== "1"; }).map(function (sid) {
    return { name: LINE_NAMES[Number(sid) - 1] || ("线路" + sid), episodes: lineMap[sid] };
  }).filter(function (l) { return l.episodes.length; });
  if (!lines.length) throw new Error("AGE动漫详情页未解析到选集，可能需登录或站点改版");
  return {
    item: { id: String(vodId), title: title, poster: posterM ? posterM[1].replace(/&amp;/g, "&") : "" },
    intro: introM ? clean(introM[1]) : "", lines: lines
  };
}
function play(episodeId) {
  var id = String(episodeId);
  if (/^https?:\/\//.test(id) && /\.(m3u8|mp4)/.test(id))
    return { url: id, format: /\.mp4/.test(id) ? "mp4" : "hls", headers: { "Referer": BASE + "/", "User-Agent": UA } };
  var body = get(id, BASE + "/");
  var frame = body.match(/<iframe[^>]*src="([^"]+)"/);
  var url = "";
  var direct = body.match(/var Vurl\s*=\s*"([^"]+)"/);
  if (direct) url = direct[1];
  if (!url && frame) {
    var fbody = get(frame[1].replace(/&amp;/g, "&"), BASE + "/");
    var vm = fbody.match(/var Vurl\s*=\s*"([^"]+)"/) || fbody.match(/https?:\/\/[^"'\\ ]+\.m3u8[^"'\\ ]*/);
    if (vm) url = vm[1] || vm[0];
  }
  if (!url) throw new Error("AGE动漫播放页未找到直链，可能需登录/验证或站点改版，请换线路");
  url = url.replace(/\\\//g, "/");
  return {
    url: url, format: /\.mp4(\?|$)/.test(url) ? "mp4" : "hls",
    headers: { "Referer": BASE + "/", "User-Agent": UA }
  };
}
