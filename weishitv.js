/* @plugin
{
  "id": "xyz.weishitv.wei",
  "name": "威视TV",
  "version": "1.0.4",
  "apiVersion": 1,
  "type": "js",
  "author": "JuTV",
  "description": "威视TV weishitv.xyz 公开页面插件（MacCMS 前端）：一级+类型二级分类、地区/年份/语言/排序筛选、详情选集、首页真实板块（精选推荐/高分榜单/新增节目/热门排行），播放页 m3u8 直链；搜索走站内 suggest 接口",
  "minAppVersion": "1.2.9",
  "baseUrl": "https://weishitv.xyz",
  "mirrors": ["https://www.weishitv.xyz"],
  "permissions": {
    "domains": [
      "weishitv.xyz",
      "*.weishitv.xyz",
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
      "*.sbjxc.com",
      "*.vvvip-plays33.cc",
      "*.cdn1.vip",
      "*.mtzy2.com",
      "*.imgzy360.com",
      "*.yzzyimg.online",
      "*.dytt-tupian.com"
    ],
    "cookie": true,
    "storage": false
  },
  "config": [
    {
      "key": "baseUrl",
      "label": "站点地址",
      "type": "text",
      "default": "https://weishitv.xyz"
    }
  ]
}
*/
// 威视TV（weishitv.xyz）JS 单文件插件，由龙喵影视导航选站批量生成并实测。
// 只用公开页面/接口，不绕登录/付费/验证码；播放 CDN 域名会轮换，白名单含实测常见域名。

