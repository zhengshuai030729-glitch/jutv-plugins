/* @plugin
{
  "id": "cn.acfun.www",
  "name": "AcFun",
  "version": "1.0.0",
  "apiVersion": 1,
  "type": "js",
  "author": "JuTV",
  "description": "AcFun 公开接口插件：频道/子频道、频道排行榜板块（日/周/月榜筛选）、搜索、详情分P、播放页 ksPlayJson m3u8 直链；排行榜单页最多取100条本地分页",
  "minAppVersion": "1.2.0",
  "permissions": {
    "domains": [
      "acfun.cn",
      "*.acfun.cn"
    ],
    "cookie": true,
    "storage": false
  },
  "config": []
}
*/
var UA="Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120 Safari/537.36";

var BASE="https://www.acfun.cn";
function init(cfg){return {name:"AcFun"};}
function getJson(path){
  var r=http.get(BASE+path,{headers:{"User-Agent":UA,"Referer":BASE+"/"}});
  if(r.status!==200) throw new Error("AcFun 请求失败 HTTP "+r.status+"，请稍后重试");
  var d; try{d=JSON.parse(r.body);}catch(e){throw new Error("AcFun 接口返回异常，站点可能改版");}
  if(d.result!==0) throw new Error("AcFun 接口错误 "+(d.error_msg||d.result));
  return d;
}
function sub(id,name){return {id:String(id),name:name};}
var PERIODS={"日榜":"DAY","周榜":"WEEK","月榜":"MONTH"};
function mkCat(id,name,children){
  return {id:String(id),name:name,filters:{"周期":["日榜","周榜","月榜"]},
    children:(children||[]).map(function(c){c.filters={"周期":["日榜","周榜","月榜"]};return c;})};
}
var CATEGORIES=[
 mkCat(0,"全站",[sub(0,"全站排行")]),
 mkCat(1,"动画",[sub(106,"动画综合"),sub(190,"短片·手书·配音"),sub(107,"MAD·AMV"),sub(108,"MMD·3D"),sub(207,"虚拟偶像"),sub(159,"动画资讯"),sub(133,"COSPLAY·声优"),sub(99,"特摄"),sub(212,"次元衍生")]),
 mkCat(60,"娱乐",[sub(206,"搞笑"),sub(87,"鬼畜"),sub(188,"明星")]),
 mkCat(201,"生活",[sub(86,"生活日常"),sub(88,"萌宠"),sub(89,"美食"),sub(204,"旅行"),sub(127,"手工·绘画"),sub(205,"美妆·造型")]),
 mkCat(58,"音乐",[sub(215,"治愈系"),sub(136,"原创·翻唱"),sub(137,"演奏·乐器"),sub(103,"Vocaloid"),sub(139,"综合音乐"),sub(185,"音乐选集·电台")]),
 mkCat(123,"舞蹈·偶像",[sub(134,"宅舞"),sub(135,"综合舞蹈"),sub(129,"偶像"),sub(208,"中国舞")]),
 mkCat(59,"游戏",[sub(214,"王者荣耀"),sub(210,"我的世界"),sub(216,"和平精英"),sub(217,"第五人格"),sub(85,"英雄联盟"),sub(145,"电子竞技"),sub(186,"网络游戏"),sub(84,"主机单机"),sub(187,"手机游戏"),sub(165,"桌游卡牌")]),
 mkCat(70,"科技",[sub(209,"手办模玩"),sub(90,"科技制造"),sub(189,"人文科普"),sub(122,"汽车"),sub(91,"数码家电"),sub(151,"演讲·公开课")]),
 mkCat(68,"影视",[sub(219,"影视混剪"),sub(192,"预告·花絮"),sub(193,"电影杂谈"),sub(194,"连载社"),sub(195,"综艺show"),sub(196,"纪录片·短片")]),
 mkCat(69,"体育",[sub(152,"综合体育"),sub(94,"足球"),sub(95,"篮球"),sub(153,"搏击健身"),sub(93,"极限竞速")]),
 mkCat(125,"鱼塘",[sub(183,"普法安全"),sub(92,"国防军事"),sub(131,"历史"),sub(132,"新鲜事·正能量")])
];
var PARENT={};
CATEGORIES.forEach(function(c){(c.children||[]).forEach(function(ch){PARENT[ch.id]=c.id;});});
function rankItem(v){
  return {id:String(v.dougaId||v.contentId),title:v.contentTitle||"",
    poster:v.coverUrl||v.cover||"",type:v.channelName||"",
    remarks:(v.userName?v.userName+" · ":"")+(v.viewCountShow||"")};
}
function rank(channelId,subId,limit,period){
  var d=getJson("/rest/pc-direct/rank/channel?channelId="+channelId+"&subChannelId="+(subId||"")+
    "&rankLimit="+limit+"&rankPeriod="+(period||"DAY"));
  return (d.rankList||[]).map(rankItem).filter(function(x){return x.id&&x.title;});
}
function home(){
  var sections=[];
  var defs=[["全站日榜",0,""],["动画日榜",1,""],["游戏日榜",59,""],["音乐日榜",58,""],["影视日榜",68,""]];
  defs.forEach(function(def){try{var it=rank(def[1],def[2],24,"DAY");if(it.length)sections.push({name:def[0],items:it});}catch(e){}});
  if(!sections.length) throw new Error("AcFun 接口请求失败，请稍后重试");
  return {categories:CATEGORIES,items:sections[0].items,sections:sections};
}
function category(catId,page,filters){
  filters=filters||{};
  var period=PERIODS[filters["周期"]]||"DAY";
  var parent=PARENT[String(catId)];
  var channelId=parent!==undefined?parent:String(catId);
  var subId=(parent!==undefined&&String(catId)!==channelId)?String(catId):"";
  var limit=Math.min(100,page*30);
  var all=rank(channelId,subId,limit,period);
  var items=all.slice((page-1)*30,page*30);
  return {items:items,page:page,pageCount:Math.ceil(Math.min(100,all.length||100)/30),total:all.length};
}
function search(keyword,page){
  if(!keyword) return {items:[],page:page,pageCount:1,total:0};
  var d=getJson("/rest/pc-direct/search/video?keyword="+encodeURIComponent(keyword)+"&pageNo="+page+"&pageSize=30");
  var items=(d.videoList||[]).map(function(v){
    return {id:String(v.id||v.contentId),title:String(v.title||"").replace(/<[^>]*>/g,""),
      poster:v.coverUrl||"",remarks:(v.userName?v.userName+" · ":"")+(v.viewCountInfo||"")};
  }).filter(function(x){return x.id&&x.title;});
  return {items:items,page:page,pageCount:Math.ceil((d.totalNum||items.length)/30),total:d.totalNum||items.length};
}
function fetchDetailPage(acId){
  var r=http.get(BASE+"/v/ac"+acId,{headers:{"User-Agent":UA,"Referer":BASE+"/"}});
  if(r.status!==200) throw new Error("AcFun 详情请求失败 HTTP "+r.status);
  return r.body;
}
function detail(vodId){
  var body=fetchDetailPage(vodId);
  var t=body.match(/<title\s*>([^<]+)<\/title>/);
  var title=t?t[1].replace(/\s*-\s*AcFun.*$/,"").trim():("ac"+vodId);
  var og=body.match(/property="og:image" content="([^"]+)"/)||body.match(/"coverUrl":"([^"]+)"/);
  var eps=[];
  var vm=body.match(/"videoList":\[([\s\S]*?)\],"isThrowBanana"/);
  if(vm){
    var re=/"title":"([^"]*)"[^}]*?"id":"(\d+)"/g,m,idx=0;
    while((m=re.exec(vm[1]))!==null){idx++;eps.push({name:m[1]||("P"+idx),id:String(vodId)+"|"+idx});}
  }
  if(!eps.length) eps=[{name:"正片",id:String(vodId)+"|1"}];
  return {item:{id:String(vodId),title:title,poster:og?og[1]:""},intro:"",
    lines:[{name:"AcFun",episodes:eps}]};
}
function play(episodeId){
  var p=String(episodeId).split("|");
  var acId=p[0],idx=parseInt(p[1]||"1",10);
  var path="/v/ac"+acId+(idx>1?("_"+idx):"");
  var r=http.get(BASE+path,{headers:{"User-Agent":UA,"Referer":BASE+"/"}});
  if(r.status!==200) throw new Error("AcFun 播放页请求失败 HTTP "+r.status);
  var m=r.body.match(/ksPlayJson":"((?:\\.|[^"\\])*)"/);
  if(!m) throw new Error("AcFun 未找到播放信息，可能需登录或为付费/地区限制内容，插件不绕登录");
  var jsonStr;
  try{jsonStr=JSON.parse('"'+m[1]+'"');}catch(e){throw new Error("AcFun 播放信息解析失败，站点可能改版");}
  var info; try{info=JSON.parse(jsonStr);}catch(e){throw new Error("AcFun 播放信息解析失败，站点可能改版");}
  var reps=[];
  (info.adaptationSet||[]).forEach(function(s){(s.representation||[]).forEach(function(x){if(x.url)reps.push(x);});});
  if(!reps.length) throw new Error("AcFun 未返回直链，可能需登录或为付费内容");
  reps.sort(function(a,b){return (a.height||0)-(b.height||0);});
  var pick=reps[0];
  reps.forEach(function(x){if((x.height||0)<=720)pick=x;});
  return {url:pick.url,format:/\.m3u8/.test(pick.url)?"hls":"mp4",
    headers:{"Referer":BASE+"/","User-Agent":UA}};
}
