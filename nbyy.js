/* @plugin
{
  "id": "cc.nbyy.mud",
  "name": "泥巴影院",
  "version": "1.0.2",
  "apiVersion": 1,
  "type": "js",
  "author": "JuTV",
  "description": "泥巴影院 nbyy.cc 公开页面插件：首页板块（电影/电视剧/综艺/动漫）、二级分类（类型）+地区/年份筛选、搜索、详情选集，播放为公开 m3u8 直链",
  "minAppVersion": "1.2.0",
  "permissions": {
    "domains": ["nbyy.cc", "*.nbyy.cc", "*.ffzy-plays50.com", "*.ffzy-online6.com", "*.ffzy-play2.com", "*.ffzy-play10.com", "*.xluuss.com", "*.bfvvs.com", "*.gsuus.com", "*.ukubf5.com", "*.jisuzyv.com", "*.fengbao15.com", "*.qqqrst.com", "*.lz-cdn3.com", "*.cdnlz2.com", "*.lfthirtytwo.com", "*.ijycnd.com", "*.ppqrrs.com", "*.modujx11.com", "bfikuncdn.com", "*.bfikuncdn.com", "*.baofeng9.com", "*.rstu6.com", "*.wgslsw.com", "*.suonizy-youku.com"],
    "cookie": true,
    "storage": false
  },
  "config": [
    { "key": "baseUrl", "label": "站点地址", "type": "text", "default": "https://www.nbyy.cc" }
  ]
}
*/
// 泥巴影院（nbyy.cc）JS 单文件插件
// 结构逆向结论（公开页面 + 实测，非 MacCMS，api.php/provide/vod 404）：
// - 分类 /class.html?channel=movie|tv|show|anime；列表分页 /filter.html?channel=X&page=N
// - 二级分类（2026-12-27 抓四频道 class 页实测）：类型 showtype、地区 region 均为站内真实链接参数，
//   如 /filter.html?channel=movie&showtype=dong-zuo、&region=cn，可叠加分页；各频道类型/地区表不同
//   （如电视剧惊悚=jing-song、电影惊悚=jing-xiong，新马/新马泰），下表逐频道照站内链接抄录。
//   年份 year 站内 UI 未露出链接，但接口实测生效：year=2024/2025/1999 结果集互不重叠、
//   year=abcd 返回空、与 showtype+region 可叠加，故作年份筛选（当年~2010）。
//   子分类 id 编码 "channel|showtype"（如 movie|dong-zuo），一级 id 仍为 channel 兼容旧版。
// - 首页板块（2026-12-27 实抓首页确认）：h2.qy-mod-title > span.qy-mod-text 依次为
//   电影/电视剧/综艺/动漫（站内无最新/热门前缀，如实照抄），条目 24/24/12/12；
//   home() sections 按板块标题切分首页 HTML 后逐段 parseItems，海报/标题/id 与列表一致。
// - 搜索 /search.html?keyword=词&page=N；详情 /detail/{id}.html，海报 /imgs1/{id}.jpg
// - 选集在详情页 #play_list_0 li[slug]；播放 GET /d0vod/{id}[-{slug}] 返回 {aps:[{pd:m3u8直链,ss:线路标识}]}
// - 只用公开页面，不绕登录/付费/验证码。播放 CDN 域名会轮换，白名单已含实测常见域名，
//   若某线路域名未声明被拦截，换一集/重试（aps 含多条线路，play 优先选白名单内直链）。
var BASE = "https://www.nbyy.cc";
var UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120 Safari/537.36";
// [code, 名称]，顺序同站内 class 页
var CHANNELS = [
  { id: "movie", name: "电影",
    types: [["mao-xian","冒险"],["ju-qing","剧情"],["dong-zuo","动作"],["dong-hua","动画电影"],["tong-xing","同性"],["xi-ju","喜剧"],["qi-huan","奇幻"],["kong-bu","恐怖"],["xuan-yi","悬疑"],["jing-xiong","惊悚"],["zhan-zheng","战争"],["ge-wu","歌舞"],["zhan-nan","灾难"],["ai-qing","爱情"],["fan-zui","犯罪"],["ke-huan","科幻"],["jing-dian","经典"]],
    regions: [["cn","大陆"],["hk","香港"],["tw","台湾"],["jp","日本"],["kr","韩国"],["west","欧美"],["th","泰国"],["sg-my-th","新马"]] },
  { id: "tv", name: "电视剧",
    types: [["ju-qing","剧情"],["dong-zuo","动作"],["li-shi","历史"],["mao-xian","历险"],["gu-zhuang","古装"],["tong-xing","同性"],["xi-ju","喜剧"],["qi-huan","奇幻"],["jia-ting","家庭"],["xuan-yi","悬疑"],["jing-song","惊悚"],["zhan-zheng","战争"],["wu-xia","武侠"],["ai-qing","爱情"],["xuan-huan","玄幻"],["ke-huan","科幻"],["chuan-yue","穿越"],["zui-an","罪案"],["jing-fei","警匪"],["die-zhan","谍战"],["qing-chun","青春"]],
    regions: [["cn","大陆"],["hk","香港"],["tw","台湾"],["jp","日本"],["kr","韩国"],["west","欧美"],["sg-my-th","新马泰"]] },
  { id: "show", name: "综艺",
    types: [["gao-xiao","搞笑"],["zhen-ren-xiu","真人秀"],["tuo-kou-xiu","脱口秀"]],
    regions: [["cn","大陆"],["kr","韩国"],["west","欧美"]] },
  { id: "anime", name: "动漫",
    types: [["mao-xian","冒险"],["movie","动画电影"],["tui-li","推理"],["xiao-yuan","校园"],["zhi-yu","治愈"],["pao-mian","泡面"],["re-xue","热血"],["ke-huan","科幻"],["mo-huan","魔幻"]],
    regions: [["cn","大陆"],["jp","日本"],["west","欧美"]] }
];

