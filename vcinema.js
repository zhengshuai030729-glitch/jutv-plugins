/* @plugin
{
  "id": "cn.vcinema.pumpkin",
  "name": "南瓜电影",
  "version": "1.0.3",
  "apiVersion": 1,
  "type": "js",
  "author": "JuTV",
  "description": "南瓜电影 v.vcinema.cn 公开接口插件：分类/搜索/详情/选集，播放需会员或登录时如实报错",
  "minAppVersion": "1.2.0",
  "permissions": {
    "domains": ["v.vcinema.cn", "*.vcinema.cn", "*.vcinema.com.cn", "*.alicdn.com", "*.aliyuncs.com"],
    "cookie": true,
    "storage": true
  },
  "config": [
    { "key": "baseUrl", "label": "站点地址", "type": "text", "default": "https://v.vcinema.cn" }
  ]
}
*/
// 南瓜电影（v.vcinema.cn）JS 单文件插件
// 接口逆向结论（公开前端代码 + 实测）：
// - API 域名 https://open-web-api-v2.vcinema.cn/v5.0/
// - 请求需签名头：token/verify_info 由 GET https://oauth-api.vcinema.cn/apply_api_token 下发
//   （官网拦截器在 190410000000 安全校验失败时即刷新令牌重试）；
//   signature_nonce = AES-128-CBC(key/iv 见官网 bundle) 加密「随机数+时间戳」的 hex，
//   signature_secret = Base64(HMAC-SHA1(METHOD & %2F & encodeURIComponent(参数串), token + "&"))。
//   v1.0.0 误用明文 nonce 且刮 SSR 令牌，国内真机报安全校验失败，v1.0.1 按官网原文修复。
// - 首页 GET home/get_home_info_v9?template_mode=MAIN（频道页 template_mode=MOVIE/SERIES）
// - 分类体系（v1.0.2 修复，官网 /filtrate 筛选页 bundle 原文）：
//   GET search/get_filtrate_v2?user_type= 返回筛选配置数组，每项
//   {filtrate_catg_type, filtrate_catg_obj:[{filtrate_name, filtrate_type}]}，
//   维度即 getFiltrate 字段 film_television/movie_types/movie_country/movie_year/movie_sort，
//   每维首项为默认值。插件据此建树：一级=film_television 选项（电影/剧集等），
//   二级=movie_types 类型选项，地区/年份/排序作 filters；分类 id 编码真实 filtrate_type。
//   v1.0.1 只用首页板块名作一级、无子分类，真机反馈电影/剧集下无子分类。
// - 搜索/筛选 POST search/get_search_result_v4
//   {search_key,page_num(0起),page_size,movie_types,movie_country,movie_year,movie_sort,film_television}
// - 选集 GET movie/get_movie_season_list/{movie_id}
// - 播放 POST media/get_play_movie_urls_v3 {movie_id,user_id:0,resolution:"SD"}
// 边界：只用公开接口，不绕过会员/登录/地区限制；拿不到播放地址时抛人话错误。
var BASE = "https://v.vcinema.cn";
var API = "https://open-web-api-v2.vcinema.cn/v5.0/";
var UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36";
var SESSION = null;

function init(cfg) {
  if (cfg && cfg.baseUrl) BASE = String(cfg.baseUrl).replace(/\/$/, "");
  return { name: "南瓜电影" };
}

