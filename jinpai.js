/* @plugin
{
  "id": "com.crs84e.jinpai",
  "name": "金牌影院",
  "version": "1.0.0",
  "apiVersion": 1,
  "type": "js",
  "author": "JuTV",
  "description": "金牌影院 x8kb9k8.com（跳转 crs84e.com）公开页面插件：一级+类型二级分类、地区/年份/语言筛选、首页真实板块（正在热播/最新电影/最新电视剧/最新综艺/最新动漫/最新短剧）、搜索、详情选集，播放走站内公开签名接口取 m3u8 直链（游客取免登录清晰度，蓝光/高清需登录不在插件内绕过）",
  "minAppVersion": "1.2.0",
  "permissions": {
    "domains": [
      "crs84e.com",
      "*.crs84e.com",
      "x8kb9k8.com",
      "*.x8kb9k8.com",
      "*.3688baihuo.com",
      "*.kqgfbs.com"
    ],
    "cookie": true,
    "storage": false
  },
  "config": [
    {
      "key": "baseUrl",
      "label": "站点地址",
      "type": "text",
      "default": "https://crs84e.com"
    }
  ]
}
*/
// 金牌影院（www.x8kb9k8.com 跳转 crs84e.com）JS 单文件插件，2026-12-27 实测。
// 只用公开页面/接口，不绕登录/付费/验证码；播放 CDN 域名会轮换，白名单含实测域名。
// 实测要点：
// - Next.js SSR：卡片 img src 是站点 logo 占位图，真实海报/备注/评分在页面 RSC
//   数据里（vodId/vodName/vodPic/vodRemarks/vodDoubanScore），按 vodId 建映射补全。
// - 分类 /vod/show/id/{id}[/class/类型][/area/地区][/year/年份][/lang/语言]/page/{页}
// - 搜索 /vod/search/{关键词}（SSR 一次给全，pageCount=1）
// - 详情选集在 RSC episodeList[{nid,name}]；播放接口
//   GET /api/mw-movie/anonymous/v2/video/episode/url?clientType=1&id=&nid=
//   需应用签名头 sign/t/deviceId：sign=SHA1(MD5(排序参数&key=站内公开signKey&t=毫秒))
//   （signKey 为站内前端公开常量）。返回多清晰度，游客取 needLogin=false 的最高档。

var BASE = "https://crs84e.com";
var UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120 Safari/537.36";
var CATS = [
  { id: "1", name: "电影" }, { id: "2", name: "电视剧" }, { id: "3", name: "综艺" },
  { id: "4", name: "动漫" }, { id: "88", name: "短剧" }
];
function init(cfg) { if (cfg && cfg.baseUrl) BASE = String(cfg.baseUrl).replace(/\/$/, ""); return { name: "金牌影院" }; }

