/* @plugin
{
  "id": "com.xifanys.xifan",
  "name": "稀饭影视",
  "version": "1.0.2",
  "apiVersion": 1,
  "type": "js",
  "author": "JuTV",
  "description": "稀饭影视 xifanys.com MacCMS 插件：首页板块（最新/热门，站点真实板块）/二级分类（站点类型维度）/筛选/搜索/详情/选集，m3u8 直链优先",
  "minAppVersion": "1.2.0",
  "permissions": {
    "domains": [
      "xifanys.com",
      "*.xifanys.com",
      "*.ffzy-plays50.com",
      "*.ffzy-online6.com",
      "*.xluuss.com",
      "*.bfvvs.com",
      "*.gsuus.com",
      "*.ukubf5.com",
      "*.jisuzyv.com",
      "*.fengbao15.com",
      "*.yzzy33-play.vip", "*.yzzy37-play.vip", "*.fengbao14.com", "*.fengbao15.com",
      "*.phimgood.com",
      "*.lfthirtytwo.com",
      "*.yzzyimg.online", "*.wujinwszy.vip", "*.lzp261118.com", "*.gghhij.com",
      "*.lzcdn27.com", "*.yzzyvip-35.com", "*.yzzy30-play.com", "*.yzzy31-play.com",
      "*.wujinwsym3u8.com", "*.lzv41.com", "v.qq.com", "www.iqiyi.com"
    ],
    "cookie": true,
    "storage": false
  },
  "config": [
    {
      "key": "baseUrl",
      "label": "站点地址",
      "type": "text",
      "default": "https://www.xifanys.com"
    }
  ]
}
*/
// 稀饭影视（www.xifanys.com）JS 单文件插件，由龙喵影视导航选站批量生成并实测。
// 只用公开页面/接口，不绕登录/付费/验证码；播放 CDN 域名会轮换，白名单含实测常见域名。

var SITE = {"mode": "cms", "name": "稀饭影视", "base": "https://www.xifanys.com", "api": "/api.php/provide/vod/"};
var BASE = SITE.base;
var UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120 Safari/537.36";
function init(cfg){ if(cfg&&cfg.baseUrl) BASE=String(cfg.baseUrl).replace(/\/$/,""); return {name:SITE.name}; }
function get(path,ref){
  var url = path.indexOf("http")===0 ? path : BASE+path;
  var r=http.get(url,{headers:{"User-Agent":UA,"Referer":ref||(BASE+"/")}});
  if(r.status===403) throw new Error(SITE.name+"触发站点安全验证（HTTP 403），请稍后重试或换源");
  if(r.status!==200) throw new Error(SITE.name+"请求失败 HTTP "+r.status+"，站点可能改版或暂时不可达");
  if(/系统安全验证|安全验证中/.test(r.body)) throw new Error(SITE.name+"该功能需站点安全验证，插件无法绕过，请用分类浏览");
  return r.body;
}
function clean(s){return String(s||"").replace(/<[^>]*>/g,"").replace(/&nbsp;/g," ").replace(/&amp;/g,"&").replace(/&lt;/g,"<").replace(/&gt;/g,">").replace(/&quot;/g,'"').replace(/&#x[0-9a-f]+;/gi,"").replace(/\s+/g," ").trim();}
function abs(u){ if(!u) return ""; if(u.indexOf("//")===0) return "https:"+u; if(u.indexOf("http")===0) return u; return BASE+(u.charAt(0)==="/"?"":"/")+u; }

/* ---------- CMS API 模式 ---------- */
function cmsGet(q){
  var body=get(SITE.api+"?"+q);
  try{return JSON.parse(body);}catch(e){throw new Error(SITE.name+"接口返回异常，站点可能改版");}
}
function cmsItem(v){
  return {id:String(v.vod_id),title:v.vod_name||"",poster:v.vod_pic||"",year:v.vod_year?String(v.vod_year):"",
    area:v.vod_area||"",type:v.type_name||"",remarks:v.vod_remarks||"",score:v.vod_score?String(v.vod_score):""};
}
function cmsPage(d,page){
  var items=(d.list||[]).map(cmsItem);
  return {items:items,page:page,pageCount:d.pagecount||0,total:d.total||items.length};
}

/* ---------- HTML 模式 ---------- */
function parseItems(body){
  var items=[],seen={},re=new RegExp(SITE.detailRe,"g"),m;
  while((m=re.exec(body))!==null){
    var id=m[1]; if(seen[id]) continue;
    var seg=body.slice(m.index,m.index+2200);
    var img=seg.match(/<img[^>]*(?:data-src|data-original|src)="([^"]+)"[^>]*>/);
    var alt=seg.match(/<img[^>]*alt="([^"]+)"/);
    var ttl=seg.match(/title="([^"]{2,60})"/);
    var title=clean(alt?alt[1]:(ttl?ttl[1]:""));
    if(!title||/kekys|\.com$|广告/.test(title)) continue;
    seen[id]=true;
    var rem=seg.match(/class="[^"]*(?:remarks|note|label|pic-text|vodlist_sub)[^"]*"[^>]*>([^<]{1,30})</);
    items.push({id:id,title:title,poster:img?abs(img[1]):"",remarks:rem?clean(rem[1]):""});
    if(items.length>=60) break;
  }
  return items;
}
function parseCats(body){
  if(SITE.cats) return SITE.cats;
  var cats=[],seen={},re=new RegExp(SITE.typeRe,"g"),m;
  while((m=re.exec(body))!==null){
    var name=clean(m[2]);
    if(!name||seen[m[1]]||/更多|查看/.test(name)) continue;
    seen[m[1]]=true; cats.push({id:m[1],name:name});
    if(cats.length>=20) break;
  }
  return cats.length?cats:[{id:"1",name:"全部"}];
}