/* ---------- 纯 JS SHA1 / HMAC-SHA1 / Base64（沙箱无 HmacSHA1） ---------- */
function utf8Bytes(str) {
  var bytes = [];
  var s = unescape(encodeURIComponent(str));
  for (var i = 0; i < s.length; i++) bytes.push(s.charCodeAt(i) & 0xff);
  return bytes;
}
function sha1Bytes(input) {
  var bytes = input.slice();
  var bitLen = bytes.length * 8;
  bytes.push(0x80);
  while (bytes.length % 64 !== 56) bytes.push(0);
  // 64 位长度（高 32 位为 0，插件内字符串远小于 2^29 字节）
  bytes.push(0, 0, 0, 0);
  bytes.push((bitLen >>> 24) & 0xff, (bitLen >>> 16) & 0xff, (bitLen >>> 8) & 0xff, bitLen & 0xff);
  var h0 = 0x67452301, h1 = 0xEFCDAB89, h2 = 0x98BADCFE, h3 = 0x10325476, h4 = 0xC3D2E1F0;
  function rol(v, n) { return (v << n) | (v >>> (32 - n)); }
  for (var chunk = 0; chunk < bytes.length; chunk += 64) {
    var w = [];
    for (var i = 0; i < 16; i++) {
      w[i] = (bytes[chunk + i * 4] << 24) | (bytes[chunk + i * 4 + 1] << 16) |
             (bytes[chunk + i * 4 + 2] << 8) | bytes[chunk + i * 4 + 3];
    }
    for (i = 16; i < 80; i++) w[i] = rol(w[i - 3] ^ w[i - 8] ^ w[i - 14] ^ w[i - 16], 1);
    var a = h0, b = h1, c = h2, d = h3, e = h4;
    for (i = 0; i < 80; i++) {
      var f, k;
      if (i < 20) { f = (b & c) | ((~b) & d); k = 0x5A827999; }
      else if (i < 40) { f = b ^ c ^ d; k = 0x6ED9EBA1; }
      else if (i < 60) { f = (b & c) | (b & d) | (c & d); k = 0x8F1BBCDC; }
      else { f = b ^ c ^ d; k = 0xCA62C1D6; }
      var tmp = (rol(a, 5) + f + e + k + w[i]) | 0;
      e = d; d = c; c = rol(b, 30); b = a; a = tmp;
    }
    h0 = (h0 + a) | 0; h1 = (h1 + b) | 0; h2 = (h2 + c) | 0; h3 = (h3 + d) | 0; h4 = (h4 + e) | 0;
  }
  var out = [];
  [h0, h1, h2, h3, h4].forEach(function (h) {
    out.push((h >>> 24) & 0xff, (h >>> 16) & 0xff, (h >>> 8) & 0xff, h & 0xff);
  });
  return out;
}
function hmacSha1Base64(message, key) {
  var keyBytes = utf8Bytes(key);
  if (keyBytes.length > 64) keyBytes = sha1Bytes(keyBytes);
  while (keyBytes.length < 64) keyBytes.push(0);
  var ipad = [], opad = [];
  for (var i = 0; i < 64; i++) { ipad.push(keyBytes[i] ^ 0x36); opad.push(keyBytes[i] ^ 0x5c); }
  var inner = sha1Bytes(ipad.concat(utf8Bytes(message)));
  var digest = sha1Bytes(opad.concat(inner));
  var chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  var b64 = "";
  for (i = 0; i < digest.length; i += 3) {
    var n = (digest[i] << 16) | ((digest[i + 1] || 0) << 8) | (digest[i + 2] || 0);
    b64 += chars[(n >> 18) & 63] + chars[(n >> 12) & 63] +
           (i + 1 < digest.length ? chars[(n >> 6) & 63] : "=") +
           (i + 2 < digest.length ? chars[n & 63] : "=");
  }
  return b64;
}


