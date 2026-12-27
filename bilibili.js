/* @plugin
{
  "id": "com.bilibili.www",
  "name": "哔哩哔哩",
  "version": "1.0.0",
  "apiVersion": 1,
  "type": "js",
  "author": "JuTV",
  "description": "B站公开接口插件：分区/子分区、综合热门与分区最新板块、搜索、详情分P、公开 playurl 直链（未登录最高720P；大会员/付费/地区限制如实报错不绕登录）",
  "minAppVersion": "1.2.0",
  "permissions": {
    "domains": [
      "bilibili.com",
      "*.bilibili.com",
      "api.bilibili.com",
      "*.hdslb.com",
      "*.akamaized.net",
      "*.bilivideo.com",
      "*.bilivideo.cn",
      "*.biliapi.net"
    ],
    "cookie": true,
    "storage": false
  },
  "config": []
}
*/
var UA="Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120 Safari/537.36";

var API="https://api.bilibili.com";
function init(cfg){return {name:"哔哩哔哩"};}
function getJson(path){
  var r=http.get(API+path,{headers:{"User-Agent":UA,"Referer":"https://www.bilibili.com/"}});
  if(r.status!==200) throw new Error("哔哩哔哩请求失败 HTTP "+r.status+"，请稍后重试");
  var d; try{d=JSON.parse(r.body);}catch(e){throw new Error("哔哩哔哩接口返回异常，站点可能改版");}
  if(d.code!==0) throw new Error("哔哩哔哩接口错误 "+d.code+" "+(d.message||"")+"（可能需登录或触发风控）");
  return d.data;
}
function fmtDur(s){s=+s||0;var m=Math.floor(s/60),x=s%60;return m+":"+(x<10?"0":"")+x;}
function toItem(v){
  if(!v||!v.bvid) return null;
  return {id:v.bvid,title:String(v.title||"").replace(/<[^>]*>/g,""),
    poster:v.pic?(v.pic.indexOf("http")===0?v.pic:"https:"+v.pic):"",
    type:v.tname||v.typename||"",remarks:(v.owner&&v.owner.name?v.owner.name+" · ":"")+(v.duration?fmtDur(v.duration):"")};
}
function sub(id,name){return {id:String(id),name:name};}
var CATEGORIES=[
 {id:"0",name:"综合热门",children:[sub(0,"全站热门")]},
 {id:"1",name:"动画",children:[sub(24,"MAD·AMV"),sub(25,"MMD·3D"),sub(47,"短片·手书·配音"),sub(210,"手办·模玩"),sub(86,"特摄")]},
 {id:"13",name:"番剧",children:[sub(32,"完结动画"),sub(33,"连载动画"),sub(51,"资讯"),sub(152,"官方延伸")]},
 {id:"167",name:"国创",children:[sub(153,"国产动画"),sub(168,"国产原创相关"),sub(169,"布袋戏"),sub(195,"动态漫·广播剧"),sub(170,"资讯")]},
 {id:"3",name:"音乐",children:[sub(28,"原创音乐"),sub(31,"翻唱"),sub(30,"VOCALOID·UTAU"),sub(194,"电音"),sub(59,"演奏"),sub(193,"MV"),sub(29,"音乐现场"),sub(130,"音乐综合")]},
 {id:"129",name:"舞蹈",children:[sub(20,"宅舞"),sub(198,"街舞"),sub(199,"明星舞蹈"),sub(200,"中国舞"),sub(154,"舞蹈综合"),sub(156,"舞蹈教程")]},
 {id:"4",name:"游戏",children:[sub(17,"单机游戏"),sub(171,"电子竞技"),sub(172,"手机游戏"),sub(65,"网络游戏"),sub(173,"桌游棋牌"),sub(121,"GMV"),sub(136,"音游"),sub(19,"Mugen")]},
 {id:"36",name:"知识",children:[sub(201,"科学科普"),sub(124,"社科·法律·心理"),sub(228,"人文历史"),sub(207,"财经商业"),sub(208,"校园学习"),sub(209,"职业职场"),sub(229,"设计·创意"),sub(122,"野生技能协会")]},
 {id:"188",name:"科技",children:[sub(95,"数码"),sub(230,"软件应用"),sub(231,"计算机技术"),sub(232,"科工机械"),sub(233,"极客DIY")]},
 {id:"160",name:"生活",children:[sub(138,"搞笑"),sub(21,"日常"),sub(76,"美食圈"),sub(75,"动物圈"),sub(161,"手工"),sub(162,"绘画"),sub(163,"运动"),sub(174,"汽车"),sub(176,"其他")]},
 {id:"119",name:"鬼畜",children:[sub(22,"鬼畜调教"),sub(26,"音MAD"),sub(126,"人力VOCALOID"),sub(216,"鬼畜剧场"),sub(127,"教程演示")]},
 {id:"155",name:"时尚",children:[sub(157,"美妆护肤"),sub(158,"仿妆cos"),sub(164,"穿搭"),sub(159,"时尚潮流")]},
 {id:"5",name:"娱乐",children:[sub(71,"综艺"),sub(137,"明星")]},
 {id:"181",name:"影视",children:[sub(182,"影视杂谈"),sub(183,"影视剪辑"),sub(184,"预告·资讯"),sub(185,"小剧场"),sub(85,"短片"),sub(186,"纪录片"),sub(187,"电影"),sub(188,"电视剧")]}
];
function popular(page,ps){
  var d=getJson("/x/web-interface/popular?ps="+(ps||30)+"&pn="+page);
  var items=(d.list||[]).map(toItem).filter(function(x){return x;});
  return {items:items,page:page,pageCount:0,total:0};
}
function newlist(rid,page,ps){
  var d=getJson("/x/web-interface/newlist?rid="+rid+"&type=0&ps="+(ps||30)+"&pn="+page);
  var items=(d.archives||[]).map(toItem).filter(function(x){return x;});
  return {items:items,page:page,pageCount:0,total:0};
}
function home(){
  var sections=[];
  var defs=[["综合热门",function(){return popular(1,24).items;}],
            ["动画最新",function(){return newlist(1,1,24).items;}],
            ["番剧最新",function(){return newlist(13,1,24).items;}],
            ["游戏最新",function(){return newlist(4,1,24).items;}],
            ["影视最新",function(){return newlist(181,1,24).items;}]];
  defs.forEach(function(def){try{var it=def[1]();if(it.length)sections.push({name:def[0],items:it});}catch(e){}});
  if(!sections.length) throw new Error("哔哩哔哩接口请求失败，请稍后重试");
  return {categories:CATEGORIES,items:sections[0].items,sections:sections};
}
function category(catId,page,filters){
  if(String(catId)==="0") return popular(page,30);
  // 一级分区用 newlist 最新（子分区返回空、pn 不生效，实测：单页50条）；
  // 子分区用 ranking/region 分区排行本地分页。
  var MAIN={"1":1,"13":1,"167":1,"3":1,"129":1,"4":1,"36":1,"188":1,"160":1,"119":1,"155":1,"5":1,"181":1};
  if(MAIN[String(catId)]){
    if(page>1)return {items:[],page:page,pageCount:1,total:0};
    var nl=newlist(catId,1,50);
    nl.pageCount=1;return nl;
  }
  var d=getJson("/x/web-interface/ranking/region?rid="+encodeURIComponent(catId)+"&day=7");
  var all=(Array.isArray(d)?d:[]).map(function(v){
    return {id:v.bvid,title:String(v.title||"").replace(/<[^>]*>/g,""),
      poster:v.pic?(v.pic.indexOf("http")===0?v.pic:"https:"+v.pic):"",
      type:v.typename||"",remarks:(v.author?v.author+" · ":"")+(v.play?("播放 "+v.play):"")};
  }).filter(function(x){return x.id&&x.title;});
  return {items:all.slice((page-1)*30,page*30),page:page,
    pageCount:Math.max(1,Math.ceil(all.length/30)),total:all.length};
}
function search(keyword,page){
  if(!keyword) return {items:[],page:page,pageCount:1,total:0};
  var d=getJson("/x/web-interface/search/type?search_type=video&keyword="+encodeURIComponent(keyword)+"&page="+page);
  var items=(d.result||[]).map(function(v){
    return {id:v.bvid,title:String(v.title||"").replace(/<[^>]*>/g,""),
      poster:v.pic?(v.pic.indexOf("http")===0?v.pic:"https:"+v.pic):"",
      type:v.typename||"",remarks:(v.author?v.author+" · ":"")+(v.duration||"")};
  }).filter(function(x){return x.id&&x.title;});
  return {items:items,page:page,pageCount:d.numPages||0,total:d.numResults||items.length};
}
function detail(vodId){
  var pages=getJson("/x/player/pagelist?bvid="+encodeURIComponent(vodId));
  if(!pages||!pages.length) throw new Error("哔哩哔哩未找到该视频分P，可能已删除或需登录");
  var eps=pages.map(function(p,i){
    return {name:pages.length>1?("P"+(i+1)+" "+(p.part||"")):(p.part||"正片"),id:vodId+"|"+p.cid};
  });
  var poster=pages[0].first_frame||"";
  if(poster&&poster.indexOf("http")!==0) poster="https:"+poster;
  return {item:{id:String(vodId),title:pages[0].part||String(vodId),poster:poster},
    intro:"",lines:[{name:"哔哩哔哩",episodes:eps}]};
}
function play(episodeId){
  var p=String(episodeId).split("|");
  if(p.length<2) throw new Error("哔哩哔哩播放参数异常");
  var d=getJson("/x/player/playurl?bvid="+encodeURIComponent(p[0])+"&cid="+encodeURIComponent(p[1])+"&qn=64&fnval=1&platform=html5");
  var url=d&&d.durl&&d.durl[0]&&d.durl[0].url;
  if(!url) throw new Error("哔哩哔哩未返回直链，可能为大会员/付费/地区限制内容，插件不绕登录");
  return {url:url,format:"mp4",headers:{"Referer":"https://www.bilibili.com/","User-Agent":UA}};
}