var SITE = {"mode": "html", "name": "威视TV", "base": "https://weishitv.xyz", "strictTitle": true, "detailRe": "href=\"/index\\.php/vod/detail/id/(\\d+)\\.html\"", "detailUrl": "/index.php/vod/detail/id/{id}.html", "typeRe": "href=\"https://weishitv\\.xyz/index\\.php/vod/show/id/(\\d+)\\.html\"[^>]*>([^<]{1,12})<", "cats": [{"id": "1", "name": "电影"}, {"id": "2", "name": "剧集"}, {"id": "3", "name": "综艺"}, {"id": "4", "name": "动漫"}], "typeUrl": "/index.php/vod/show/id/{cat}/page/{page}.html", "searchUrl": "/index.php/vod/search.html?wd={kw}", "playRe": "href=\"(/index\\.php/vod/play/id/\\d+/sid/\\d+/nid/\\d+\\.html)\"[^>]*>([^<]*)<"};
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
function parseItems(body,limit){
  var items=[],seen={},re=new RegExp(SITE.detailRe,"g"),m;
  limit=limit||60;
  while((m=re.exec(body))!==null){
    var id=m[1]; if(seen[id]) continue;
    var seg=body.slice(m.index,m.index+2600);
    var aT=seg.match(/^href="[^"]*"[^>]*title="([^"]{1,80})"/);
    var vT=seg.match(/class="v-item-title"(?![^>]*display:\s*none)[^>]*>([^<]{1,80})</);
    var cT=seg.match(/class="(?:carousel-item-title|this-desc-title)[^"]*"[^>]*>([^<]{1,80})</);
    var bT=seg.match(/class="v-title"><span>([^<]{1,80})</);
    var altM=seg.match(/<img[^>]*alt="([^"]{1,80})"/);
    var ttlM=seg.match(/title="([^"]{2,80})"/);
    var title="";
    var cands=[aT,vT,cT,bT,altM,ttlM];
    if(SITE.strictTitle) cands=[aT];
    for(var ci=0;ci<cands.length;ci++){
      if(!cands[ci]) continue;
      var t=clean(cands[ci][1]).replace(/封面图$/,"");
      if(t&&!/kekys|Dolby Vision|可可影视|广告|\.com$/.test(t)){title=t;break;}
    }
    if(!title) continue;
    // 海报：优先 data-original/data-src，跳过占位图/logo/懒加载图
    var poster="",imgRe=/<img[^>]*>/g,im;
    while((im=imgRe.exec(seg))!==null){
      var tag=im[0];
      var u=(tag.match(/data-original="([^"]+)"/)||tag.match(/data-src="([^"]+)"/)||tag.match(/\ssrc="([^"]+)"/)||[])[1]||"";
      if(!u||/placeholder|load\.gif|logo|avatar|empty-box|animal\.gif|data:image|dolby|\/icons\//.test(u)) continue;
      poster=u;break;
    }
    if(!poster){
      var bg=seg.match(/background:\s*url\(([^)]+)\)/)||seg.match(/data-bg="([^"]+)"/);
      if(bg) poster=bg[1].replace(/['"]/g,"");
    }
    seen[id]=true;
    var rem=seg.match(/class="[^"]*(?:module-item-note|public-list-prb|remarks|note|label|pic-text|vodlist_sub)[^"]*"[^>]*>([^<]{1,30})</)
      ||seg.match(/class="v-item-bottom">\s*<span>([^<]{1,30})</)
      ||seg.match(/<i>(更新至[^<]{1,20})<\/i>/);
    var score=seg.match(/class="module-item-douban"[^>]*>([\d.]+)</)||seg.match(/豆瓣:([\d.]+)分/);
    var item={id:id,title:title,poster:poster?abs(poster):"",remarks:rem?clean(rem[1]):""};
    if(score) item.score=score[1];
    items.push(item);
    if(items.length>=limit) break;
  }
  return items;
}
function detailPoster(body,title){
  var imgRe=/<img[^>]*>/g,im,first="";
  while((im=imgRe.exec(body))!==null){
    var tag=im[0];
    var u=(tag.match(/data-original="([^"]+)"/)||tag.match(/data-src="([^"]+)"/)||tag.match(/\ssrc="([^"]+)"/)||[])[1]||"";
    if(!u||/placeholder|load\.gif|logo|avatar|empty-box|animal\.gif|data:image|dolby|\/icons\/|touxiang/.test(u)) continue;
    var alt=(tag.match(/alt="([^"]*)"/)||[])[1]||"";
    if(title&&(alt===title||alt===title+"封面图")) return abs(u);
    if(!first) first=u;
  }
  return first?abs(first):"";
}
function addFilter(cat,dim,val){
  if(!cat.filters[dim]) cat.filters[dim]=[];
  if(cat.filters[dim].indexOf(val)<0) cat.filters[dim].push(val);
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

// 二级分类：抓各一级分类的 /vod/show/id/{id}.html 筛选区真实链接。
// class=类型作 children；area/year/lang/by 作 filters。综艺站内无类型/地区行，
// 动漫无类型行（地区提升为 children），不编造不存在的子分类。
var SORT_MAP={"按最新":"time","按最热":"hits","按评分":"score"};
function buildTree(){
  return SITE.cats.map(function(c){
    var cat={id:c.id,name:c.name,children:[],filters:{}};
    try{
      var body=get("/index.php/vod/show/id/"+c.id+".html");
      var re=/href="\/index\.php\/vod\/show\/([^"]+)\.html"[^>]*>([^<]{1,16})</g,m,seen={};
      while((m=re.exec(body))!==null){
        var parts=m[1].split("/"),name=clean(m[2]),kv={};
        for(var i=0;i+1<parts.length;i+=2){try{kv[parts[i]]=decodeURIComponent(parts[i+1]);}catch(e){kv[parts[i]]=parts[i+1];}}
        if(kv.id!==c.id||!name) continue;
        if(kv.class&&!seen["c"+kv.class]){seen["c"+kv.class]=1;
          cat.children.push({id:c.id+"|class|"+kv.class,name:name});}
        else if(kv.area) addFilter(cat,"地区",name);
        else if(kv.year) addFilter(cat,"年份",name);
        else if(kv.lang) addFilter(cat,"语言",name);
        else if(kv.by) addFilter(cat,"排序",name);
      }
    }catch(e){ if(typeof log!=="undefined") log.warn("分类树抓取失败 "+c.name+": "+e.message); }
    if(!cat.children.length&&cat.filters["地区"]){
      cat.children=cat.filters["地区"].map(function(a){return {id:c.id+"|area|"+a,name:a};});
      delete cat.filters["地区"];
    }
    cat.children.forEach(function(ch){ch.filters=cat.filters;});
    return cat;
  });
}

// 首页板块：站内真实板块标题（h4.title-h，2026-12-27 实抓：精选推荐/高分榜单/新增节目/热门排行），按标题切分首页取各板块条目。
function parseSections(body){
  var heads=[],re=/<h4 class="title-h[^"]*">([^<]{1,20})<\/h4>/g,m;
  while((m=re.exec(body))!==null) heads.push({name:clean(m[1]),start:m.index,end:re.lastIndex});
  var sections=[];
  for(var i=0;i<heads.length;i++){
    var seg=body.slice(heads[i].end,i+1<heads.length?heads[i+1].start:body.length);
    var items=parseItems(seg,30);
    if(heads[i].name&&items.length) sections.push({name:heads[i].name,items:items});
  }
  return sections;
}

