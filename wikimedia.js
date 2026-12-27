/* @plugin
{
  "id": "org.wikimedia.commons",
  "name": "Wikimedia Commons",
  "version": "1.0.2",
  "apiVersion": 1,
  "type": "js",
  "author": "JuTV",
  "description": "维基共享资源公开视频：首页板块（最新上传/热门主题）/自然/海洋/太空等自由版权视频，含转码直链",
  "minAppVersion": "1.2.0",
  "permissions": {
    "domains": ["commons.wikimedia.org", "upload.wikimedia.org", "thumb.wikimedia.org", "*.wikimedia.org"],
    "cookie": false,
    "storage": false
  },
  "config": []
}
*/
// Wikimedia Commons 公开 API 插件
// - 搜索 GET commons.wikimedia.org/w/api.php?action=query&generator=search&gsrsearch=filetype:video ...
// - 详情 prop=videoinfo&viprop=derivatives（含 webm/mp4 转码直链）
var UA = "JuTV/1.2.0 (Android TV video aggregator; plugin wikimedia)";
var API = "https://commons.wikimedia.org/w/api.php";
// 二级分类：子主题为真实搜索词组合（gsrsearch=filetype:video <父词> <子词>），子类 id 即组合词；
// filters 排序走 API 真实参数 gsrsort（relevance / last_edit_desc）。
var WM_FILTERS = { "排序": ["相关", "最新"] };
function sub(id, name) { return { id: id, name: name, filters: WM_FILTERS }; }
var CATEGORIES = [
  { id: "nature", name: "自然", filters: WM_FILTERS, children: [
    sub("nature forest", "森林"), sub("nature mountain", "山地"), sub("nature waterfall", "瀑布"),
    sub("nature sunset", "日落"), sub("nature river", "河流") ] },
  { id: "ocean", name: "海洋", filters: WM_FILTERS, children: [
    sub("ocean waves", "海浪"), sub("ocean beach", "海滩"),
    sub("ocean coral reef", "珊瑚礁"), sub("ocean whale", "鲸鱼") ] },
  { id: "space", name: "太空", filters: WM_FILTERS, children: [
    sub("space astronaut", "宇航员"), sub("space moon", "月球"),
    sub("space earth from space", "太空看地球") ] },
  { id: "animals", name: "动物", filters: WM_FILTERS, children: [
    sub("animals birds", "鸟类"), sub("animals elephant", "大象"),
    sub("animals cat", "猫"), sub("animals dog", "狗") ] },
  { id: "city", name: "城市", filters: WM_FILTERS, children: [
    sub("city traffic", "交通"), sub("city night", "夜景") ] },
  { id: "history", name: "历史", filters: WM_FILTERS, children: [
    sub("history war", "战争"), sub("history castle", "城堡") ] },
  { id: "science", name: "科学", filters: WM_FILTERS, children: [
    sub("science volcano", "火山"), sub("science experiment", "实验"),
    sub("science laboratory", "实验室") ] }
];

function init(cfg) { return { name: "Wikimedia Commons" }; }

function getJson(url) {
  var r = http.get(url, { headers: { "User-Agent": UA } });
  if (r.status !== 200) throw new Error("Wikimedia 接口请求失败 HTTP " + r.status);
  try { return JSON.parse(r.body); } catch (e) { throw new Error("Wikimedia 接口返回异常（非 JSON）"); }
}
function cleanTitle(t) {
  return String(t || "").replace(/^File:/, "").replace(/\.[a-z0-9]+$/i, "").replace(/_/g, " ");
}
function searchApi(term, page, filters, sortOverride) {
  var offset = (page - 1) * 24;
  var url = API + "?action=query&format=json&generator=search&gsrnamespace=6&gsrlimit=24" +
    "&gsroffset=" + offset +
    "&gsrsearch=" + encodeURIComponent("filetype:video " + term) +
    "&prop=imageinfo&iiprop=url|mime|size&iiurlwidth=500";
  if (sortOverride) url += "&gsrsort=" + sortOverride;
  else if (filters && filters["排序"] === "最新") url += "&gsrsort=last_edit_desc";
  var data = getJson(url);
  // CirrusSearch 偶发 too-busy：立即重试两次，仍繁忙才抛人话错误
  for (var attempt = 0; data.error && attempt < 2; attempt++) data = getJson(url);
  if (data.error) throw new Error("Wikimedia 搜索繁忙，请稍后重试");
  var pages = (data.query && data.query.pages) || {};
  var list = [];
  for (var k in pages) list.push(pages[k]);
  list.sort(function (a, b) { return (a.index || 0) - (b.index || 0); });
  var items = list.map(function (p) {
    var info = (p.imageinfo || [])[0] || {};
    return {
      id: p.title,
      title: cleanTitle(p.title),
      poster: info.thumburl || "",
      remarks: info.duration ? Math.round(info.duration) + "秒" : ""
    };
  }).filter(function (i) { return i.id; });
  var hasNext = !!(data.continue && data.continue.gsroffset);
  // pageCount=0 表示未知（规范约定），宿主以空页判断结束；写 page+1 会在第2页误停
  return { items: items, page: page, pageCount: hasNext ? 0 : page, total: 0 };
}

