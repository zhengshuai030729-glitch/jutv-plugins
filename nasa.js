/* @plugin
{
  "id": "gov.nasa.images",
  "name": "NASA 影像库",
  "version": "1.0.2",
  "apiVersion": 1,
  "type": "js",
  "author": "JuTV",
  "description": "NASA Image and Video Library 公开 API：首页板块（当年影像/精选主题）/太空影像视频直链播放",
  "minAppVersion": "1.2.0",
  "permissions": {
    "domains": ["images-api.nasa.gov", "images-assets.nasa.gov", "*.nasa.gov"],
    "cookie": false,
    "storage": false
  },
  "config": []
}
*/
// NASA Image and Video Library（images.nasa.gov）公开 API 插件
// - 搜索 GET https://images-api.nasa.gov/search?q=&media_type=video
// - 资产清单 item.href（collection.json）内含 mp4 直链
var UA = "Mozilla/5.0 (Linux; Android 11; TV) AppleWebKit/537.36 Chrome/120 Safari/537.36 JuTV/1.2.0";
// 二级分类：子主题为真实搜索词组合（q 参数），子类 id 即组合查询词；
// filters 中心/年代走 API 真实参数 center / year_start / year_end。
var NASA_FILTERS = {
  "中心": ["JSC", "KSC", "JPL", "GSFC", "MSFC", "ARC", "LaRC"],
  "年代": ["1960s", "1970s", "1980s", "1990s", "2000s", "2010s", "2020s"]
};
function sub(id, name) { return { id: id, name: name, filters: NASA_FILTERS }; }
var CATEGORIES = [
  { id: "Apollo", name: "阿波罗", filters: NASA_FILTERS, children: [
    sub("Apollo 11", "阿波罗 11 号"), sub("Apollo 13", "阿波罗 13 号"),
    sub("Saturn V", "土星五号"), sub("Moon landing", "登月"), sub("Apollo astronaut", "宇航员") ] },
  { id: "Artemis", name: "阿尔忒弥斯", filters: NASA_FILTERS, children: [
    sub("Artemis I", "阿尔忒弥斯 I"), sub("Orion spacecraft", "猎户座飞船"),
    sub("Space Launch System", "SLS 火箭"), sub("Artemis Moon", "重返月球") ] },
  { id: "Mars", name: "火星", filters: NASA_FILTERS, children: [
    sub("Perseverance rover", "毅力号"), sub("Curiosity rover", "好奇号"),
    sub("Ingenuity helicopter", "机智号直升机") ] },
  { id: "Earth", name: "地球", filters: NASA_FILTERS, children: [
    sub("Earth climate", "气候"), sub("Earth ocean", "海洋"),
    sub("aurora Earth", "极光"), sub("hurricane Earth", "飓风") ] },
  { id: "Hubble", name: "哈勃望远镜", filters: NASA_FILTERS, children: [
    sub("Hubble galaxy", "星系"), sub("Hubble nebula", "星云"), sub("Hubble supernova", "超新星") ] },
  { id: "Space Station", name: "空间站", filters: NASA_FILTERS, children: [
    sub("International Space Station", "国际空间站"), sub("spacewalk astronaut", "太空行走"),
    sub("ISS astronaut", "空间站宇航员") ] },
  { id: "launch", name: "火箭发射", filters: NASA_FILTERS, children: [
    sub("Falcon launch", "猎鹰发射"), sub("rocket launch Kennedy", "肯尼迪发射场") ] }
];

function init(cfg) { return { name: "NASA 影像库" }; }

function getJson(url) {
  var r = http.get(url, { headers: { "User-Agent": UA } });
  if (r.status !== 200) throw new Error("NASA 接口请求失败 HTTP " + r.status);
  try { return JSON.parse(r.body); } catch (e) { throw new Error("NASA 接口返回异常（非 JSON）"); }
}
function toItem(item) {
  var d = (item.data || [])[0] || {};
  if (!d.nasa_id) return null;
  var poster = "";
  (item.links || []).forEach(function (l) { if (!poster && l.href) poster = l.href; });
  poster = encodeURI(poster); // 接口 href 常含空格，不编码图片加载/HEAD 会失败
  return {
    id: d.nasa_id,
    title: d.title || d.nasa_id,
    poster: poster,
    year: d.date_created ? String(d.date_created).slice(0, 4) : "",
    area: d.center || "",
    remarks: d.center || ""
  };
}
function searchApi(q, page, filters, extra) {
  var url = "https://images-api.nasa.gov/search?q=" + encodeURIComponent(q) +
    "&media_type=video&page_size=24&page=" + page;
  if (extra && extra.yearStart) url += "&year_start=" + extra.yearStart;
  if (extra && extra.yearEnd) url += "&year_end=" + extra.yearEnd;
  if (filters && filters["中心"] && filters["中心"] !== "全部")
    url += "&center=" + encodeURIComponent(filters["中心"]);
  if (filters && filters["年代"] && filters["年代"] !== "全部") {
    var y = parseInt(filters["年代"], 10);
    if (y) url += "&year_start=" + y + "&year_end=" + (y + 9);
  }
  var data = getJson(url);
  var col = data.collection || {};
  var items = (col.items || []).map(toItem).filter(function (i) { return i; });
  var total = (col.metadata && col.metadata.total_hits) || items.length;
  return { items: items, page: page, pageCount: Math.max(1, Math.ceil(total / 24)), total: total };
}