/* ---------- 二级分类 ----------
   实测：采集接口 class 只有 5 个扁平父类（电影/剧集/综艺/动漫/短剧），无 type_pid/children，
   且接口忽略 class/area/year 参数（加了 total 不变）。站点 /vodshow/{type}-... 页有真实的
   类型/地区/语言/年份/排序维度，下表即从各父类 vodshow 页取的类型清单（节选常用项）；
   子类 id = "父id|类型名"，category() 按 vodshow URL 段位请求并解析列表。
   若接口日后返回层级（type_pid/children）或语义子类名（动作片/国产剧…），优先按接口层级/
   与应用 Cms.kt inferSemanticGroups 一致的语义归组生成二级。 */
var SUB_TYPES = {
  "电影": ["动作","喜剧","爱情","科幻","恐怖","剧情","战争","警匪","犯罪","动画","奇幻","武侠","冒险","悬疑","惊悚","古装","历史"],
  "剧集": ["古装","战争","青春偶像","喜剧","家庭","犯罪","动作","奇幻","剧情","历史","乡村","商战","网剧"],
  "综艺": ["选秀","情感","访谈","旅游","音乐","美食","纪实","曲艺","生活","游戏互动","财经"],
  "动漫": ["热血","科幻","推理","搞笑","冒险","校园","动作","机战","运动","战争","少年","少女","亲子","励志","情感"],
  "短剧": ["成长逆袭","现代都市","爽文短剧","脑洞悬疑","年代穿越","古装仙剑","反转爽剧","女频恋爱"]
};
var AREAS = {
  "电影": ["大陆","香港","台湾","美国","法国","英国","日本","韩国","德国","泰国","印度","其他"],
  "剧集": ["大陆","香港","台湾","日本","韩国","泰国","新加坡","美国","英国","其他"],
  "综艺": ["大陆","香港","台湾","日本","韩国","美国","英国","泰国","其他"],
  "动漫": ["大陆","香港","台湾","日本","韩国","美国","英国","泰国","其他"]
};
var SEMANTIC_GROUPS = [
  ["电影", ["动作片","喜剧片","爱情片","科幻片","恐怖片","剧情片","战争片","伦理片"]],
  ["连续剧", ["国产剧","港澳剧","日剧","欧美剧","台湾剧","泰剧","韩剧"]],
  ["综艺", ["大陆综艺","日韩综艺","港台综艺","欧美综艺"]],
  ["动漫", ["动漫电影","中国动漫","日本动漫","欧美动漫"]],
  ["体育赛事", ["足球","篮球","台球","其他赛事"]],
  ["短剧", ["古装仙侠","现代都市","穿越年代","言情总裁","重生民国","反转爽剧","脑洞悬疑","擦边短剧","AI漫剧"]]
];
function catFilters(name) {
  var f = {};
  if (AREAS[name]) f["地区"] = AREAS[name];
  f["语言"] = ["国语","英语","粤语","韩语","日语","法语","德语","其它"];
  f["年份"] = ["2026","2025","2024","2023","2022","2021","2020","2019","2018","2017","2016","2015"];
  f["排序"] = ["时间","人气","评分"];
  return f;
}
function buildCategories(rawClass) {
  var flat = (rawClass || []).map(function (c) {
    return { id: String(c.type_id != null ? c.type_id : c.id), name: c.type_name || c.name || "",
             pid: c.type_pid != null ? String(c.type_pid) : (c.pid != null ? String(c.pid) : null),
             rawChildren: c.children || c.sub || null };
  }).filter(function (c) { return c.id && c.name; });
  // 1) 接口自带层级：children 数组或 type_pid 父子
  var hasHierarchy = flat.some(function (c) {
    return (c.rawChildren && c.rawChildren.length) || (c.pid && c.pid !== "0");
  });
  if (hasHierarchy) {
    var byId = {}; flat.forEach(function (c) { byId[c.id] = c; });
    var roots = [];
    flat.forEach(function (c) {
      c.filters = catFilters(c.name); c.children = [];
      (c.rawChildren || []).forEach(function (k) {
        c.children.push({ id: String(k.type_id != null ? k.type_id : k.id),
                          name: k.type_name || k.name || "", filters: catFilters(c.name) });
      });
    });
    flat.forEach(function (c) {
      if (c.pid && c.pid !== "0" && byId[c.pid]) byId[c.pid].children.push(
        { id: c.id, name: c.name, filters: catFilters(byId[c.pid].name) });
      else if (!c.pid || c.pid === "0") roots.push(c);
    });
    return roots.map(function (c) {
      return { id: c.id, name: c.name, filters: c.filters, children: c.children };
    });
  }
  // 2) 扁平但含语义子类名：与应用 inferSemanticGroups 一致归组（id 不变，按子类 id 请求接口）
  var byName = {}; flat.forEach(function (c) { byName[c.name] = c; });
  var childToParent = {};
  SEMANTIC_GROUPS.forEach(function (g) {
    var parent = byName[g[0]]; if (!parent) return;
    g[1].forEach(function (cn) {
      var child = byName[cn];
      if (child && child.id !== parent.id) childToParent[child.id] = parent.id;
    });
  });
  if (Object.keys(childToParent).length) {
    return flat.filter(function (c) { return !childToParent[c.id]; }).map(function (c) {
      var kids = flat.filter(function (k) { return childToParent[k.id] === c.id; })
        .map(function (k) { return { id: k.id, name: k.name, filters: catFilters(c.name) }; });
      return { id: c.id, name: c.name, filters: catFilters(c.name), children: kids };
    });
  }
  // 3) 只有父类（稀饭现状）：用站点 vodshow 类型维度生成二级
  return flat.map(function (c) {
    var kids = (SUB_TYPES[c.name] || []).map(function (t) {
      return { id: c.id + "|" + t, name: t, filters: catFilters(c.name) };
    });
    return { id: c.id, name: c.name, filters: catFilters(c.name), children: kids };
  });
}
// vodshow URL 段位：{type}-{area}-{by}-{class}-{lang}-{letter}---{page}---{year}
function vodshowPage(typeId, className, page, filters) {
  filters = filters || {};
  function fv(k) { var v = filters[k]; return (v && v !== "全部") ? v : ""; }
  var byMap = { "时间": "time", "人气": "hits", "评分": "score" };
  var seg = [typeId, fv("地区"), byMap[fv("排序")] || "", className || "", fv("语言"), "", "", "",
             String(page), "", "", fv("年份")];
  var path = "/vodshow/" + seg.map(function (x) { return encodeURIComponent(x); }).join("-") + ".html";
  var body = get(path);
  var items = parsePosterItems(body);
  var tail = body.match(/href="[^"]*?-(\d+)---\.html"[^>]*>\s*尾页/);
  var pageCount = tail ? parseInt(tail[1], 10) : (items.length >= 72 ? 0 : page);
  return { items: items, page: page, pageCount: pageCount, total: 0 };
}
function parsePosterItems(body) {
  var items = [], seen = {}, re = /<a href="\/voddetail\/(\d+)\.html" title="([^"]+)" class="module-poster-item[^>]*>([\s\S]*?)<\/a>/g, m;
  while ((m = re.exec(body)) !== null) {
    if (seen[m[1]]) continue; seen[m[1]] = true;
    var inner = m[3];
    var img = inner.match(/data-original="([^"]+)"/) || inner.match(/<img[^>]*src="([^"]+)"/);
    var note = inner.match(/module-item-note">([^<]+)</);
    var douban = inner.match(/豆瓣:([\d.]+)分/);
    items.push({ id: m[1], title: clean(m[2]), poster: img ? abs(img[1]) : "",
                 remarks: note ? clean(note[1]) : "", score: douban ? douban[1] : "" });
  }
  return items;
}
/* ---------- 首页板块 ----------
   站点首页真实板块：电影/剧集/综艺/动漫/短剧模块（各 16 张海报，实测与 vodshow
   by=time 最新排序一致，动漫为站内精选的近期更新）-> 行名「最新X」；
   首页「热榜」电影榜/剧集榜（各 10 名，无海报）-> 行名「热门X」，
   海报/评分用采集接口 ids 批量补（20 个 id 一页正好一请求）。
   板块抓取失败不拖垮 home：返回空 sections，宿主回退分类行。 */
