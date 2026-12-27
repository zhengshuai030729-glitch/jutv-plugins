/* @plugin
{
  "id": "cc.skr2.www",
  "name": "樱之空动漫",
  "version": "1.0.0",
  "apiVersion": 1,
  "type": "js",
  "author": "JuTV",
  "description": "樱之空动漫 skr2.cc 公开页面插件（MacCMS 前端）：桜漫/桜歌/桜剧/影视/桜学一级+二级、首页热播/排行榜板块、详情多线路选集、播放页 player_aaaa 直链；搜索/播放页可能触发站内人机验证（插件不绕验证码，如实报错）",
  "minAppVersion": "1.2.0",
  "permissions": {
    "domains": [
      "skr2.cc",
      "*.skr2.cc",
      "skr1.cc",
      "*.skr1.cc",
      "*.yinyzk.xyz",
      "*.ffzy-plays50.com",
      "*.ffzy-online6.com",
      "*.xluuss.com",
      "*.bfvvs.com",
      "*.gsuus.com",
      "*.jisuzyv.com",
      "*.fengbao15.com",
      "*.yzzy33-play.vip",
      "*.yzzy37-play.vip",
      "*.lfthirtytwo.com",
      "*.sbjxc.com",
      "*.vvvip-plays33.cc",
      "*.cdn1.vip",
      "*.mtzy2.com"
    ],
    "cookie": true,
    "storage": false
  },
  "config": [
    {
      "key": "baseUrl",
      "label": "站点地址",
      "type": "text",
      "default": "https://www.skr2.cc"
    }
  ]
}
*/
var UA="Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120 Safari/537.36";

