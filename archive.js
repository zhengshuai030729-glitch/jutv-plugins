/* @plugin
{
  "id": "org.archive.movies",
  "name": "Internet Archive 影库",
  "version": "1.0.2",
  "apiVersion": 1,
  "type": "js",
  "author": "JuTV",
  "description": "Internet Archive 公开影库：首页板块（热门下载/最新上传）/经典电影/动画/电视，公开文件直链播放",
  "minAppVersion": "1.2.0",
  "permissions": {
    "domains": ["archive.org", "*.archive.org"],
    "cookie": false,
    "storage": false
  },
  "config": []
}
*/
// Internet Archive（archive.org）公开接口插件
// - 搜索 GET https://archive.org/advancedsearch.php?q=...&output=json
// - 详情 GET https://archive.org/metadata/{identifier}
// - 播放 https://archive.org/download/{identifier}/{file} 公开直链
var UA = "Mozilla/5.0 (Linux; Android 11; TV) AppleWebKit/537.36 Chrome/120 Safari/537.36 JuTV/1.2.0";
// 二级分类：子主题走 advancedsearch 真实维度 subject:()/关键词组合，
// 子类 id = "collection|查询片段"，category() 按片段拼 q；年代走 filters -> year:[a TO b]。
var DECADE_FILTER = { "年代": ["1940s", "1950s", "1960s", "1970s", "1980s", "1990s", "2000s", "2010s", "2020s"] };
function sub(coll, name, frag) { return { id: coll + "|" + frag, name: name, filters: DECADE_FILTER }; }
var CATEGORIES = [
  { id: "feature_films", name: "经典电影", filters: DECADE_FILTER, children: [
    sub("feature_films", "喜剧", "subject:(comedy)"), sub("feature_films", "恐怖", "subject:(horror)"),
    sub("feature_films", "剧情", "subject:(drama)"), sub("feature_films", "西部", "subject:(western)"),
    sub("feature_films", "科幻", "subject:(science fiction)"), sub("feature_films", "黑色电影", "subject:(film noir)"),
    sub("feature_films", "悬疑", "subject:(mystery)"), sub("feature_films", "爱情", "subject:(romance)") ] },
  { id: "animationandcartoons", name: "动画卡通", filters: DECADE_FILTER, children: [
    sub("animationandcartoons", "卡通", "subject:(cartoon)"), sub("animationandcartoons", "动画", "subject:(animation)"),
    sub("animationandcartoons", "贝蒂娃娃", "subject:(betty boop)"), sub("animationandcartoons", "大力水手", "subject:(popeye)"),
    sub("animationandcartoons", "超人", "(superman)"), sub("animationandcartoons", "迪士尼", "subject:(disney)") ] },
  { id: "classic_tv", name: "经典电视", filters: DECADE_FILTER, children: [
    sub("classic_tv", "喜剧", "subject:(comedy)"), sub("classic_tv", "剧情", "subject:(drama)"),
    sub("classic_tv", "情景喜剧", "subject:(sitcom)"), sub("classic_tv", "西部", "subject:(western)"),
    sub("classic_tv", "科幻", "subject:(science fiction)"), sub("classic_tv", "新闻", "subject:(news)") ] },
  { id: "prelinger", name: "Prelinger 影像", filters: DECADE_FILTER, children: [
    sub("prelinger", "广告", "subject:(advertising)"), sub("prelinger", "安全教育", "subject:(safety)"),
    sub("prelinger", "工业", "subject:(industrial)"), sub("prelinger", "原子时代", "(atomic)"),
    sub("prelinger", "民防", "(civil defense)"), sub("prelinger", "学校", "(school)"),
    sub("prelinger", "家庭", "(family)") ] },
  { id: "opensource_movies", name: "开源电影", filters: DECADE_FILTER, children: [
    sub("opensource_movies", "纪录片", "subject:(documentary)"), sub("opensource_movies", "音乐", "subject:(music)"),
    sub("opensource_movies", "动画", "subject:(animation)"), sub("opensource_movies", "喜剧", "subject:(comedy)"),
    sub("opensource_movies", "恐怖", "subject:(horror)"), sub("opensource_movies", "实验", "subject:(experimental)"),
    sub("opensource_movies", "短片", "subject:(short film)") ] },
  { id: "newsandpublicaffairs", name: "新闻纪录", filters: DECADE_FILTER, children: [
    sub("newsandpublicaffairs", "新闻", "subject:(news)"), sub("newsandpublicaffairs", "政治", "subject:(politics)"),
    sub("newsandpublicaffairs", "历史", "subject:(history)"), sub("newsandpublicaffairs", "战争", "subject:(war)"),
    sub("newsandpublicaffairs", "选举", "subject:(election)"), sub("newsandpublicaffairs", "纪录片", "subject:(documentary)") ] }
];

function init(cfg) { return { name: "Internet Archive 影库" }; }