// 兜底：首页板块标题解析不到（站点改版）时，用各一级分类默认列表生成行，行名即分类名，不冒充站内板块。
function fallbackSections(){
  var sections=[];
  SITE.cats.forEach(function(c){
    try{
      var items=category(c.id,1,{}).items.slice(0,30);
      if(items.length) sections.push({name:c.name,items:items});
    }catch(e){ if(typeof log!=="undefined") log.warn("首页板块兜底失败 "+c.name+": "+e.message); }
  });
  return sections;
}
function home(){
  var body=get("/");
  var items=parseItems(body);
  if(!items.length) throw new Error(SITE.name+"首页未解析到影片，站点可能改版或触发验证");
  var sections=parseSections(body);
  return {categories:buildTree(),items:items,
    sections:sections.length?sections:fallbackSections()};
}
function category(catId,page,filters){
  filters=filters||{};
  var parts=String(catId).split("|");
  var path="/index.php/vod/show/id/"+encodeURIComponent(parts[0]);
  if(parts[1]==="class"&&parts[2]) path+="/class/"+encodeURIComponent(parts[2]);
  if(parts[1]==="area"&&parts[2]) path+="/area/"+encodeURIComponent(parts[2]);
  if(filters["地区"]) path+="/area/"+encodeURIComponent(filters["地区"]);
  if(filters["年份"]) path+="/year/"+encodeURIComponent(filters["年份"]);
  if(filters["语言"]) path+="/lang/"+encodeURIComponent(filters["语言"]);
  if(filters["排序"]&&SORT_MAP[filters["排序"]]) path+="/by/"+SORT_MAP[filters["排序"]];
  path+="/page/"+page+".html";
  var items=parseItems(get(path));
  return {items:items,page:page,pageCount:items.length?0:page,total:0};
}
function search(keyword,page){
  if(!keyword) return {items:[],page:page,pageCount:1,total:0};
  // 搜索页被站点安全验证拦截（威视 Cloudflare 403 / Animoe 系统安全验证），
  // 改用站内公开 suggest JSON 接口（搜索框联想同款）：/index.php/ajax/suggest?mid=1&wd=&limit=
  // 该接口忽略 page 参数，limit 可放大；一次取 100 条作单页返回。
  if(page>1) return {items:[],page:page,pageCount:1,total:0};
  var url=BASE+"/index.php/ajax/suggest?mid=1&wd="+encodeURIComponent(keyword)+"&limit=100";
  var r=http.get(url,{headers:{"User-Agent":UA,"Referer":BASE+"/","X-Requested-With":"XMLHttpRequest"}});
  if(r.status!==200) throw new Error(SITE.name+"搜索接口请求失败 HTTP "+r.status+"，请稍后重试或换源");
  var d;
  try{d=JSON.parse(r.body);}catch(e){throw new Error(SITE.name+"搜索接口返回异常，站点可能改版");}
  var items=(d.list||[]).map(function(v){
    return {id:String(v.id),title:v.name||"",poster:v.pic?abs(v.pic):""};
  }).filter(function(it){return it.id&&it.title;});
  return {items:items,page:1,pageCount:1,total:d.total||items.length};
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
    var sid=(href.match(/sid\/(\d+)\//)||href.match(/\/(?:play|player)\/\d+-(\d+)-\d+/)||[])[1]||"1";
    if(!lineMap[sid]){lineMap[sid]=[];order.push(sid);}
    var dup=false;
    for(var i=0;i<lineMap[sid].length;i++) if(lineMap[sid][i].id===href){dup=true;
      if(lineMap[sid][i].name==="正片"&&name!=="正片") lineMap[sid][i].name=name;}
    if(!dup) lineMap[sid].push({name:name,id:href});
  }
  var lines=order.map(function(sid,i){return {name:"线路"+(i+1),episodes:lineMap[sid]};});
  if(!lines.length) throw new Error(SITE.name+"详情页未解析到选集，可能需登录或站点改版");
  var introM=body.match(/(?:剧情简介|简介)[：:]\s*(?:<[^>]+>)*([^<]{10,600})/);
  return {item:{id:String(vodId),title:title,poster:og?abs(og[1]):detailPoster(body,title)},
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
  var subtitles=[];
  if(url.indexOf("*")>=0){ // 站点字幕后缀格式: 主链*语言标记^字幕名^字幕URL
    var seg=url.split("*"); url=seg[0];
    var sm=(seg[1]||"").match(/^[^^]*\^([^^]+)\^(https?:\/\/\S+)$/);
    if(sm) subtitles.push({name:sm[1],url:sm[2]});
  }
  var out={url:url,format:/\.mp4/.test(url)?"mp4":"hls",headers:{"Referer":BASE+"/","User-Agent":UA}};
  if(subtitles.length) out.subtitles=subtitles;
  return out;
}