var BASE="https://www.skr2.cc";
function init(cfg){if(cfg&&cfg.baseUrl)BASE=String(cfg.baseUrl).replace(/\/$/,"");return {name:"樱之空动漫"};}
function get(path){
  var url=path.indexOf("http")===0?path:BASE+path;
  var r=http.get(url,{headers:{"User-Agent":UA,"Referer":BASE+"/"}});
  if(/人机验证/.test(r.body)) throw new Error("樱之空该功能触发站内人机验证，插件无法绕过，请稍后重试或换源");
  if(r.status!==200) throw new Error("樱之空请求失败 HTTP "+r.status+"，站点可能改版或暂时不可达");
  return r.body;
}
function clean(s){return String(s||"").replace(/<[^>]*>/g,"").replace(/&nbsp;/g," ").replace(/&amp;/g,"&").replace(/\s+/g," ").trim();}
function abs(u){if(!u)return "";if(u.indexOf("//")===0)return "https:"+u;if(u.indexOf("http")===0)return u;return BASE+(u.charAt(0)==="/"?"":"/")+u;}
function parseItems(body,limit){
  var items=[],seen={},re=/href="\/voddetail\/(\d+)\/"/g,m;
  limit=limit||60;
  while((m=re.exec(body))!==null){
    var id=m[1]; if(seen[id])continue;
    var seg=body.slice(m.index,m.index+2200);
    var t=seg.match(/class="vodlist_title"[^>]*>([^<]{1,80})</)||seg.match(/title="([^"]{1,80})"/)||seg.match(/alt="([^"]{1,80})"/);
    if(!t)continue;
    var title=clean(t[1]); if(!title)continue;
    var poster="",imgRe=/<img[^>]*>/g,im;
    while((im=imgRe.exec(seg))!==null){
      var u=(im[0].match(/data-original="([^"]+)"/)||im[0].match(/data-src="([^"]+)"/)||im[0].match(/\ssrc="([^"]+)"/)||[])[1]||"";
      if(!u||/placeholder|load\.gif|logo|data:image/.test(u))continue;
      poster=u;break;
    }
    if(!poster){var bg=seg.match(/background(?:-image)?:\s*url\(([^)]+)\)/)||seg.match(/data-original="([^"]+)"/);if(bg)poster=bg[1].replace(/['"]/g,"");}
    var rem=seg.match(/class="pic_text[^"]*">(?:<span[^>]*>[^<]*<\/span>)?<p>([^<]{1,30})<\/p>/)||seg.match(/class="pic_text[^"]*">([^<]{1,30})</);
    var scoreM=seg.match(/class="text_dy">([\d.]+)</);
    seen[id]=true;
    var item={id:id,title:title,poster:poster?abs(poster):"",remarks:rem?clean(rem[1]):""};
    if(scoreM)item.score=scoreM[1];
    items.push(item);
    if(items.length>=limit)break;
  }
  return items;
}
var CATEGORIES=[
 {id:"1",name:"桜漫",children:[{id:"46",name:"日漫"},{id:"47",name:"国漫"},{id:"85",name:"美漫"}]},
 {id:"3",name:"桜歌",children:[]},
 {id:"32",name:"桜剧",children:[]},
 {id:"80",name:"影视",children:[{id:"84",name:"电影"},{id:"91",name:"综艺"},{id:"92",name:"短剧"},{id:"81",name:"大陆剧"},{id:"82",name:"港台剧"},{id:"83",name:"海外剧"}]},
 {id:"2",name:"桜学",children:[{id:"74",name:"日语学习"}]},
 {id:"22",name:"时间表",children:[]},
 {id:"69",name:"一览表",children:[]},
 {id:"90",name:"猜你喜欢",children:[]}
];
function home(){
  var body=get("/");
  var heads=[],re=/<h3 class="title">([^<]{2,20})<\/h3>/g,m;
  while((m=re.exec(body))!==null)heads.push({name:clean(m[1]),start:m.index,end:re.lastIndex});
  var sections=[];
  for(var i=0;i<heads.length;i++){
    var seg=body.slice(heads[i].end,i+1<heads.length?heads[i+1].start:body.length);
    var items=parseItems(seg,30);
    if(items.length)sections.push({name:heads[i].name,items:items});
  }
  var items=parseItems(body);
  if(!items.length&&!sections.length)throw new Error("樱之空首页未解析到影片，站点可能改版或触发验证");
  return {categories:CATEGORIES,items:sections.length?sections[0].items:items,sections:sections};
}
function category(catId,page,filters){
  // 站内分类页无分页链接、一页列全（实测约97条），单页返回防重复翻页
  if(page>1)return {items:[],page:page,pageCount:1,total:0};
  var path="/vodshow/"+encodeURIComponent(catId)+"-----------/";
  var body=get(path);
  var cut=body.indexOf("vodlist vodlist_wi");
  if(cut<0)cut=body.indexOf("type_list_menu");
  var seg=cut>0?body.slice(cut):body;
  var tail=seg.indexOf("list_scroll");
  var tail2=seg.indexOf("ranklist_r");
  if(tail2>0&&(tail<0||tail2<tail))tail=tail2;
  if(tail>0)seg=seg.slice(0,tail);
  var items=parseItems(seg,120);
  return {items:items,page:1,pageCount:1,total:items.length};
}
function search(keyword,page){
  if(!keyword)return {items:[],page:page,pageCount:1,total:0};
  if(page>1)return {items:[],page:page,pageCount:1,total:0};
  var url=BASE+"/index.php/ajax/suggest?mid=1&wd="+encodeURIComponent(keyword)+"&limit=100";
  var r=http.get(url,{headers:{"User-Agent":UA,"Referer":BASE+"/","X-Requested-With":"XMLHttpRequest"}});
  if(/人机验证/.test(r.body))throw new Error("樱之空搜索触发站内人机验证，插件无法绕过，请用分类浏览");
  if(r.status!==200)throw new Error("樱之空搜索请求失败 HTTP "+r.status);
  var d;try{d=JSON.parse(r.body);}catch(e){throw new Error("樱之空搜索接口返回异常，站点可能改版");}
  var items=(d.list||[]).map(function(v){return {id:String(v.id),title:v.name||"",poster:v.pic?abs(v.pic):""};})
    .filter(function(x){return x.id&&x.title;});
  return {items:items,page:1,pageCount:1,total:d.total||items.length};
}
function detail(vodId){
  var body=get("/voddetail/"+encodeURIComponent(vodId)+"/");
  var t=body.match(/<title>([^<]+)<\/title>/);
  var title=t?clean(t[1]).replace(/^[^《]*《([^》]+)》.*$/,"$1"):("影片 "+vodId);
  var og=body.match(/property="og:image" content="([^"]+)"/);
  if(!og){var im=body.match(new RegExp('<img src="([^"]+)"[^>]*alt="'+title.replace(/[.*+?^${}()|[\]\\]/g,"\\$&")+'"'));if(im)og=im;}
  var lineMap={},order=[],re=/href="(\/vodplay\/\d+-(\d+)-(\d+)\/)"[^>]*>([^<]*)</g,m;
  while((m=re.exec(body))!==null){
    var href=m[1],sid=m[2],name=clean(m[4]);
    if(!name||name==="立即播放")continue;
    if(!lineMap[sid]){lineMap[sid]=[];order.push(sid);}
    var dup=false;
    for(var i=0;i<lineMap[sid].length;i++)if(lineMap[sid][i].id===href)dup=true;
    if(!dup)lineMap[sid].push({name:name,id:href});
  }
  var lines=order.map(function(sid,i){return {name:"线路"+(i+1),episodes:lineMap[sid]};})
    .filter(function(l){return l.episodes.length;});
  if(!lines.length)throw new Error("樱之空详情页未解析到选集，可能需登录或站点改版");
  var introM=body.match(/(?:剧情简介|简介)[：:]\s*(?:<[^>]+>)*([^<]{10,600})/);
  return {item:{id:String(vodId),title:title,poster:og?abs(og[1]):""},
    intro:introM?clean(introM[1]):"",lines:lines};
}
function play(episodeId){
  var id=String(episodeId);
  if(/^https?:\/\//.test(id)&&/\.(m3u8|mp4)/.test(id))
    return {url:id,format:/\.mp4/.test(id)?"mp4":"hls",headers:{"Referer":BASE+"/","User-Agent":UA}};
  var body=get(id);
  var url="";
  var pm=body.match(/player_aaaa\s*=\s*(\{[\s\S]*?\})\s*</)||body.match(/player_aaaa\s*=\s*(\{[^;]*\});/);
  if(pm){try{var pd=JSON.parse(pm[1]);url=pd.url||"";
    if(pd.encrypt===1)url=decodeURIComponent(url);
    else if(pd.encrypt===2)url=decodeURIComponent(crypto.base64Decode(url));}catch(e){}}
  if(!url){var mm=body.match(/https?:\/\/[^"'\\ ]+\.m3u8[^"'\\ ]*/);if(mm)url=mm[0].replace(/\\\//g,"/");}
  if(!url)throw new Error("樱之空播放页未找到直链，可能需验证/登录或站点改版，请换线路");
  if(url.indexOf("*")>=0)url=url.split("*")[0];
  if(!/^https?:\/\//.test(url))url=abs(url);
  return {url:url,format:/\.mp4/.test(url)?"mp4":"hls",headers:{"Referer":BASE+"/","User-Agent":UA}};
}
