/* @plugin
{
  "id": "in.nnyy.nunu",
  "name": "努努影院",
  "version": "1.0.2",
  "apiVersion": 1,
  "type": "js",
  "author": "JuTV",
  "description": "努努影院 nnyy.in 公开页面插件：首页板块（正在上映/热门电影/热门电视剧/热门综艺/热门动漫/排行榜）、二级分类（类型）+地区/年份/排序筛选、搜索、详情选集，播放为公开 m3u8 直链",
  "minAppVersion": "1.2.0",
  "permissions": {
    "domains": ["nnyy.in", "*.nnyy.in", "*.fengbao15.com", "*.ffzy-plays50.com", "*.ffzy-online6.com", "*.ffzy-play2.com", "*.ffzy-play10.com", "*.xluuss.com", "*.bfvvs.com", "*.gsuus.com", "*.ukubf5.com", "*.jisuzyv.com", "*.qqqrst.com", "*.lz-cdn3.com", "*.cdnlz2.com", "*.lfthirtytwo.com", "*.ijycnd.com", "*.ppqrrs.com", "*.modujx11.com", "bfikuncdn.com", "*.bfikuncdn.com", "*.baofeng9.com", "*.rstu6.com", "*.wgslsw.com", "*.suonizy-youku.com"],
    "cookie": true,
    "storage": false
  },
  "config": [
    { "key": "baseUrl", "label": "站点地址", "type": "text", "default": "https://nnyy.in" }
  ]
}
*/
// 努努影院（nnyy.in）JS 单文件插件
// 结构逆向结论（公开页面 + 实测，非 MacCMS，api.php/provide/vod 404）：
// - 分类 /dianying/ /dianshiju/ /zongyi/ /dongman/，分页 ?page=N；搜索 /so?q=词&page=N
// - 二级分类（2026-12-27 抓四频道分类页实测）：类型 genre、地区 country、年份 year
//   （当年~2010 及 lt__2010「2010以前」）、排序 ob=click 人气/rating 评分（默认按时间）
//   均为站内真实链接参数，可叠加分页；各频道类型/地区表不同，下表逐频道照站内链接抄录。
//   子分类 id 编码 "channel|genre"（如 dianying|dong-zuo），一级 id 仍为 channel 兼容旧版。
// - 首页板块（2026-12-27 实抓首页确认）：h3 板块标题依次为正在上映、本周排行榜、
//   热门电影、电影排行榜、热门电视剧、电视剧排行榜、热门综艺、综艺排行榜、热门动漫、
//   动漫排行榜；home() sections 按 h3 切分逐段 parseItems。带 tab 的板块（正在上映按
//   电影/电视剧/综艺/动漫、热门电影按推荐/类型等）各 tab 面板都在同一段 HTML 内，
//   合并去重为一行；排行榜为纯文字条目（标题在 a 的 title 属性），海报按列表同规则
//   /nnimg2/{id}.jpg 拼出，remarks 填站内名次。
// - 详情 /{channel}/{id}.html，海报 /nnimg2/{id}.jpg（详情页 /nnimg/{id}.jpg）
// - 选集在详情页 li.play-btn[ep_slug]（站内倒序）；播放 GET /_gp/{id}/{ep_slug}
//   返回 {video_plays:[{play_data:m3u8直链,src_site:线路标识}], html_content}
// - 只用公开页面，不绕登录/付费/验证码。播放 CDN 域名会轮换，白名单已含实测常见域名。
var BASE = "https://nnyy.in";
var UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120 Safari/537.36";
// [code, 名称]，顺序同站内分类页
var COUNTRIES_MAIN = [["cn","大陆"],["us","美国"],["hk","香港"],["tw","台湾"],["jp","日本"],["kr","韩国"],["gb","英国"],["fr","法国"],["de","德国"],["it","意大利"],["es","西班牙"],["in","印度"],["th","泰国"],["ru","俄罗斯"]];
var CHANNELS = [
  { id: "dianying", name: "电影",
    types: [["ju-qing","剧情"],["xi-ju","喜剧"],["ai-qing","爱情"],["dong-zuo","动作"],["jing-song","惊悚"],["fan-zui","犯罪"],["xuan-yi","悬疑"],["kong-bu","恐怖"],["ke-huan","科幻"],["qi-huan","奇幻"],["chuan-ji","传记"],["zhan-zheng","战争"],["jia-ting","家庭"],["mao-xian","冒险"],["ren-xing","人性"],["qing-chun","青春"],["li-shi","历史"],["wen-yi","文艺"],["wen-qing","温情"],["gao-xiao","搞笑"]],
    countries: COUNTRIES_MAIN },
  { id: "dianshiju", name: "电视剧",
    types: [["ju-qing","剧情"],["ai-qing","爱情"],["xi-ju","喜剧"],["xuan-yi","悬疑"],["fan-zui","犯罪"],["gu-zhuang","古装"],["qi-huan","奇幻"],["jing-song","惊悚"],["ke-huan","科幻"],["jia-ting","家庭"],["dong-zuo","动作"],["li-shi","历史"],["qing-chun","青春"],["gao-xiao","搞笑"],["tui-li","推理"],["zhan-zheng","战争"],["ren-xing","人性"],["nv-xing","女性"],["tong-xing","同性"],["wu-xia","武侠"]],
    countries: COUNTRIES_MAIN },
  { id: "zongyi", name: "综艺",
    types: [["zhen-ren-xiu","真人秀"],["tuo-kou-xiu","脱口秀"],["yin-le","音乐"],["gao-xiao","搞笑"],["xi-ju","喜剧"],["mei-shi","美食"],["wen-qing","温情"],["wen-hua","文化"],["ge-wu","歌舞"],["qing-chun","青春"],["ai-qing","爱情"],["jia-ting","家庭"],["xuan-xiu","选秀"]],
    countries: [["cn","大陆"],["us","美国"],["hk","香港"],["tw","台湾"],["jp","日本"],["kr","韩国"],["gb","英国"]] },
  { id: "dongman", name: "动漫",
    types: [["xi-ju","喜剧"],["qi-huan","奇幻"],["mao-xian","冒险"],["ju-qing","剧情"],["ke-huan","科幻"],["dong-zuo","动作"],["gao-xiao","搞笑"],["ai-qing","爱情"],["jia-ting","家庭"],["er-tong","儿童"],["duan-pian","短片"],["wen-qing","温情"],["xuan-yi","悬疑"],["qing-chun","青春"],["re-xue","热血"],["cheng-zhang","成长"],["tong-nian","童年"],["zhi-yu","治愈"],["jing-dian","经典"],["fan-zui","犯罪"]],
    countries: [["cn","大陆"],["us","美国"],["hk","香港"],["tw","台湾"],["jp","日本"],["kr","韩国"],["gb","英国"],["fr","法国"]] }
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
  out.push("2010以前");
  return out;
}
function filtersOf(ch) {
  return {
    "地区": ch.countries.map(function (c) { return c[1]; }),
    "年份": yearValues(),
    "排序": ["按时间排序", "按人气排序", "按评分排序"]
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
// 防越界页重复返回上一页内容：整页与上一页全重复时视为空页，避免宿主无限翻页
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
  return { name: "努努影院" };
}

function get(path, referer) {
  var r = http.get(BASE + path, { headers: { "User-Agent": UA, "Referer": referer || (BASE + "/") } });
  if (r.status !== 200) throw new Error("努努影院请求失败 HTTP " + r.status + "，站点可能改版或暂时不可达");
  return r.body;
}

function clean(s) {
  return String(s || "").replace(/<[^>]*>/g, "").replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"').replace(/&#x[0-9a-f]+;/gi, "").replace(/\s+/g, " ").trim();
}

// 列表项：<a href="/{channel}/{id}.html" class="thumbnail"><img src|data-src="/nnimg2/{id}.jpg" alt="标题">
//         <div class="note"><span>HD/第N集</span></div><div class="countrie"><span>年份</span><span>地区</span></div></a>
//         <h2><a ...>标题</a></h2><footer>...<span class="rate">评分</span></footer>
function parseItems(body) {
  var items = [], seen = {};
  var re = /href="\/(dianying|dianshiju|zongyi|dongman)\/(\d+)\.html"[^>]*>([\s\S]{0,1800}?)(?=href="\/(?:dianying|dianshiju|zongyi|dongman)\/\d+\.html"|<\/ul>|<\/body>)/g;
  var m;
  while ((m = re.exec(body)) !== null) {
    var key = m[1] + "/" + m[2];
    if (seen[key]) continue;
    var seg = m[3];
    var alt = seg.match(/<img[^>]*alt="([^"]*)"/);
    var h2 = seg.match(/<h2>[\s\S]*?>([^<]+)</);
    // 首页排行榜条目无海报 img、h2 在链接之前且 title 属性被正则 [^>]* 吃掉，
    // 标题取链接文字（seg 以「标题</a>」开头）
    var linkText = seg.match(/^\s*([^<]{1,80})<\/a>/);
    var title = clean(alt && alt[1] ? alt[1] : (h2 ? h2[1] : (linkText ? linkText[1] : "")));
    if (!title) continue;
    seen[key] = true;
    var note = seg.match(/class="note"><span>([^<]*)</);
    var countrie = seg.match(/class="countrie"><span[^>]*>([^<]*)<\/span><span[^>]*>([^<]*)</);
    var rate = seg.match(/class="rate">([\d.]+)</);
    items.push({
      id: key,
      title: title,
      poster: BASE + "/nnimg2/" + m[2] + ".jpg",
      remarks: note ? clean(note[1]) : "",
      year: countrie ? clean(countrie[1]) : "",
      area: countrie ? clean(countrie[2]) : "",
      score: rate ? rate[1] : ""
    });
    if (items.length >= 60) break;
  }
  return items;
}