/* ---------- 纯 JS AES-128-CBC 加密（官网 signature_nonce 用，CryptoJS 同算法） ---------- */
var AES_SBOX = null;
function aesSbox() {
  if (AES_SBOX) return AES_SBOX;
  var p = 1, q = 1, sbox = [];
  do {
    p = p ^ ((p << 1) & 0xff) ^ (p & 0x80 ? 0x1b : 0);
    q ^= (q << 1) & 0xff; q ^= (q << 2) & 0xff; q ^= (q << 4) & 0xff;
    q &= 0xff; if (q & 0x80) q ^= 0x09; q &= 0xff;
    var x = q, s = q;
    for (var i = 0; i < 4; i++) { x = ((x << 1) | (x >> 7)) & 0xff; s ^= x; }
    sbox[p] = (s ^ 0x63) & 0xff;
  } while (p !== 1);
  sbox[0] = 0x63;
  AES_SBOX = sbox;
  return sbox;
}
function aesEncryptBlock(block, roundKeys) {
  var sbox = aesSbox(), state = [];
  for (var i = 0; i < 16; i++) state[i] = block[i] ^ roundKeys[0][i];
  function xtime(a) { return ((a << 1) ^ (a & 0x80 ? 0x1b : 0)) & 0xff; }
  for (var round = 1; round <= 10; round++) {
    for (i = 0; i < 16; i++) state[i] = sbox[state[i]];
    var t = state.slice();
    for (var r = 0; r < 4; r++)
      for (var c = 0; c < 4; c++) state[c * 4 + r] = t[((c + r) % 4) * 4 + r];
    if (round < 10) {
      for (c = 0; c < 4; c++) {
        var a0 = state[c * 4], a1 = state[c * 4 + 1], a2 = state[c * 4 + 2], a3 = state[c * 4 + 3];
        state[c * 4]     = xtime(a0) ^ (xtime(a1) ^ a1) ^ a2 ^ a3;
        state[c * 4 + 1] = a0 ^ xtime(a1) ^ (xtime(a2) ^ a2) ^ a3;
        state[c * 4 + 2] = a0 ^ a1 ^ xtime(a2) ^ (xtime(a3) ^ a3);
        state[c * 4 + 3] = (xtime(a0) ^ a0) ^ a1 ^ a2 ^ xtime(a3);
      }
    }
    for (i = 0; i < 16; i++) state[i] ^= roundKeys[round][i];
  }
  return state;
}
function aesCbcEncryptHex(plain, keyStr, ivStr) {
  var sbox = aesSbox();
  var key = utf8Bytes(keyStr), iv = utf8Bytes(ivStr);
  var w = key.slice(), rcon = 1;
  while (w.length < 176) {
    var temp = w.slice(w.length - 4);
    if (w.length % 16 === 0) {
      temp = [sbox[temp[1]] ^ rcon, sbox[temp[2]], sbox[temp[3]], sbox[temp[0]]];
      rcon = ((rcon << 1) ^ (rcon & 0x80 ? 0x1b : 0)) & 0xff;
    }
    for (var i = 0; i < 4; i++) w.push(w[w.length - 16] ^ temp[i]);
  }
  var roundKeys = [];
  for (var r = 0; r <= 10; r++) roundKeys.push(w.slice(r * 16, r * 16 + 16));
  var data = utf8Bytes(plain);
  var pad = 16 - (data.length % 16);
  for (i = 0; i < pad; i++) data.push(pad);
  var prev = iv, out = [];
  for (var off = 0; off < data.length; off += 16) {
    var block = [];
    for (i = 0; i < 16; i++) block[i] = data[off + i] ^ prev[i];
    prev = aesEncryptBlock(block, roundKeys);
    out = out.concat(prev);
  }
  return out.map(function (b) { return ("0" + b.toString(16)).slice(-2); }).join("");
}
function signatureNonce(ts) {
  // 官网原文：AES.encrypt(ceil(65536*random) + timestamp).ciphertext.toString()（hex）
  var plain = String(Math.ceil(65536 * Math.random())) + String(ts);
  return aesCbcEncryptHex(plain, "QWRYI96347mnbvcx", "85201ACDEFHjklpx");
}