function channelOf(id) {
  for (var i = 0; i < CHANNELS.length; i++) if (CHANNELS[i].id === id) return CHANNELS[i];
  return CHANNELS[0];
}
function yearValues() {
  var y = 2026;
  try { y = new Date(time.now()).getFullYear(); } catch (e) { /* 沙箱无 time 时用固定值 */ }
  var out = [];
  for (var i = y; i >= 2010; i--) out.push(String(i));
  return out;
}
function filtersOf(ch) {
  return {
    "地区": ch.regions.map(function (r) { return r[1]; }),
    "年份": yearValues()
  };
}
function buildCategories() {
  return CHANNELS.map(function (ch) {
    var f = filtersOf(ch);
    return {
      id: ch.id, name: ch.name, filters: f,
      children: ch.types.map(function (t) {
        return { id: ch.id + "|" + t[0], name: t[1], filters: f };
      })
    };
  });
}
function filterValue(filters, key) {
  var v = filters ? filters[key] : "";
  if (v && typeof v === "object" && v.length) v = v[0];
  v = v == null ? "" : String(v);
  return v === "全部" ? "" : v;
}
// 站点偶发把越界页返回成上一页内容：整页与上一页全重复时视为空页，避免宿主无限翻页
var lastPage = {};
function guardRepeatPage(key, page, items) {
  var prev = lastPage[key];
  var ids = {};
  items.forEach(function (i) { ids[i.id] = true; });
  lastPage[key] = { page: page, ids: ids };
  if (prev && prev.page !== page && items.length &&
      items.every(function (i) { return prev.ids[i.id]; })) return [];
  return items;
}

function init(cfg) {
  if (cfg && cfg.baseUrl) BASE = String(cfg.baseUrl).replace(/\/$/, "");
  return { name: "泥巴影院" };
}

function get(path, referer) {
  var r = http.get(BASE + path, { headers: { "User-Agent": UA, "Referer": referer || (BASE + "/") } });
  if (r.status !== 200) throw new Error("泥巴影院请求失败 HTTP " + r.status + "，站点可能改版或暂时不可达");
  return r.body;
}