// 首页板块：以 h3 为站内实际板块名（正在上映/本周排行榜/热门电影/电影排行榜/
// 热门电视剧/电视剧排行榜/热门综艺/综艺排行榜/热门动漫/动漫排行榜），
// 板块条目为该标题后至下一 h3 间的列表项；tab 面板同段合并去重，
// 排行榜条目按站内顺序填名次到 remarks
function parseSections(body) {
  var re = /<h3[^>]*>([^<]+)<\/h3>/g;
  var heads = [], m;
  while ((m = re.exec(body)) !== null) heads.push({ name: clean(m[1]), start: m.index });
  var sections = [];
  for (var i = 0; i < heads.length; i++) {
    var end = i + 1 < heads.length ? heads[i + 1].start : body.length;
    var items = parseItems(body.slice(heads[i].start, end));
    if (/排行榜/.test(heads[i].name)) {
      for (var j = 0; j < items.length; j++) {
        if (!items[j].remarks) items[j].remarks = "第" + (j + 1) + "名";
      }
    }
    if (heads[i].name && items.length) {
      sections.push({ name: heads[i].name, items: items.slice(0, 40) });
    }
  }
  return sections;
}

function home() {
  var body = get("/");
  var items = parseItems(body);
  if (!items.length) throw new Error("努努影院首页未解析到影片，站点可能改版");
  return { categories: buildCategories(), items: items, sections: parseSections(body) };
}