function homeSections() {
  var body = get("/");
  var mods = [], re = /href="\/vodtype\/(\d+)\.html">([^<]+)<span class="module-title-en">/g, m;
  while ((m = re.exec(body)) !== null) mods.push({ id: m[1], name: clean(m[2]), at: m.index });
  var latest = {};
  mods.forEach(function (mod, i) {
    var end = i + 1 < mods.length ? mods[i + 1].at : mod.at + 60000;
    var items = parsePosterItems(body.slice(mod.at, end)).slice(0, 18);
    if (items.length) latest[mod.name] = items;
  });
  // 热榜：只取电影榜/剧集榜做热门行
  var ranks = {}, rankIds = [];
  var rre = /module-paper-item-title">([^<]+)榜<\/h3>([\s\S]*?)(?=module-paper-item module-item|<\/div><\/div><\/div>)/g;
  while ((m = rre.exec(body)) !== null) {
    var cat = clean(m[1]);
    if (cat !== "电影" && cat !== "剧集") continue;
    var rows = [], seen = {};
    var ire = /<a href="\/voddetail\/(\d+)\.html"><div class="module-paper-item-num[^"]*">(\d+)<\/div><div class="module-paper-item-info"><span class="module-paper-item-infotitle">([^<]+)<\/span><p>([^<]*)<\/p>/g, im;
    while ((im = ire.exec(m[2])) !== null) {
      if (seen[im[1]]) continue; seen[im[1]] = true;
      rows.push({ id: im[1], title: clean(im[3]), poster: "",
                  remarks: "热榜第" + im[2] + "名" + (clean(im[4]) ? " · " + clean(im[4]) : "") });
      rankIds.push(im[1]);
    }
    if (rows.length) ranks[cat] = rows;
  }
  if (rankIds.length) {
    try {
      var d = cmsGet("ac=detail&ids=" + rankIds.join(","));
      var byId = {};
      (d.list || []).forEach(function (v) { byId[String(v.vod_id)] = cmsItem(v); });
      Object.keys(ranks).forEach(function (cat) {
        ranks[cat] = ranks[cat].map(function (row) {
          var full = byId[row.id];
          if (!full) return row;
          full.remarks = row.remarks;
          return full;
        });
      });
    } catch (e) { /* 海报补不到时保留榜单标题/名次行 */ }
  }
  var sections = [];
  mods.forEach(function (mod) {
    if (latest[mod.name]) sections.push({ name: "最新" + mod.name, items: latest[mod.name] });
    if (ranks[mod.name]) sections.push({ name: "热门" + mod.name, items: ranks[mod.name] });
  });
  return sections;
}
function hasFilters(filters) {
  if (!filters) return false;
  for (var k in filters) if (filters[k] && filters[k] !== "全部") return true;
  return false;
}