/* 首页板块：API 无排序/热度参数（传 sort 类参数实测 400），用真实维度做行——
   当年影像走 year_start/year_end 年份过滤，其余为精选主题真实搜索词（q 参数）。
   单行失败只丢该行；items 复用「阿波罗登月」行。 */
function home() {
  var y = 2026;
  try { y = new Date(time.now()).getFullYear(); } catch (e) { /* 沙箱无 time 时用固定值 */ }
  var sections = [];
  try {
    var yr = searchApi("", 1, null, { yearStart: y, yearEnd: y }).items.slice(0, 18);
    if (yr.length >= 6) {
      sections.push({ name: y + " 年影像", items: yr });
    } else {
      // 年初当年素材太少时放宽到近两年，行名随之改「近年影像」
      yr = searchApi("", 1, null, { yearStart: y - 1, yearEnd: y }).items.slice(0, 18);
      if (yr.length) sections.push({ name: "近年影像", items: yr });
    }
  } catch (e) { /* 单板块失败不拖垮首页 */ }
  var defs = [
    ["阿尔忒弥斯", "Artemis"],
    ["阿波罗登月", "Apollo 11"],
    ["火星探测", "Mars rover"],
    ["空间站", "International Space Station"],
    ["哈勃深空", "Hubble galaxy"]
  ];
  defs.forEach(function (def) {
    try {
      var items = searchApi(def[1], 1).items.slice(0, 18);
      if (items.length) sections.push({ name: def[0], items: items });
    } catch (e) { /* 单板块失败不拖垮首页 */ }
  });
  if (!sections.length) throw new Error("NASA 接口请求失败，请稍后重试");
  var items = sections[0].items;
  sections.forEach(function (s) { if (s.name === "阿波罗登月") items = s.items; });
  return { categories: CATEGORIES, items: items, sections: sections };
}
function category(catId, page, filters) { return searchApi(catId, page, filters); }
function search(keyword, page) { return searchApi(keyword, page); }

function detail(vodId) {
  var data = getJson("https://images-api.nasa.gov/search?nasa_id=" + encodeURIComponent(vodId));
  var items = (data.collection && data.collection.items) || [];
  if (!items.length) throw new Error("NASA 未找到该影像");
  var item = items[0];
  var d = (item.data || [])[0] || {};
  var assets = getJson(item.href);
  var videos = (Array.isArray(assets) ? assets : []).filter(function (u) {
    return /\.(mp4|mov|m4v)($|\?)/i.test(u);
  });
  // 小文件优先（盒子带宽友好），最多 8 个版本
  videos.sort(function (a, b) {
    function rank(u) { return /small|preview|mobile/i.test(u) ? 0 : (/medium/i.test(u) ? 1 : 2); }
    return rank(a) - rank(b);
  });
  var episodes = videos.slice(0, 8).map(function (u, idx) {
    var name = decodeURIComponent(u.split("/").pop() || ("版本" + (idx + 1)));
    return { name: name.length > 40 ? name.slice(0, 40) : name, id: u };
  });
  if (!episodes.length) throw new Error("该影像没有可直接播放的视频文件");
  var base = toItem(item) || { id: vodId, title: vodId, poster: "" };
  return {
    item: base,
    director: d.center || "",
    actors: "",
    intro: (d.description || "").slice(0, 800),
    lines: [{ name: "NASA 直链", episodes: episodes }]
  };
}
function play(episodeId) {
  return {
    url: encodeURI(String(episodeId).replace(/^http:\/\//, "https://")),
    format: "mp4",
    headers: { "User-Agent": UA, "Referer": "https://images.nasa.gov/" }
  };
}