function category(catId, page, filters) {
  var parts = String(catId || "dianying").split("|");
  var ch = channelOf(parts[0]);
  var params = [];
  if (parts[1]) params.push("genre=" + encodeURIComponent(parts[1]));
  var area = filterValue(filters, "地区");
  if (area) {
    for (var i = 0; i < ch.countries.length; i++) {
      if (ch.countries[i][1] === area) { params.push("country=" + ch.countries[i][0]); break; }
    }
  }
  var year = filterValue(filters, "年份");
  if (/^\d{4}$/.test(year)) params.push("year=" + year);
  else if (year === "2010以前") params.push("year=lt__2010");
  var sort = filterValue(filters, "排序");
  if (sort === "按人气排序") params.push("ob=click");
  else if (sort === "按评分排序") params.push("ob=rating");
  params.push("page=" + page);
  var path = "/" + ch.id + "/?" + params.join("&");
  var items = guardRepeatPage(path.replace(/page=\d+$/, ""), page, parseItems(get(path)));
  return { items: items, page: page, pageCount: items.length ? 0 : page, total: 0 };
}

function search(keyword, page) {
  if (!keyword) return { items: [], page: page, pageCount: 1, total: 0 };
  var items = guardRepeatPage("search:" + keyword, page,
    parseItems(get("/so?q=" + encodeURIComponent(keyword) + "&page=" + page)));
  return { items: items, page: page, pageCount: items.length ? 0 : page, total: 0 };
}

function excerpt(body, name) {
  var re = new RegExp(name + "：\\s*<span>([\\s\\S]*?)</span>");
  var m = body.match(re);
  return m ? clean(m[1]) : "";
}

function detail(vodId) {
  var parts = String(vodId).split("/");
  var ch = parts.length > 1 ? parts[0] : "dianying";
  var id = parts.length > 1 ? parts[1] : parts[0];
  var body = get("/" + ch + "/" + id + ".html");
  var t = body.match(/《([^》]+)》/);
  var title = t ? clean(t[1]) : ("影片 " + id);
  var yearM = body.match(/<h1[^>]*>[\s\S]*?\((\d{4})\)/);
  var eps = [], seen = {};
  var re = /ep_slug="([^"]+)"[^>]*>\s*<a[^>]*>([^<]*)<\/a>/g, m;
  while ((m = re.exec(body)) !== null) {
    if (seen[m[1]]) continue;
    seen[m[1]] = true;
    eps.push({ name: clean(m[2]) || m[1], id: id + "|" + m[1] });
  }
  if (!eps.length) eps.push({ name: "正片", id: id + "|hd" });
  if (eps.length > 1 && /第\d+集/.test(eps[0].name)) eps.reverse();
  return {
    item: {
      id: ch + "/" + id, title: title,
      poster: BASE + "/nnimg/" + id + ".jpg",
      year: yearM ? yearM[1] : ""
    },
    director: excerpt(body, "导演"),
    actors: excerpt(body, "主演"),
    intro: excerpt(body, "剧情简介"),
    lines: [{ name: "努努影院", episodes: eps }]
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
  var id = parts[0], slug = parts[1] || "hd";
  var r = http.get(BASE + "/_gp/" + id + "/" + encodeURIComponent(slug), {
    headers: { "User-Agent": UA, "Referer": BASE + "/", "X-Requested-With": "XMLHttpRequest" }
  });
  if (r.status !== 200) throw new Error("努努影院取播放地址失败 HTTP " + r.status);
  var data;
  try { data = JSON.parse(r.body); } catch (e) { throw new Error("努努影院播放接口返回异常，站点可能改版"); }
  var plays = data.video_plays || [];
  var urls = plays.map(function (p) { return p.play_data; })
    .filter(function (u) { return u && /\.(m3u8|mp4)/.test(u); });
  if (!urls.length) throw new Error("该集暂无播放源，请换一集或稍后重试");
  var picked = pickPlayUrl(urls);
  return {
    url: picked,
    format: /\.mp4/.test(picked) ? "mp4" : "hls",
    headers: { "Referer": BASE + "/", "User-Agent": UA }
  };
}