/* ---------- 会话与签名请求 ---------- */
function newDeviceId() {
  // 官网生成格式 xxxxxxxxx-yxyxxx-xxxx（21 字符）
  var e = time.now();
  return "xxxxxxxxx-yxyxxx-xxxx".replace(/[xy]/g, function (t) {
    var n = (e + 16 * Math.random()) % 16 | 0;
    e = Math.floor(e / 16);
    return (t === "x" ? n : (3 & n | 8)).toString(16);
  });
}
function saveSession() {
  try { storage.set("vcinema_session", JSON.stringify(SESSION)); } catch (e) { /* 忽略 */ }
}
function applyToken(device) {
  // 官网流程：GET oauth-api/apply_api_token（无签名，带 AES nonce 头）换 token/verify_info
  var ts = time.now();
  var headers = {
    "User-Agent": UA, "Referer": BASE + "/",
    "content-type": "application/json; charset=UTF-8",
    "channel": "PC02", "format": "JSON", "user_id": "0",
    "api_version": "5.1.9", "platform": "6", "app_version": "3.7.4",
    "timestamp": String(ts), "signature_nonce": signatureNonce(ts),
    "cid": device, "device_id": device, "session_id": "0",
    "device_info": "Windows_Chrome(120)", "platform_name": "tv-pc",
    "signature_secret": "", "verify_info": ""
  };
  var r = http.get("https://oauth-api.vcinema.cn/apply_api_token", { headers: headers });
  if (r.status !== 200) throw new Error("南瓜电影令牌申请失败 HTTP " + r.status);
  var json = JSON.parse(r.body);
  var c = json.content || {};
  if (String(json.code) !== "0000" || !c.token) {
    throw new Error("南瓜电影令牌申请失败：" + (json.message || json.code || "未知错误"));
  }
  return { token: c.token, verify: c.verify_info || "", device: device, at: time.now() };
}
function session(forceRefresh) {
  if (!forceRefresh && SESSION) return SESSION;
  var device = null;
  try {
    var cached = storage.get("vcinema_session");
    if (cached) {
      var c = JSON.parse(cached);
      if (c && c.device) device = c.device;
      if (!forceRefresh && c && c.token && time.now() - c.at < 6 * 3600 * 1000) {
        SESSION = c; return SESSION;
      }
    }
  } catch (e) { /* 忽略缓存错误 */ }
  SESSION = applyToken(device || newDeviceId());
  saveSession();
  return SESSION;
}