function getJson(url) {
  var r = http.get(url, { headers: { "User-Agent": UA } });
  if (r.status !== 200) throw new Error("Internet Archive 请求失败 HTTP " + r.status);
  try { return JSON.parse(r.body); } catch (e) { throw new Error("Internet Archive 返回异常（非 JSON）"); }
}
// sort: undefined=downloads desc（默认热门）/ false=不排序（相关性）/ 字符串=指定排序字段
function searchApi(q, page, sort) {
  var sortParam = sort === false ? "" :
    "&sort%5B%5D=" + encodeURIComponent(sort || "downloads desc").replace(/%20/g, "+");
  var url = "https://archive.org/advancedsearch.php?q=" + encodeURIComponent(q) +
    "&fl%5B%5D=identifier&fl%5B%5D=title&fl%5B%5D=year&fl%5B%5D=downloads" +
    sortParam +
    "&rows=24&page=" + page + "&output=json";
  var data = getJson(url);
  var resp = data.response || {};
  var docs = resp.docs || [];
  var items = docs.filter(function (d) { return d.identifier; }).map(function (d) {
    return {
      id: d.identifier,
      title: Array.isArray(d.title) ? d.title[0] : (d.title || d.identifier),
      poster: "https://archive.org/services/img/" + encodeURIComponent(d.identifier),
      year: d.year ? String(d.year) : "",
      remarks: d.downloads ? ("下载 " + d.downloads) : ""
    };
  });
  var total = resp.numFound || items.length;
  return { items: items, page: page, pageCount: Math.max(1, Math.ceil(total / 24)), total: total };
}

/* 首页板块：advancedsearch 真实维度——collection 收藏集 × sort 排序
   （downloads desc=热门下载 / publicdate desc=最新上传，均为接口真实支持）。
   单行失败只丢该行；第一行复用 home items 的请求。 */
function home() {
  var r = searchApi("mediatype:movies AND collection:feature_films", 1);
  var defs = [
    ["热门经典电影", null],
    ["经典电影最新上传", "mediatype:movies AND collection:feature_films", "publicdate desc"],
    ["热门动画", "mediatype:movies AND collection:animationandcartoons"],
    ["热门经典电视", "mediatype:movies AND collection:classic_tv"],
    ["热门 Prelinger 影像", "mediatype:movies AND collection:prelinger"]
  ];
  var sections = [];
  defs.forEach(function (def) {
    try {
      var items = def[1] === null ? r.items : searchApi(def[1], 1, def[2]).items;
      items = items.slice(0, 18);
      if (items.length) sections.push({ name: def[0], items: items });
    } catch (e) { /* 单板块失败不拖垮首页 */ }
  });
  return { categories: CATEGORIES, items: r.items, sections: sections };
}
function category(catId, page, filters) {
  var parts = String(catId).split("|");
  var q = "mediatype:movies AND collection:" + parts[0];
  if (parts[1]) q += " AND " + parts.slice(1).join("|");
  var decade = filters && filters["年代"];
  if (decade && decade !== "全部") {
    var y = parseInt(decade, 10);
    if (y) q += " AND year:[" + y + " TO " + (y + 9) + "]";
  }
  return searchApi(q, page);
}
function search(keyword, page) {
  // 先按标题搜（相关性好），无结果再放宽到全字段
  var kw = String(keyword).replace(/[()"]/g, " ").trim();
  if (!kw) return { items: [], page: page, pageCount: 1, total: 0 };
  var r = searchApi("mediatype:movies AND title:(" + kw + ")", page, false);
  if (r.items.length || page > 1) return r;
  return searchApi("mediatype:movies AND (" + kw + ")", page, false);
}
function detail(vodId) {
  var data = getJson("https://archive.org/metadata/" + encodeURIComponent(vodId));
  var meta = data.metadata || {};
  var files = (data.files || []).filter(function (f) {
    return /\.(mp4|webm|ogv|m4v|mkv)$/i.test(f.name || "");
  });
  // 优先 mp4，其次文件小一点的（TV 盒子解码友好），最多列 12 个版本
  files.sort(function (a, b) {
    var am = /\.mp4$/i.test(a.name) ? 0 : 1, bm = /\.mp4$/i.test(b.name) ? 0 : 1;
    if (am !== bm) return am - bm;
    return (Number(a.size) || 0) - (Number(b.size) || 0);
  });
  var episodes = files.slice(0, 12).map(function (f) {
    var mb = f.size ? Math.round(Number(f.size) / 1048576) + "MB" : "";
    return {
      name: (f.format || f.name) + (mb ? " · " + mb : ""),
      id: "https://archive.org/download/" + encodeURIComponent(vodId) + "/" +
          f.name.split("/").map(encodeURIComponent).join("/")
    };
  });
  if (!episodes.length) throw new Error("该条目没有可直接播放的视频文件");
  var desc = meta.description || "";
  if (Array.isArray(desc)) desc = desc.join(" ");
  return {
    item: {
      id: vodId,
      title: Array.isArray(meta.title) ? meta.title[0] : (meta.title || vodId),
      poster: "https://archive.org/services/img/" + encodeURIComponent(vodId),
      year: meta.year ? String(meta.year) : (meta.date ? String(meta.date).slice(0, 4) : "")
    },
    director: Array.isArray(meta.director) ? meta.director.join(", ") : (meta.director || ""),
    actors: Array.isArray(meta.creator) ? meta.creator.join(", ") : (meta.creator || ""),
    intro: String(desc).replace(/<[^>]+>/g, "").slice(0, 800),
    lines: [{ name: "公开文件", episodes: episodes }]
  };
}
function play(episodeId) {
  return {
    url: episodeId,
    format: /\.webm($|\?)/i.test(episodeId) ? "" : "mp4",
    headers: { "User-Agent": UA, "Referer": "https://archive.org/" }
  };
}