function get(path, ref, extraHeaders) {
  var url = path.indexOf("http") === 0 ? path : BASE + path;
  var headers = { "User-Agent": UA, "Referer": ref || (BASE + "/") };
  if (extraHeaders) for (var k in extraHeaders) headers[k] = extraHeaders[k];
  var r = http.get(url, { headers: headers });
  if (r.status === 403) throw new Error("金牌影院触发站点安全验证（HTTP 403），请稍后重试或换源");
  if (r.status !== 200) throw new Error("金牌影院请求失败 HTTP " + r.status + "，站点可能改版或暂时不可达");
  return r.body;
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

// RSC 数据映射：vodId -> {poster, remarks, score, year}
function rscMap(body) {
  var map = {}, re = /vodId\\":(\d+),[\s\S]{0,700}?vodPic\\":\\"([^\\"]*)\\"/g, m;
  while ((m = re.exec(body)) !== null) {
    if (map[m[1]]) continue;
    var seg = body.slice(m.index, m.index + 1600);
    var rem = seg.match(/vodRemarks\\":\\"([^\\"]*)\\"/);
    var score = seg.match(/vodDoubanScore\\":([\d.]+)/);
    var pub = seg.match(/vodPubdate\\":\\"(\d{4})/);
    map[m[1]] = { poster: m[2] || "", remarks: rem ? rem[1] : "",
      score: score ? score[1] : "", year: pub ? pub[1] : "" };
  }
  return map;
}

function parseItems(body, limit) {
  var map = rscMap(body);
  var items = [], seen = {}, re = /href="\/detail\/(\d+)"/g, m;
  limit = limit || 60;
  while ((m = re.exec(body)) !== null) {
    var id = m[1];
    if (seen[id]) continue;
    var seg = body.slice(m.index, m.index + 6000);
    var altM = seg.match(/<img[^>]*alt="([^"]{1,80})"/);
    var nameM = seg.match(/class="title-names?"[^>]*>([^<]{1,80})</);
    var title = altM ? clean(altM[1]) : (nameM ? clean(nameM[1]) : "");
    if (!title) continue;
    seen[id] = true;
    var info = map[id] || {};
    var remM = seg.match(/class="remarks"[^>]*>([^<]{1,30})</);
    var scoreM = seg.match(/class="[^"]*title-pf"[^>]*>([\d.]+)</);
    var item = { id: id, title: title, poster: info.poster ? abs(info.poster) : "",
      remarks: info.remarks || (remM ? clean(remM[1]) : "") };
    if (info.year) item.year = info.year;
    var score = info.score || (scoreM ? scoreM[1] : "");
    if (score && score !== "0.0") item.score = score;
    items.push(item);
    if (items.length >= limit) break;
  }
  return items;
}

// 分类树：各一级分类 /vod/show/id/{id} 筛选区真实链接。
// class=类型作 children；area/year/lang 作 filters。
function buildTree() {
  return CATS.map(function (c) {
    var cat = { id: c.id, name: c.name, children: [], filters: {} };
    try {
      var body = get("/vod/show/id/" + c.id);
      var re = /href="\/vod\/show\/id\/(\d+)\/(class|area|year|lang)\/([^"]+)"[^>]*>([^<]{1,16})</g, m, seen = {};
      var dimName = { area: "地区", year: "年份", lang: "语言" };
      while ((m = re.exec(body)) !== null) {
        if (m[1] !== c.id) continue;
        var val = m[3], name = clean(m[4]);
        try { val = decodeURIComponent(val); } catch (e) {}
        if (!name || name === "全部") continue;
        if (m[2] === "class") {
          if (!seen[val]) { seen[val] = 1; cat.children.push({ id: c.id + "|class|" + val, name: name }); }
        } else {
          var dim = dimName[m[2]];
          if (!cat.filters[dim]) cat.filters[dim] = [];
          if (cat.filters[dim].indexOf(name) < 0) cat.filters[dim].push(name);
        }
      }
    } catch (e) { if (typeof log !== "undefined") log.warn("分类树抓取失败 " + c.name + ": " + e.message); }
    cat.children.forEach(function (ch) { ch.filters = cat.filters; });
    return cat;
  });
}

// 首页板块：站内真实板块标题链接（正在热播/最新电影/最新电视剧/最新综艺/最新动漫/最新短剧），
// 按标题切分；体育直播/新片预告无影片条目自动跳过。
function parseSections(body) {
  var heads = [], re = /<a class="title" href="[^"]+"><span>([^<]{2,16})<\/span>/g, m;
  while ((m = re.exec(body)) !== null) heads.push({ name: clean(m[1]), start: m.index, end: re.lastIndex });
  var sections = [];
  for (var i = 0; i < heads.length; i++) {
    var seg = body.slice(heads[i].end, i + 1 < heads.length ? heads[i + 1].start : body.length);
    var items = parseItems(seg, 30);
    if (heads[i].name && items.length) sections.push({ name: heads[i].name, items: items });
  }
  return sections;
}

function home() {
  var body = get("/");
  var items = parseItems(body);
  if (!items.length) throw new Error("金牌影院首页未解析到影片，站点可能改版或触发验证");
  return { categories: buildTree(), items: items, sections: parseSections(body) };
}

function category(catId, page, filters) {
  filters = filters || {};
  var parts = String(catId).split("|");
  var path = "/vod/show/id/" + encodeURIComponent(parts[0]);
  if (parts[1] === "class" && parts[2]) path += "/class/" + encodeURIComponent(parts[2]);
  if (filters["地区"]) path += "/area/" + encodeURIComponent(filters["地区"]);
  if (filters["年份"]) path += "/year/" + encodeURIComponent(filters["年份"]);
  if (filters["语言"]) path += "/lang/" + encodeURIComponent(filters["语言"]);
  if (page > 1) path += "/page/" + page;
  var items = parseItems(get(path));
  return { items: items, page: page, pageCount: items.length ? 0 : page, total: 0 };
}