function api(method, action, params, data, retried) {
  var s = session();
  var ts = time.now();
  var nonce = signatureNonce(ts);
  var signParams = [
    ["action", action], ["api_version", "5.1.9"], ["app_version", "3.7.4"],
    ["cid", s.device], ["device_id", s.device], ["format", "JSON"],
    ["platform_name", "tv-pc"], ["session_id", 0],
    ["signature_nonce", nonce], ["timestamp", ts], ["user_id", 0]
  ];
  var qs = signParams.map(function (p) { return p[0] + "=" + encodeURIComponent(String(p[1])); }).join("&");
  var stringToSign = method + "&" + encodeURIComponent("/") + "&" + encodeURIComponent(qs);
  var signature = encodeURIComponent(hmacSha1Base64(stringToSign, s.token + "&"));
  var headers = {
    "User-Agent": UA, "Referer": BASE + "/",
    "content-type": "application/json; charset=UTF-8",
    "channel": "PC02", "format": "JSON", "user_id": "0",
    "api_version": "5.1.9", "platform": "6", "app_version": "3.7.4",
    "timestamp": String(ts), "signature_nonce": nonce,
    "cid": s.device, "device_id": s.device, "session_id": "0",
    "device_info": "Windows_Chrome(120)", "platform_name": "tv-pc",
    "signature_secret": signature, "verify_info": s.verify
  };
  var url = API + action.replace(/^\//, "");
  if (params) {
    var q = [];
    for (var k in params) q.push(k + "=" + encodeURIComponent(String(params[k])));
    if (q.length) url += "?" + q.join("&");
  }
  var r = method === "POST"
    ? http.post(url, JSON.stringify(data || {}), { headers: headers })
    : http.get(url, { headers: headers });
  if (r.status !== 200) throw new Error("南瓜电影接口请求失败 HTTP " + r.status + "（" + action + "）");
  var json;
  try { json = JSON.parse(r.body); } catch (e) { throw new Error("南瓜电影接口返回异常（非 JSON）"); }
  var code = String(json.error_code == null ? "" : json.error_code);
  if (code !== "0" && code !== "") {
    var msg = json.message || json.error_info || ("错误码 " + code);
    if (code === "121240000000" || msg.indexOf("地区") >= 0) {
      throw new Error("南瓜电影提示不适合此地区观看，当前网络地区受限");
    }
    if (code === "190410000000") {
      // 安全校验失败：按官网拦截器刷新令牌后自动重试一次
      if (!retried) {
        session(true);
        return api(method, action, params, data, true);
      }
      throw new Error("南瓜电影安全校验失败，令牌刷新后仍被拒绝，请稍后再试");
    }
    throw new Error("南瓜电影：" + msg);
  }
  return json.content || {};
}

function posterOf(m) {
  // v1.0.3 海报字段修复（官网 bundle 原文核对）：首页 daily_recommend_list
  // 每日推荐项的图字段是 horizontal_daily_img（官网首页轮播即用此字段，
  // 无 movie_vertical_pic），此前未取导致首页推荐全是渐变占位、分类页却正常
  // （分类/搜索项用 movie_vertical_pic/movie_image_url）。
  // 官网竖版海报还会把 .webp 换成 .jpg 再加载，一并照做；占位符全局替换。
  var p = m.movie_vertical_pic || m.vertical_daily_img || m.movie_image_url ||
          m.horizontal_daily_img || m.daily_img || m.movie_logo_image_url ||
          m.horizontal_pic || m.vertical_pic || m.pic || m.cover || "";
  // 横版每日图按官网尺寸 690x388 请求（卡片内裁切显示），竖版 400x560
  var horizontal = p === m.horizontal_daily_img || p === m.daily_img;
  return String(p)
    .replace(/<width>/g, horizontal ? "690" : "400")
    .replace(/<height>/g, horizontal ? "388" : "560")
    .replace(/\.webp(?=$|\?)/, ".jpg");
}
function toItem(m) {
  if (!m || m.movie_id == null) return null;
  return {
    id: String(m.movie_id),
    title: m.movie_name || m.movie_title || "南瓜电影",
    poster: posterOf(m),
    year: m.movie_year ? String(m.movie_year) : "",
    area: m.movie_country || "",
    type: m.movie_category || m.movie_type || "",
    remarks: m.movie_season_now_number_str || m.movie_number_str || m.movie_degree || "",
    score: m.movie_score ? String(m.movie_score) : ""
  };
}
function dedupeItems(list) {
  var seen = {}, out = [];
  (list || []).forEach(function (m) {
    var it = toItem(m);
    if (it && !seen[it.id]) { seen[it.id] = 1; out.push(it); }
  });
  return out;
}
function homeContent() {
  return api("GET", "/home/get_home_info_v9", {
    user_type: "", refresh_status: 1, template_mode: "MAIN",
    classification_id: "", assembly_version: 1
  });
}
function sectionsOf(content) {
  var sections = [];
  (content.home_template_info_list || []).forEach(function (sec) {
    var items = sec.assembly_movie_list || sec.catg_item_list || sec.movie_list || [];
    var name = sec.catg_name || sec.assembly_name || sec.name || "";
    if (name && items.length) sections.push({ name: name, items: items });
  });
  return sections;
}

/* ---------- 分类体系：search/get_filtrate_v2 筛选配置 ---------- */
var FILTRATE = null;
function filtrateConfig() {
  if (FILTRATE) return FILTRATE;
  try {
    var cached = storage.get("vcinema_filtrate");
    if (cached) {
      var c = JSON.parse(cached);
      if (c && c.at && time.now() - c.at < 24 * 3600 * 1000 && c.dims) {
        FILTRATE = c.dims; return FILTRATE;
      }
    }
  } catch (e) { /* 忽略缓存错误 */ }
  var content = api("GET", "/search/get_filtrate_v2", { user_type: "" });
  var list = Array.isArray(content) ? content
    : (content.filtrate_list || content.list || content.data || []);
  var dims = {};
  list.forEach(function (dim) {
    var key = dim && dim.filtrate_catg_type;
    var opts = (dim && dim.filtrate_catg_obj) || [];
    if (!key || !opts.length) return;
    dims[key] = opts.map(function (o) {
      return { name: String(o.filtrate_name || ""),
               type: o.filtrate_type == null ? "" : String(o.filtrate_type) };
    }).filter(function (o) { return o.name; });
  });
  if (!Object.keys(dims).length) throw new Error("南瓜电影分类配置为空");
  FILTRATE = dims;
  try { storage.set("vcinema_filtrate", JSON.stringify({ at: time.now(), dims: dims })); } catch (e) {}
  return dims;
}
function dimDefault(dims, key) {
  var opts = dims[key] || [];
  return opts.length ? opts[0].type : "";
}
function dimOptions(dims, key) {
  // 去掉首项默认值（官网首项为「全部」类默认选项），其余为真实子分类/筛选值
  return (dims[key] || []).slice(1);
}
function dimTypeByName(dims, key, name) {
  if (!name || name === "全部") return dimDefault(dims, key);
  var opts = dims[key] || [];
  for (var i = 0; i < opts.length; i++) if (opts[i].name === name) return opts[i].type;
  return name;
}
function catIdOf(filmType, typeType) {
  return "f|" + encodeURIComponent(filmType) + "|" + encodeURIComponent(typeType || "");
}
function buildCategories(dims) {
  var filterDims = [["地区", "movie_country"], ["年份", "movie_year"], ["排序", "movie_sort"]];
  var filters = {};
  filterDims.forEach(function (fd) {
    var names = dimOptions(dims, fd[1]).map(function (o) { return o.name; });
    if (names.length) filters[fd[0]] = names;
  });
  var typeOpts = dimOptions(dims, "movie_types");
  var filmOpts = dimOptions(dims, "film_television");
  if (!filmOpts.length) filmOpts = (dims.film_television || []).slice();
  return filmOpts.map(function (film) {
    return {
      id: catIdOf(film.type, ""),
      name: film.name,
      filters: filters,
      children: typeOpts.map(function (t) {
        return { id: catIdOf(film.type, t.type), name: t.name, filters: filters };
      })
    };
  });
}

function home() {
  var content = homeContent();
  var sections = sectionsOf(content);
  var items = dedupeItems(content.daily_recommend_list || []);
  if (!items.length && sections.length) items = dedupeItems(sections[0].items);
  var categories = [];
  try {
    categories = buildCategories(filtrateConfig());
  } catch (e) {
    // 筛选配置拿不到时回退首页板块（至少有列表），不编造子分类
    categories = sections.map(function (s) { return { id: s.name, name: s.name }; });
  }
  if (!categories.length) {
    categories = [{ id: "电影", name: "电影" }, { id: "剧集", name: "剧集" }];
  }
  // 首页板块：站内 home_template_info_list 真实板块名与内容（最新/热门等）
  var homeSections = sections.map(function (s) {
    return { name: s.name, items: dedupeItems(s.items).slice(0, 30) };
  }).filter(function (s) { return s.items.length; });
  return { categories: categories, items: items, sections: homeSections };
}

function category(catId, page, filters) {
  filters = filters || {};
  var id = String(catId || "");
  if (id.indexOf("f|") === 0) {
    var parts = id.split("|");
    var dims = filtrateConfig();
    var filmType = decodeURIComponent(parts[1] || "");
    var typeType = decodeURIComponent(parts[2] || "") || dimDefault(dims, "movie_types");
    var c = api("POST", "/search/get_search_result_v4", null, {
      search_key: "", page_num: page - 1, page_size: 30,
      movie_types: typeType,
      movie_country: dimTypeByName(dims, "movie_country", filters["地区"]),
      movie_year: dimTypeByName(dims, "movie_year", filters["年份"]),
      movie_sort: dimTypeByName(dims, "movie_sort", filters["排序"]),
      film_television: filmType
    });
    var list = c.data || c.movie_list || c.list || (Array.isArray(c) ? c : []);
    return { items: dedupeItems(list), page: page,
             pageCount: c.next_page ? page + 1 : page, total: c.total || list.length };
  }
  // 旧版 id 兼容：首页板块名直接返回板块内容
  var content = homeContent();
  var sections = sectionsOf(content);
  for (var i = 0; i < sections.length; i++) {
    if (sections[i].name === id) {
      var all = dedupeItems(sections[i].items);
      var start = (page - 1) * 30;
      return { items: all.slice(start, start + 30), page: page,
               pageCount: Math.max(1, Math.ceil(all.length / 30)), total: all.length };
    }
  }
  // 电影/剧集等频道名：按筛选配置同名选项走筛选接口
  var dims2 = filtrateConfig();
  var filmOpts = dims2.film_television || [];
  for (var j = 0; j < filmOpts.length; j++) {
    if (filmOpts[j].name === id || (id === "剧集" && filmOpts[j].name === "电视剧")) {
      return category(catIdOf(filmOpts[j].type, ""), page, filters);
    }
  }
  throw new Error("南瓜电影没有这个分类：" + id);
}

function search(keyword, page) {
  var c = api("POST", "/search/get_search_result_v4", null, {
    search_key: keyword, page_num: page - 1, page_size: 30
  });
  var list = c.data || c.movie_list || c.list || (Array.isArray(c) ? c : []);
  return { items: dedupeItems(list), page: page,
           pageCount: c.next_page ? page + 1 : page, total: c.total || list.length };
}

function detail(vodId) {
  var info = null;
  try {
    var c1 = api("GET", "/movie/info_v3/0/" + encodeURIComponent(vodId));
    info = c1.movie_info || c1;
  } catch (e) { /* 详情信息拿不到时用选集接口兜底 */ }
  var seasonContent = api("GET", "/movie/get_movie_season_list/" + encodeURIComponent(vodId));
  var seasons = seasonContent.movie_season_list || [];
  var lines = seasons.map(function (season) {
    var eps = (season.movie_series_list || []).map(function (ep, idx) {
      return {
        name: ep.movie_name || ep.series_name || ("第" + (idx + 1) + "集"),
        id: String(ep.movie_id != null ? ep.movie_id : vodId)
      };
    });
    if (!eps.length) eps = [{ name: "正片", id: String(season.movie_id || vodId) }];
    return { name: season.movie_name || "南瓜线路", episodes: eps };
  }).filter(function (l) { return l.episodes.length; });
  if (!lines.length) lines = [{ name: "南瓜线路", episodes: [{ name: "正片", id: String(vodId) }] }];
  var item = info && info.movie_id != null ? toItem(info) : null;
  if (!item) {
    item = { id: String(vodId),
             title: (seasons[0] && seasons[0].movie_name) || "南瓜电影",
             poster: seasons[0] ? posterOf(seasons[0]) : "" };
  }
  return {
    item: item,
    director: info ? (info.movie_director || "") : "",
    actors: info ? (info.movie_actor || "") : "",
    intro: info ? (info.movie_desc || info.movie_introduce_str || "") : "",
    lines: lines
  };
}

function play(episodeId) {
  var c;
  try {
    c = api("POST", "/media/get_play_movie_urls_v3", null, {
      movie_id: isNaN(Number(episodeId)) ? episodeId : Number(episodeId),
      user_id: 0, resolution: "SD", subtitle_type: ""
    });
  } catch (e) {
    var msg = String(e && e.message || e);
    if (msg.indexOf("地区") >= 0) throw e;
    throw new Error("该内容需会员或登录后观看（" + msg + "）");
  }
  var list = c.movie_url_list || [];
  var chosen = null;
  list.forEach(function (u) { if (String(u.default_rate) === "1") chosen = u; });
  if (!chosen) chosen = list[list.length - 1];
  var url = chosen && (chosen.media_url || chosen.url || chosen.play_url);
  if (!url) throw new Error("该内容需会员或登录后观看，未获取到播放地址");
  var subtitles = (c.subtitle_url_list || []).map(function (s) {
    return { name: s.subtitle_name || s.name || "字幕", url: s.subtitle_url || s.url || "", lang: s.language || "" };
  }).filter(function (s) { return s.url; });
  return {
    url: url,
    format: url.indexOf(".m3u8") >= 0 ? "hls" : (url.indexOf(".mp4") >= 0 ? "mp4" : ""),
    headers: { "Referer": BASE + "/", "User-Agent": UA },
    subtitles: subtitles
  };
}