function clean(s) {
  return String(s || "").replace(/<[^>]*>/g, "").replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"').replace(/\s+/g, " ").trim();
}

// 解析列表页：以 /detail/{id}.html 锚点为中心，取 img alt 作标题、label-score 作评分
function parseItems(body) {
  var items = [], seen = {};
  var re = /href="\/detail\/(\d+)\.html"[^>]*>([\s\S]{0,2600}?)(?=href="\/detail\/\d+\.html"|<\/ul>|<\/body>)/g;
  var m;
  while ((m = re.exec(body)) !== null) {
    var id = m[1];
    if (seen[id]) continue;
    var seg = m[2];
    var alt = seg.match(/<img[^>]*alt="([^"]*)"/);
    var titleAttr = seg.match(/title="([^"]+)"/);
    var title = clean(alt && alt[1] ? alt[1] : (titleAttr ? titleAttr[1] : ""));
    if (!title) continue;
    seen[id] = true;
    var score = seg.match(/label-score"[^>]*>([\d.]+)</);
    var label = seg.match(/qy-mod-label"[^>]*>([^<]*)</);
    items.push({
      id: id,
      title: title,
      poster: BASE + "/imgs1/" + id + ".jpg",
      score: score ? score[1] : "",
      remarks: label ? clean(label[1]) : ""
    });
    if (items.length >= 60) break;
  }
  return items;
}

// 首页板块：以 h2.qy-mod-title 内的 span.qy-mod-text 为站内实际板块名
// （电影/电视剧/综艺/动漫），板块条目为该标题后至下一板块标题间的列表项
function parseSections(body) {
  var re = /<h2[^>]*class="qy-mod-title"[^>]*>[\s\S]*?<span class="qy-mod-text"[^>]*>([^<]+)<\/span>/g;
  var heads = [], m;
  while ((m = re.exec(body)) !== null) heads.push({ name: clean(m[1]), start: m.index });
  var sections = [];
  for (var i = 0; i < heads.length; i++) {
    var end = i + 1 < heads.length ? heads[i + 1].start : body.length;
    var items = parseItems(body.slice(heads[i].start, end));
    if (heads[i].name && items.length) {
      sections.push({ name: heads[i].name, items: items.slice(0, 40) });
    }
  }
  return sections;
}

function home() {
  var body = get("/");
  var items = parseItems(body);
  if (!items.length) throw new Error("泥巴影院首页未解析到影片，站点可能改版");
  return { categories: buildCategories(), items: items, sections: parseSections(body) };
}

function category(catId, page, filters) {
  var parts = String(catId || "movie").split("|");
  var ch = channelOf(parts[0]);
  var showtype = parts[1] || "";
  var path = "/filter.html?channel=" + encodeURIComponent(ch.id);
  if (showtype) path += "&showtype=" + encodeURIComponent(showtype);
  var area = filterValue(filters, "地区");
  if (area) {
    for (var i = 0; i < ch.regions.length; i++) {
      if (ch.regions[i][1] === area) { path += "&region=" + ch.regions[i][0]; break; }
    }
  }
  var year = filterValue(filters, "年份");
  if (/^\d{4}$/.test(year)) path += "&year=" + year;
  var items = guardRepeatPage(path, page, parseItems(get(path + "&page=" + page)));
  return { items: items, page: page, pageCount: items.length ? 0 : page, total: 0 };
}

function search(keyword, page) {
  if (!keyword) return { items: [], page: page, pageCount: 1, total: 0 };
  var items = guardRepeatPage("search:" + keyword, page,
    parseItems(get("/search.html?keyword=" + encodeURIComponent(keyword) + "&page=" + page)));
  return { items: items, page: page, pageCount: items.length ? 0 : page, total: 0 };
}

function field(body, name) {
  var re = new RegExp(name + ":\\s*</em>[\\s\\S]*?content-paragraph\">([\\s\\S]*?)</span>");
  var m = body.match(re);
  return m ? clean(m[1]) : "";
}