function home(){
  if(SITE.mode==="cms"){
    var d=cmsGet("ac=list");
    var cats=buildCategories(d.class||[]);
    var items=cmsPage(cmsGet("ac=detail&pg=1"),1).items;
    if(!cats.length) throw new Error(SITE.name+"接口未返回分类");
    var sections=[];
    try{ sections=homeSections(); }catch(e){ sections=[]; }
    return {categories:cats,items:items,sections:sections};
  }
  var body=get("/");
  var items=parseItems(body);
  if(!items.length) throw new Error(SITE.name+"首页未解析到影片，站点可能改版或触发验证");
  return {categories:parseCats(body),items:items,sections:[]};
}
function category(catId,page,filters){
  if(SITE.mode==="cms"){
    var parts=String(catId).split("|");
    // 子类（父id|类型）或带筛选：走站点 vodshow 类型/地区/语言/年份/排序维度
    if(parts[1]||hasFilters(filters)) return vodshowPage(parts[0],parts[1]||"",page,filters);
    return cmsPage(cmsGet("ac=detail&t="+encodeURIComponent(catId)+"&pg="+page),page);
  }
  var path=SITE.typeUrl.replace("{cat}",encodeURIComponent(catId)).replace("{page}",page);
  var items=parseItems(get(path));
  return {items:items,page:page,pageCount:items.length?0:page,total:0};
}
function search(keyword,page){
  if(!keyword) return {items:[],page:page,pageCount:1,total:0};
  if(SITE.mode==="cms") return cmsPage(cmsGet("ac=detail&wd="+encodeURIComponent(keyword)+"&pg="+page),page);
  var path=SITE.searchUrl.replace("{kw}",encodeURIComponent(keyword)).replace("{page}",page);
  if(SITE.searchToken){
    var homeBody=get("/");
    var tm=homeBody.match(/name="t" value="([^"]+)"/);
    if(tm) path+="&t="+encodeURIComponent(tm[1]);
  }
  var items=parseItems(get(path));
  return {items:items,page:page,pageCount:items.length?0:page,total:0};
}
function detail(vodId){
  if(SITE.mode==="cms"){
    var d=cmsGet("ac=detail&ids="+encodeURIComponent(vodId));
    var v=(d.list||[])[0];
    if(!v) throw new Error(SITE.name+"未找到该影片详情");
    var froms=String(v.vod_play_from||"").split("$$$"),urls=String(v.vod_play_url||"").split("$$$");
    var lines=froms.map(function(f,i){
      var eps=String(urls[i]||"").split("#").filter(function(x){return x;}).map(function(e){
        var p=e.split("$"); return {name:p[0]||"正片",id:p.length>1?p.slice(1).join("$"):p[0]};
      });
      return {name:f||("线路"+(i+1)),episodes:eps};
    }).filter(function(l){return l.episodes.length;});
    // m3u8 直链线路排前
    lines.sort(function(a,b){
      var am=/\.m3u8/.test(a.episodes[0].id)?0:1,bm=/\.m3u8/.test(b.episodes[0].id)?0:1;return am-bm;});
    return {item:cmsItem(v),director:v.vod_director||"",actors:v.vod_actor||"",
      intro:clean(v.vod_content||v.vod_blurb||""),lines:lines};
  }
  var path=SITE.detailUrl.replace("{id}",encodeURIComponent(vodId));
  var body=get(path);
  var og=body.match(/property="og:image" content="([^"]+)"/);
  var t=body.match(/<title>([^<]+)<\/title>/);
  var title=t?clean(t[1]).replace(/《([^》]+)》.*$/,"$1").split(/[-_|]/)[0].trim():("影片 "+vodId);
  var lineMap={},order=[],re=new RegExp(SITE.playRe,"g"),m;
  while((m=re.exec(body))!==null){
    var href=m[1],name=clean(m[2])||"正片";
    var sid=(href.match(/(?:-|\/|sid\/)(\d+)(?:-|\/)/)||[])[1]||"1";
    if(!lineMap[sid]){lineMap[sid]=[];order.push(sid);}
    var dup=false;
    for(var i=0;i<lineMap[sid].length;i++) if(lineMap[sid][i].id===href) dup=true;
    if(!dup) lineMap[sid].push({name:name,id:href});
  }
  var lines=order.map(function(sid,i){return {name:"线路"+(i+1),episodes:lineMap[sid]};});
  if(!lines.length) throw new Error(SITE.name+"详情页未解析到选集，可能需登录或站点改版");
  var introM=body.match(/(?:剧情简介|简介)[：:]\s*(?:<[^>]+>)*([^<]{10,600})/);
  return {item:{id:String(vodId),title:title,poster:og?abs(og[1]):""},
    intro:introM?clean(introM[1]):"",lines:lines};
}
function play(episodeId){
  var id=String(episodeId);
  if(/^https?:\/\//.test(id)&&/\.(m3u8|mp4)/.test(id))
    return {url:id,format:/\.mp4/.test(id)?"mp4":"hls",headers:{"Referer":BASE+"/","User-Agent":UA}};
  var body=get(id,BASE+"/");
  var url="";
  var pm=body.match(/player_aaaa\s*=\s*(\{[\s\S]*?\})\s*</) || body.match(/player_aaaa\s*=\s*(\{[^;]*\});/);
  if(pm){
    try{
      var pd=JSON.parse(pm[1]); url=pd.url||"";
      if(pd.encrypt===1) url=decodeURIComponent(url);
      else if(pd.encrypt===2) url=decodeURIComponent(crypto.base64Decode(url));
    }catch(e){}
  }
  if(!url){
    var mm=body.match(/https?:\/\/[^"'\\ ]+\.m3u8[^"'\\ ]*/);
    if(mm) url=mm[0].replace(/\\\//g,"/");
  }
  if(!url) throw new Error(SITE.name+"播放页未找到直链，可能需登录/验证或站点改版，请换线路");
  if(!/^https?:\/\//.test(url)) url=abs(url);
  return {url:url,format:/\.mp4/.test(url)?"mp4":"hls",headers:{"Referer":BASE+"/","User-Agent":UA}};
}
