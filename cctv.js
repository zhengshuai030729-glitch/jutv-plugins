/* @plugin
{
  "id": "com.cctv.tv",
  "name": "央视网",
  "version": "1.0.0",
  "apiVersion": 1,
  "type": "js",
  "author": "JuTV",
  "description": "央视网 CCTV 节目官网公开接口：栏目大全（分类/频道二级）/栏目最新期数选集/视频搜索/HLS 直链播放。选集为栏目最新 60 期（新→旧）。",
  "minAppVersion": "1.2.0",
  "permissions": {
    "domains": ["tv.cctv.com", "*.cctv.com", "api.cntv.cn", "*.cntv.cn", "search.cctv.com", "vdn.apps.cntv.cn", "*.cctvpic.com", "*.cdn20.com"],
    "cookie": false,
    "storage": false
  },
  "config": []
}
*/
// 央视网（tv.cctv.com）公开接口插件，无登录/签名：
// - 栏目大全 https://api.cntv.cn/lanmu/columnSearch?fl=&fc=<分类>&cid=<频道id>&p=&n=&serviceId=tvcctv
// - 栏目页 HTML 内 var topicID='TOPC...' → https://api.cntv.cn/NewVideo/getVideoListByColumn?id=TOPC...&n=60&sort=desc&p=1&d=&mode=0&serviceId=tvcctv
// - 搜索 https://search.cctv.com/ifsearch.php?page=&qtext=&sort=relevance&type=video&pageSize=24
// - 视频页 HTML 内 guid="..." → https://vdn.apps.cntv.cn/api/getHttpVideoInfo.do?pid=<guid> 返回 hls_url
// 数据模型：栏目 = 一部剧（detail 选集 = 最新期数），搜索结果单视频 = 单集。
var UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120 Safari/537.36";
var HEADERS = { "User-Agent": UA, "Referer": "https://tv.cctv.com/" };

// 一级分类照抄栏目大全页「分类」行（fc 参数值；电影电视剧显示为影视）
var FIRSTCLASS = [
  ["新闻", "新闻"], ["体育", "体育"], ["综艺", "综艺"], ["健康", "健康"],
  ["生活", "生活"], ["科教", "科教"], ["经济", "经济"], ["农业", "农业"],
  ["法治", "法治"], ["军事", "军事"], ["少儿", "少儿"], ["动画", "动画"],
  ["纪实", "纪实"], ["戏曲", "戏曲"], ["音乐", "音乐"], ["电影电视剧", "影视"]
];
// 二级 = 频道（cid 参数，照抄栏目大全页「频道」行，取主要频道）
var CHANNELS = [
  ["EPGC1386744804340101", "CCTV-1 综合"], ["EPGC1386744804340102", "CCTV-2 财经"],
  ["EPGC1386744804340103", "CCTV-3 综艺"], ["EPGC1386744804340104", "CCTV-4 中文国际"],
  ["EPGC1386744804340107", "CCTV-5 体育"], ["EPGC1386744804340108", "CCTV-6 电影"],
  ["EPGC1386744804340109", "CCTV-7 国防军事"], ["EPGC1386744804340110", "CCTV-8 电视剧"],
  ["EPGC1386744804340112", "CCTV-9 纪录"], ["EPGC1386744804340113", "CCTV-10 科教"],
  ["EPGC1386744804340114", "CCTV-11 戏曲"], ["EPGC1386744804340115", "CCTV-12 社会与法"],
  ["EPGC1386744804340116", "CCTV-13 新闻"], ["EPGC1386744804340117", "CCTV-14 少儿"],
  ["EPGC1386744804340118", "CCTV-15 音乐"], ["EPGC1634630207058998", "CCTV-16 奥林匹克"],
  ["EPGC1563932742616872", "CCTV-17 农业农村"], ["EPGC1468294755566101", "CCTV-5+ 体育赛事"]
];
var CHANNEL_FILTER = { "频道": CHANNELS.map(function (c) { return c[1]; }) };