function detail(vodId) {
  var body = get("/detail/" + vodId + ".html");
  var t = body.match(/<title>([^<]*?)\s*-\s*泥巴影院/);
  var title = t ? clean(t[1]) : ("影片 " + vodId);
  var eps = [], seen = {};
  var listM = body.match(/id="play_list_0"([\s\S]*?)<\/ul>/);
  if (listM) {
    var re = /slug="([^"]*)"[^>]*>\s*<a[^>]*>([^<]*)<\/a>/g, m;
    while ((m = re.exec(listM[1])) !== null) {
      var slug = m[1], name = clean(m[2]) || slug;
      if (seen[slug]) continue;
      seen[slug] = true;
      eps.push({ name: name, id: vodId + "|" + slug });
    }
  }
  if (!eps.length) eps.push({ name: "正片", id: vodId + "|" });
  // 剧集站内为倒序（新集在前），集数型名称时反转为正序方便连播
  if (eps.length > 1 && /第\d+集/.test(eps[0].name)) eps.reverse();
  return {
    item: { id: String(vodId), title: title, poster: BASE + "/imgs1/" + vodId + ".jpg" },
    director: field(body, "导演"),
    actors: field(body, "主演"),
    intro: field(body, "简介"),
    lines: [{ name: "泥巴影院", episodes: eps }]
  };
}

// 多线路选活链：CDN 域名轮换且部分线路已失效（实测 444/404/超时），
// 优先白名单内域名，逐条探活（最多 4 条、每条 3 秒），全灭则回退首条
var CDN_ALLOW = ["ffzy-plays50.com","ffzy-online6.com","ffzy-play2.com","ffzy-play10.com",
  "xluuss.com","bfvvs.com","gsuus.com","ukubf5.com","jisuzyv.com","fengbao15.com",
  "qqqrst.com","lz-cdn3.com","cdnlz2.com","lfthirtytwo.com","ijycnd.com","ppqrrs.com",
  "modujx11.com","bfikuncdn.com","baofeng9.com","rstu6.com","wgslsw.com","suonizy-youku.com"];
function pickPlayUrl(urls) {
  function allowed(u) {
    return CDN_ALLOW.some(function (d) {
      return u.indexOf("." + d + "/") > -1 || u.indexOf("//" + d + "/") > -1;
    });
  }
  var sorted = urls.slice().sort(function (a, b) {
    return (allowed(b) ? 1 : 0) - (allowed(a) ? 1 : 0);
  });
  for (var i = 0; i < Math.min(sorted.length, 4); i++) {
    try {
      var r = http.get(sorted[i], {
        headers: { "User-Agent": UA, "Referer": BASE + "/" }, timeout: 3000
      });
      if (r.status === 200 && (/\.mp4/.test(sorted[i]) || r.body.indexOf("#EXTM3U") > -1)) {
        return sorted[i];
      }
    } catch (e) { /* 该线路不通，试下一条 */ }
  }
  return sorted[0];
}

function play(episodeId) {
  var parts = String(episodeId).split("|");
  var id = parts[0], slug = parts[1] || "";
  var path = "/d0vod/" + id + (slug ? "-" + slug : "");
  var r = http.get(BASE + path, {
    headers: { "User-Agent": UA, "Referer": BASE + "/detail/" + id + ".html", "X-Requested-With": "XMLHttpRequest" }
  });
  if (r.status !== 200) throw new Error("泥巴影院取播放地址失败 HTTP " + r.status);
  var data;
  try { data = JSON.parse(r.body); } catch (e) { throw new Error("泥巴影院播放接口返回异常，站点可能改版"); }
  var aps = data.aps || [];
  var urls = aps.map(function (a) { return a.pd; }).filter(function (u) { return u && /\.m3u8/.test(u); });
  if (!urls.length) throw new Error("该集暂无播放源，请换一集或稍后重试");
  return {
    url: pickPlayUrl(urls),
    format: "hls",
    headers: { "Referer": BASE + "/", "User-Agent": UA }
  };
}