function search(keyword, page) {
  if (!keyword) return { items: [], page: page, pageCount: 1, total: 0 };
  if (page > 1) return { items: [], page: page, pageCount: 1, total: 0 };
  var items = parseItems(get("/vod/search/" + encodeURIComponent(keyword)));
  return { items: items, page: 1, pageCount: 1, total: items.length };
}

function detail(vodId) {
  var body = get("/detail/" + encodeURIComponent(vodId));
  var nameM = body.match(/vodName\\":\\"([^\\"]+)\\"/);
  var t = body.match(/<title>([^<]+)<\/title>/);
  var title = nameM ? nameM[1] : (t ? clean(t[1]).split("_")[0] : ("影片 " + vodId));
  var og = body.match(/property="og:image" content="([^"]+)"/);
  // 选集：RSC episodeList[{nid,name,playUrl:null}]
  var eps = [], seen = {}, re = /\{\\"nid\\":(\d+),\\"name\\":\\"([^\\"]*)\\"/g, m;
  while ((m = re.exec(body)) !== null) {
    if (seen[m[1]]) continue;
    seen[m[1]] = 1;
    var epName = m[2] || "正片";
    if (/^\d+$/.test(epName)) epName = "第" + epName + "集";
    eps.push({ name: epName, id: String(vodId) + "|" + m[1] });
  }
  if (!eps.length) throw new Error("金牌影院详情页未解析到选集，可能需登录或站点改版");
  var introM = body.match(/《[^》]+》简介：(?:<[^>]+>)*([^<]{10,600})/);
  var dirM = body.match(/是由([^<]{1,40})导演/);
  var actM = body.match(/property="video:actor" content="([^"]+)"/g);
  var actors = "";
  if (actM) actors = actM.map(function (s) {
    var mm = s.match(/content="([^"]+)"/); return mm ? mm[1] : "";
  }).filter(function (s) { return s; }).join(",");
  return { item: { id: String(vodId), title: title, poster: og ? abs(og[1]) : "" },
    director: dirM ? clean(dirM[1]) : "", actors: actors,
    intro: introM ? clean(introM[1]) : "",
    lines: [{ name: "金牌影院", episodes: eps }] };
}

function play(episodeId) {
  var id = String(episodeId);
  if (/^https?:\/\//.test(id) && /\.(m3u8|mp4)/.test(id))
    return { url: id, format: /\.mp4/.test(id) ? "mp4" : "hls", headers: { "Referer": BASE + "/", "User-Agent": UA } };
  var parts = id.split("|");
  if (parts.length !== 2) throw new Error("金牌影院选集标识异常，请重新进入详情页");
  var params = { clientType: "1", id: parts[0], nid: parts[1] };
  var ts = String(Date.now());
  var sorted = Object.keys(params).sort().map(function (k) { return k + "=" + params[k]; }).join("&");
  var signStr = sorted + "&key=cb808529bae6b6be45ecfab29a4889bc&t=" + ts;
  var sign = crypto.sha1(crypto.md5(signStr));
  var url = "/api/mw-movie/anonymous/v2/video/episode/url?clientType=1&id=" +
    encodeURIComponent(parts[0]) + "&nid=" + encodeURIComponent(parts[1]);
  var body = get(url, BASE + "/vod/play/" + parts[0] + "/sid/" + parts[1], {
    "client-type": "1", "t": ts, "sign": sign,
    "deviceId": "123e4567-e89b-42d3-a456-426614174000", "authorization": ""
  });
  var d;
  try { d = JSON.parse(body); } catch (e) { throw new Error("金牌影院播放接口返回异常，站点可能改版"); }
  var list = (d && d.data && d.data.list) || [];
  if (!list.length) throw new Error("金牌影院未取到播放地址，可能需登录或站点改版，请换集重试");
  // 游客取免登录的最高清晰度；全部需登录时取最低档（站内游客逻辑同款）
  var free = list.filter(function (x) { return x.url && !x.needLogin; });
  var pool = free.length ? free : list.filter(function (x) { return x.url; });
  pool.sort(function (a, b) {
    return free.length ? (b.resolution || 0) - (a.resolution || 0)
                       : (a.resolution || 0) - (b.resolution || 0);
  });
  var pick = pool[0];
  if (!pick) throw new Error("金牌影院未取到播放地址，可能需登录或站点改版，请换集重试");
  return { url: pick.url, format: /\.mp4/.test(pick.url) ? "mp4" : "hls",
    headers: { "Referer": BASE + "/", "User-Agent": UA } };
}