function categories() {
  return FIRSTCLASS.map(function (fc) {
    return {
      id: fc[0], name: fc[1], filters: CHANNEL_FILTER,
      children: CHANNELS.map(function (ch) {
        return { id: fc[0] + "|" + ch[0], name: ch[1], filters: CHANNEL_FILTER };
      })
    };
  });
}

function init(cfg) { return { name: "央视网" }; }

function get(url) {
  var r = http.get(url, { headers: HEADERS, timeout: 12000 });
  if (r.status !== 200) throw new Error("央视网请求失败 HTTP " + r.status);
  return r.body;
}
function getJson(url) {
  var body = get(url);
  try { return JSON.parse(body); } catch (e) { throw new Error("央视网接口返回异常（非 JSON）"); }
}
function https(u) { return String(u || "").replace(/^http:\/\//, "https://"); }

function columnToItem(c) {
  var site = https(c.column_website || c.column_backvideoaddress || "");
  if (!c.column_name || site.indexOf("cctv.com") < 0) return null;
  return {
    id: "col|" + site,
    title: c.column_name,
    poster: https(c.column_photo || c.column_logo || ""),
    area: c.channel_name || "",
    type: c.column_firstclass || "",
    remarks: [c.channel_name, c.column_playdate].filter(function (s) { return s; }).join(" · ")
  };
}

function columnSearch(fc, cid, page, n) {
  var url = "https://api.cntv.cn/lanmu/columnSearch?fl=&fc=" + encodeURIComponent(fc || "") +
    "&cid=" + encodeURIComponent(cid || "") + "&p=" + page + "&n=" + n + "&serviceId=tvcctv";
  var data = getJson(url);
  var resp = data.response || {};
  var items = (resp.docs || []).map(columnToItem).filter(function (i) { return i; });
  var total = resp.numFound || items.length;
  return { items: items, page: page, pageCount: Math.max(1, Math.ceil(total / n)), total: total };
}

function home() {
  var sections = [];
  [["新闻栏目", "新闻"], ["综艺栏目", "综艺"], ["体育栏目", "体育"], ["纪实栏目", "纪实"]]
    .forEach(function (def) {
      try {
        var items = columnSearch(def[1], "", 1, 18).items;
        if (items.length) sections.push({ name: def[0], items: items });
      } catch (e) { /* 单板块失败不拖垮首页 */ }
    });
  if (!sections.length) throw new Error("央视网接口请求失败，请稍后重试");
  return { categories: categories(), items: sections[0].items, sections: sections };
}

function category(catId, page, filters) {
  var parts = String(catId || "").split("|");
  var fc = parts[0] || "", cid = parts[1] || "";
  if (!cid && filters && filters["频道"] && filters["频道"] !== "全部") {
    CHANNELS.forEach(function (ch) { if (ch[1] === filters["频道"]) cid = ch[0]; });
  }
  return columnSearch(fc, cid, page || 1, 24);
}

function search(keyword, page) {
  page = page || 1;
  var url = "https://search.cctv.com/ifsearch.php?page=" + page +
    "&qtext=" + encodeURIComponent(keyword) +
    "&sort=relevance&type=video&vtime=&datepid=1&channel=&pageSize=24";
  var data = getJson(url);
  var items = (data.list || []).map(function (v) {
    if (!v.urllink) return null;
    var date = String(v.uploadtime || "").slice(0, 10);
    return {
      id: "vid|" + https(v.urllink),
      title: v.all_title || String(v.title || "").replace(/<[^>]+>/g, ""),
      poster: https(v.imglink || ""),
      year: date.slice(0, 4),
      area: v.channel || "",
      remarks: [v.channel, date].filter(function (s) { return s; }).join(" · ")
    };
  }).filter(function (i) { return i && i.title; });
  return {
    items: items, page: page,
    pageCount: data.totalpage || (items.length ? 0 : 1),
    total: data.total || items.length
  };
}

function ogMeta(html, prop) {
  var m = html.match(new RegExp('property="og:' + prop + '"\\s+content="([^"]*)"')) ||
          html.match(new RegExp('content="([^"]*)"\\s+property="og:' + prop + '"'));
  return m ? m[1] : "";
}

function detail(vodId) {
  var id = String(vodId || "");
  if (id.indexOf("vid|") === 0) {
    var vurl = id.slice(4);
    var vhtml = get(vurl);
    var gm = vhtml.match(/\bguid\s*=\s*"([0-9a-f]{32})"/);
    if (!gm) throw new Error("未找到该视频的播放标识，可能已下线");
    var vtitle = ogMeta(vhtml, "title") ||
      ((vhtml.match(/<title>([^<]+)<\/title>/) || [])[1] || "央视网视频").trim();
    return {
      item: { id: id, title: vtitle, poster: https(ogMeta(vhtml, "image").replace(/^\/\//, "https://")) },
      intro: ogMeta(vhtml, "description"),
      lines: [{ name: "央视网", episodes: [{ name: "播放", id: gm[1] }] }]
    };
  }
  // 栏目详情：栏目页取 topicID → 最新 60 期为选集
  var site = id.indexOf("col|") === 0 ? id.slice(4) : id;
  if (site.indexOf("cctv.com") < 0) throw new Error("央视网栏目地址无效");
  var html = get(site);
  var title = (ogMeta(html, "title") ||
    ((html.match(/<title>([^<]+)<\/title>/) || [])[1] || "央视栏目"))
    .replace(/[_|-]CCTV节目官网.*$/, "").trim();
  var poster = https(ogMeta(html, "image").replace(/^\/\//, "https://"));
  var intro = ogMeta(html, "description");
  var tm = html.match(/topicID\s*=\s*['"](TOPC\d+)['"]/);
  var episodes = [];
  if (tm) {
    var data = getJson("https://api.cntv.cn/NewVideo/getVideoListByColumn?id=" + tm[1] +
      "&n=60&sort=desc&p=1&d=&mode=0&serviceId=tvcctv");
    var list = (data.data && data.data.list) || [];
    episodes = list.filter(function (v) { return v.guid; }).map(function (v) {
      var name = String(v.title || "").replace(/^《[^》]+》\s*/, "").trim() ||
        String(v.time || "").slice(0, 16);
      return { name: name, id: v.guid };
    });
  }
  if (!episodes.length) {
    // 无 topicID 的栏目页：退而取页面内视频链接（play 时再解析 guid）
    var seen = {}, re = /https?:\/\/tv\.cctv\.com\/\d{4}\/\d{2}\/\d{2}\/VIDE[A-Za-z0-9]+\.shtml/g, m;
    while ((m = re.exec(html)) && episodes.length < 60) {
      var u = https(m[0]);
      if (!seen[u]) { seen[u] = 1; episodes.push({ name: "第" + (episodes.length + 1) + "期", id: "vid|" + u }); }
    }
  }
  if (!episodes.length) throw new Error("该栏目暂无可播放的期数");
  return {
    item: { id: id, title: title, poster: poster },
    intro: intro,
    lines: [{ name: "央视网 · 最新期数", episodes: episodes }]
  };
}

function play(episodeId) {
  var id = String(episodeId || "");
  var guid = id;
  if (id.indexOf("vid|") === 0) {
    var html = get(id.slice(4));
    var gm = html.match(/\bguid\s*=\s*"([0-9a-f]{32})"/);
    if (!gm) throw new Error("未找到该视频的播放标识，可能已下线");
    guid = gm[1];
  }
  if (!/^[0-9a-f]{32}$/.test(guid)) throw new Error("央视网播放标识无效");
  var data = getJson("https://vdn.apps.cntv.cn/api/getHttpVideoInfo.do?pid=" + guid);
  if (data.ack !== "yes") throw new Error(data.tip_msg || "该视频暂不可播放");
  if (data.hls_url) {
    return { url: https(data.hls_url), format: "hls",
             headers: { "Referer": "https://tv.cctv.com/", "User-Agent": UA } };
  }
  var chapters = (data.video && data.video.chapters) || [];
  if (chapters.length && chapters[0].url) {
    return { url: https(chapters[0].url), format: "mp4",
             headers: { "Referer": "https://tv.cctv.com/", "User-Agent": UA } };
  }
  throw new Error("未找到播放地址，可能需要登录或已下线");
}