/* 首页板块：CirrusSearch 真实排序维度 gsrsort——
   create_timestamp_desc=最新上传 / incoming_links_desc=被引用最多（热门）。
   搜索偶发 too-busy（searchApi 内已重试），单行失败只丢该行；
   只剩一行时返回空 sections 让宿主回退分类行，避免首页只剩一行。
   items 复用「热门自然」行（无则第一行）。 */
function home() {
  var defs = [
    ["最新上传", "", "create_timestamp_desc"],
    ["热门自然", "nature", "incoming_links_desc"],
    ["热门太空", "space", "incoming_links_desc"],
    ["热门动物", "animals wildlife", "incoming_links_desc"]
  ];
  var sections = [];
  defs.forEach(function (def) {
    try {
      var items = searchApi(def[1], 1, null, def[2]).items.slice(0, 18);
      if (items.length) sections.push({ name: def[0], items: items });
    } catch (e) { /* 单板块失败不拖垮首页 */ }
  });
  if (!sections.length) throw new Error("Wikimedia 搜索繁忙，请稍后重试");
  var items = sections[0].items;
  sections.forEach(function (s) { if (s.name === "热门自然") items = s.items; });
  return { categories: CATEGORIES, items: items,
           sections: sections.length > 1 ? sections : [] };
}
function category(catId, page, filters) { return searchApi(catId, page, filters); }
function search(keyword, page) { return searchApi(keyword, page); }

function detail(vodId) {
  var url = API + "?action=query&format=json&prop=videoinfo" +
    "&viprop=url|mime|size|derivatives&viurlwidth=500" +
    "&titles=" + encodeURIComponent(vodId);
  var data = getJson(url);
  var pages = (data.query && data.query.pages) || {};
  var page = null;
  for (var k in pages) page = pages[k];
  var info = page && (page.videoinfo || [])[0];
  if (!info) throw new Error("Wikimedia 未找到该视频");
  var episodes = [];
  (info.derivatives || []).forEach(function (d) {
    if (/video\/(mp4|webm)/.test(d.type || "") && d.src) {
      episodes.push({
        name: (d.width || "?") + "×" + (d.height || "?") + " " +
              ((d.type || "").indexOf("mp4") >= 0 ? "MP4" : "WebM"),
        id: d.src
      });
    }
  });
  // 分辨率从低到高，盒子先播流畅版；原文件放最后
  episodes.sort(function (a, b) {
    return (parseInt(a.name) || 0) - (parseInt(b.name) || 0);
  });
  if (info.url) episodes.push({ name: "原文件", id: info.url });
  if (!episodes.length) throw new Error("该视频没有可直接播放的文件");
  return {
    item: {
      id: vodId,
      title: cleanTitle(vodId),
      poster: info.thumburl || "",
      remarks: info.duration ? Math.round(info.duration) + "秒" : ""
    },
    director: "", actors: "",
    intro: "来源：Wikimedia Commons（自由版权），详情见 " + (info.descriptionurl || ""),
    lines: [{ name: "转码直链", episodes: episodes.slice(0, 10) }]
  };
}
function play(episodeId) {
  return {
    url: episodeId,
    format: /\.mp4($|\?)/i.test(episodeId) ? "mp4" : "",
    headers: { "User-Agent": UA, "Referer": "https://commons.wikimedia.org/" }
  };
}
