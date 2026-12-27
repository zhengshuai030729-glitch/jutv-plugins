/* @plugin
{
  "id": "com.duse0.duse",
  "name": "91毒舌电影",
  "version": "1.0.2",
  "apiVersion": 1,
  "type": "js",
  "author": "JuTV",
  "description": "91毒舌电影 duse0.com 公开页面插件：一级+类型二级分类、地区/语言/年份/排序筛选、搜索、详情选集、首页真实板块（近期热门电影/最近更新/热播动漫等），播放页签名 m3u8 直链（CDN 为轮换 IP）",
  "minAppVersion": "1.2.0",
  "permissions": {
    "domains": [
      "duse0.com",
      "*.duse0.com",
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
      "vf.jzxjlj.com",
      "142.248.99.155",
      "142.248.99.154",
      "208.69.102.79"
    ],
    "cookie": true,
    "storage": false
  },
  "config": [
    {
      "key": "baseUrl",
      "label": "站点地址",
      "type": "text",
      "default": "https://www.duse0.com"
    }
  ]
}
*/
// 91毒舌电影（www.duse0.com）JS 单文件插件，由龙喵影视导航选站批量生成并实测。
// 只用公开页面/接口，不绕登录/付费/验证码；播放 CDN 域名会轮换，白名单含实测常见域名。

var SITE = {"mode": "html", "name": "91毒舌电影", "base": "https://www.duse0.com", "detailRe": "href=\"/detail/(\\d+)\\.html\"", "detailUrl": "/detail/{id}.html", "typeRe": "href=\"/channel/(\\d+)\\.html\"[^>]*>([^<]{1,12})<", "cats": [{"id": "1", "name": "电影"}, {"id": "2", "name": "连续剧"}, {"id": "3", "name": "动漫"}, {"id": "4", "name": "综艺纪录"}, {"id": "6", "name": "短剧"}], "typeUrl": "/show/{cat}-----3-{page}.html", "searchUrl": "/search?k={kw}", "searchToken": true, "playRe": "href=\"(/play/\\d+-\\d+-\\d+\\.html)\"[^>]*>(?:<span>)?([^<]*)<"};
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

// 二级分类：抓各一级分类的 /show/{id}------.html 筛选区真实链接。
// URL 段序 /show/{id}-{class}-{area}-{lang}-{year}-{by}-{page}.html：
// class=类型作 children，area/lang/year/by 作 filters（显示名与参数值不同者用映射表）。
var AREA_MAP={"大陆":"中国大陆","香港":"中国香港","台湾":"中国台湾"};
var YEAR_MAP={"10年代":"2010_2019","00年代":"2000_2009","90年代":"1990_1999","80年代":"1980_1989","更早":"0_1979"};
var SORT_MAP={"综合":"1","最新":"2","最热":"3","评分":"4"};
function buildTree(){
  return SITE.cats.map(function(c){
    var cat={id:c.id,name:c.name,children:[],filters:{}};
    try{
      var body=get("/show/"+c.id+"------.html");
      var re=new RegExp('href="/show/'+c.id+'-([^-]*)-([^-]*)-([^-]*)-([^-]*)-(\\d+)-(\\d+)\\.html"[^>]*>([^<]{1,16})<',"g"),m,seen={};
      while((m=re.exec(body))!==null){
        var cls=m[1],area=m[2],lang=m[3],year=m[4],by=m[5],name=clean(m[7]);
        try{cls=decodeURIComponent(cls);area=decodeURIComponent(area);lang=decodeURIComponent(lang);year=decodeURIComponent(year);}catch(e){}
        if(!name||name==="全部"||name==="类型"||name==="地区") continue;
        var dims=(cls?1:0)+(area?1:0)+(lang?1:0)+(year?1:0);
        if(cls&&dims===1&&!seen["c"+cls]){seen["c"+cls]=1;
          cat.children.push({id:c.id+"|"+cls,name:name});}
        else if(area&&dims===1) addFilter(cat,"地区",name);
        else if(lang&&dims===1) addFilter(cat,"语言",name);
        else if(year&&dims===1) addFilter(cat,"年份",name);
        else if(dims===0&&SORT_MAP[name]) addFilter(cat,"排序",name);
      }
    }catch(e){ if(typeof log!=="undefined") log.warn("分类树抓取失败 "+c.name+": "+e.message); }
    cat.children.forEach(function(ch){ch.filters=cat.filters;});
    return cat;
  });
}

// 首页板块：站内真实板块标题（.section-header-title，2026-12-27 实抓：近期热门电影/近期热门剧集/最近更新/近期热门日韩剧等），按标题切分首页取各板块条目；「专题列表」为专题卡非影片条目，解析为空自动跳过。
function parseSections(body){
  var heads=[],re=/class="section-header-title">([^<]{1,20})<\/div>/g,m;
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
  var cls=parts[1]||"";
  var area=filters["地区"]?(AREA_MAP[filters["地区"]]||filters["地区"]):"";
  var lang=filters["语言"]||"";
  var year=filters["年份"]?(YEAR_MAP[filters["年份"]]||filters["年份"]):"";
  var by=filters["排序"]?(SORT_MAP[filters["排序"]]||"3"):"3";
  var path="/show/"+encodeURIComponent(parts[0])+"-"+encodeURIComponent(cls)+"-"+
    encodeURIComponent(area)+"-"+encodeURIComponent(lang)+"-"+encodeURIComponent(year)+
    "-"+by+"-"+page+".html";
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
    var sid=(href.match(/sid\/(\d+)\//)||href.match(/\/(?:play|player)\/\d+-(\d+)-\d+/)||[])[1]||"1";
    if(!lineMap[sid]){lineMap[sid]=[];order.push(sid);}
    var dup=false;
    for(var i=0;i<lineMap[sid].length;i++) if(lineMap[sid][i].id===href){dup=true;
      if(lineMap[sid][i].name==="正片"&&name!=="正片") lineMap[sid][i].name=name;}
    if(!dup) lineMap[sid].push({name:name,id:href});
  }
  var labels=[],lm,lr=/class="source-item-label">([^<]{1,20})</g;
  while((lm=lr.exec(body))!==null) labels.push(clean(lm[1]));
  var lines=order.map(function(sid,i){return {name:labels[i]||("线路"+(i+1)),episodes:lineMap[sid]};});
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
