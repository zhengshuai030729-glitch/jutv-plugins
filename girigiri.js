/* @plugin
{
  "id": "com.girigirilove.ani",
  "name": "girigiri爱动漫",
  "version": "1.0.0",
  "apiVersion": 1,
  "type": "js",
  "author": "JuTV",
  "description": "girigiri爱动漫公开接口插件：日番/美番/剧场版/真人番剧/BD副音轨/演唱会一级+类型二级分类、年份/季度/排序筛选、首页日番/剧场版/美番板块、搜索、详情多线路选集（简中/繁中）、m3u8/mp4 直链+弹幕",
  "minAppVersion": "1.2.0",
  "permissions": {
    "domains": ["girigirilove.com", "*.girigirilove.com", "girilove.com", "*.girilove.com"],
    "cookie": true,
    "storage": false
  },
  "config": [
    { "key": "baseUrl", "label": "站点地址", "type": "text", "default": "https://ani.girigirilove.com" }
  ]
}
*/
// girigiri爱动漫 JS 单文件插件。站点为 SPA，数据走公开接口
// https://m3u8.girigirilove.com/api.php/Vod/*（与站内前端同款，无需登录）。
// 只用公开接口，不绕登录/付费/验证码。

var API = "https://m3u8.girigirilove.com/api.php";
var BASE = "https://ani.girigirilove.com";
var UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120 Safari/537.36";
var CATS = [
  { id: "2", name: "日番" }, { id: "3", name: "美番" }, { id: "21", name: "剧场版" },
  { id: "20", name: "真人番剧" }, { id: "24", name: "BD副音轨" }, { id: "26", name: "演唱会及其他" }
];
var SORT_MAP = { "最新": "", "最热": "hits", "评分": "score" };
var LINE_NAMES = { "chs": "简中", "cht": "繁中" };

function init(cfg) { if (cfg && cfg.baseUrl) BASE = String(cfg.baseUrl).replace(/\/$/, ""); return { name: "girigiri爱动漫" }; }
function clean(s) { return String(s || "").replace(/<[^>]*>/g, "").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim(); }
function api(path) {
  var r = http.get(API + path, { headers: { "User-Agent": UA, "Referer": BASE + "/", "Accept": "application/json" } });
  if (r.status !== 200) throw new Error("girigiri爱动漫请求失败 HTTP " + r.status + "，站点可能改版或暂时不可达");
  var d;
  try { d = JSON.parse(r.body); } catch (e) { throw new Error("girigiri爱动漫接口返回异常，站点可能改版"); }
  if (Number(d.code) !== 1) throw new Error("girigiri爱动漫接口错误：" + (d.msg || d.code));
  return d.info;
}
function poster(u) {
  if (!u) return "";
  if (u.indexOf("//") === 0) return "https:" + u;
  if (/^https?:\/\//.test(u)) return u;
  return "https://jpg.girigirilove.com/" + u.replace(/^\//, "");
}
function toItem(v) {
  return {
    id: String(v.vod_id), title: v.vod_name || "", poster: poster(v.vod_pic),
    year: v.vod_year ? String(v.vod_year) : "", area: v.vod_area || "",
    type: v.vod_class || "", remarks: v.vod_remarks || "",
    score: v.vod_douban_score && v.vod_douban_score !== "0.0" ? String(v.vod_douban_score)
      : (v.vod_score && v.vod_score !== "0.0" ? String(v.vod_score) : "")
  };
}
function listQuery(params) {
  var qs = [];
  for (var k in params) if (params[k] !== "" && params[k] != null) qs.push(k + "=" + encodeURIComponent(params[k]));
  return api("/Vod/get_list?" + qs.join("&"));
}
function filters() {
  var years = [];
  for (var y = 2026; y >= 2000; y--) years.push(String(y));
  return { "年份": years, "季度": ["一月", "四月", "七月", "十月"], "排序": ["最新", "最热", "评分"] };
}
function home() {
  var classes = [];
  try { classes = (api("/Vod/get_class").rows || []); } catch (e) { if (typeof log !== "undefined") log.warn("类型列表抓取失败: " + e.message); }
  var f = filters();
  var categories = CATS.map(function (c) {
    return {
      id: c.id, name: c.name, filters: f,
      children: classes.map(function (cl) { return { id: c.id + "|" + cl, name: cl, filters: f }; })
    };
  });
  var sections = [];
  [{ id: "2", name: "日番" }, { id: "21", name: "剧场版" }, { id: "3", name: "美番" }].forEach(function (s) {
    try {
      var info = listQuery({ type_id: s.id, offset: 0, limit: 24 });
      var items = (info.rows || []).map(toItem).filter(function (i) { return i.title; });
      if (items.length) sections.push({ name: s.name, items: items });
    } catch (e) { if (typeof log !== "undefined") log.warn("首页板块失败 " + s.name + ": " + e.message); }
  });
  if (!sections.length) throw new Error("girigiri爱动漫首页未解析到影片，站点可能改版");
  return { categories: categories, items: sections[0].items, sections: sections };
}
function category(catId, page, flt) {
  flt = flt || {};
  var parts = String(catId).split("|");
  var limit = 30;
  var info = listQuery({
    type_id: parts[0], vod_class: parts[1] || "", offset: (page - 1) * limit, limit: limit,
    vod_year: flt["年份"] || "", vod_area: flt["季度"] || "",
    orderby: flt["排序"] ? (SORT_MAP[flt["排序"]] || "") : ""
  });
  var items = (info.rows || []).map(toItem).filter(function (i) { return i.title; });
  var total = info.total || items.length;
  return { items: items, page: page, pageCount: total ? Math.ceil(total / limit) : (items.length ? 0 : page), total: total };
}
function search(keyword, page) {
  if (!keyword) return { items: [], page: page, pageCount: 1, total: 0 };
  var limit = 30;
  var info = listQuery({ vod_name: keyword, offset: (page - 1) * limit, limit: limit });
  var items = (info.rows || []).map(toItem).filter(function (i) { return i.title; });
  var total = info.total || items.length;
  return { items: items, page: page, pageCount: total ? Math.ceil(total / limit) : 1, total: total };
}
function detail(vodId) {
  var v = api("/Vod/get_detail?vod_id=" + encodeURIComponent(vodId));
  if (!v || !v.vod_name) throw new Error("girigiri爱动漫未找到该影片详情");
  var froms = String(v.vod_play_from || "").split("$$$");
  var urls = String(v.vod_play_url || "").split("$$$");
  // 弹幕 xml 列表（vod_pic_screenshot 实际存每集弹幕地址），集数对齐时才挂
  var danmaku = String(v.vod_pic_screenshot || "").split("#").filter(function (x) { return /\.xml/.test(x); });
  var lines = froms.map(function (f, i) {
    var eps = String(urls[i] || "").split("#").filter(function (x) { return x; }).map(function (e) {
      var p = e.split("$");
      return { name: p[0] || "正片", id: p.length > 1 ? p.slice(1).join("$") : p[0] };
    }).filter(function (e) { return /^https?:\/\//.test(e.id); });
    if (danmaku.length && danmaku.length === eps.length) {
      eps.forEach(function (e, j) { e.id = e.id + "|" + danmaku[j]; });
    }
    return { name: LINE_NAMES[f] || f || ("线路" + (i + 1)), episodes: eps };
  }).filter(function (l) { return l.episodes.length; });
  if (!lines.length) throw new Error("girigiri爱动漫详情页未解析到选集，可能需登录或站点改版");
  return {
    item: toItem(v), director: v.vod_director || "", actors: v.vod_actor || "",
    intro: clean(v.vod_blurb || v.vod_content || ""), lines: lines
  };
}
function play(episodeId) {
  var parts = String(episodeId).split("|");
  var url = parts[0];
  if (!/^https?:\/\//.test(url)) throw new Error("girigiri爱动漫播放地址无效，请换线路重试");
  var out = {
    url: url, format: /\.mp4(\?|$)/.test(url) ? "mp4" : "hls",
    headers: { "Referer": BASE + "/", "User-Agent": UA }
  };
  if (parts[1]) out.danmakuUrl = parts[1];
  return out;
}
