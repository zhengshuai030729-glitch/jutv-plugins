/* @plugin
{
  "id": "top.tvfans.destiny",
  "name": "Destiny TV",
  "version": "1.0.0",
  "apiVersion": 1,
  "type": "js",
  "author": "JuTV",
  "description": "Destiny TV tvfans.top 公开页面插件：一级+子分类二级、类型/年份/排序筛选、首页真实板块（正在热播/最新上架/热度排行/电影/电视剧/综艺/动漫/短剧）、搜索、详情选集，播放接口为 RSA+AES-256-GCM 加密响应，插件内纯 JS 解密取 m3u8 直链（需登录/积分/VIP 的影片如实报错，不绕过）",
  "minAppVersion": "1.2.0",
  "permissions": {
    "domains": [
      "tvfans.top",
      "*.tvfans.top",
      "*.czzyplay.com",
      "*.xiguazypic.com"
    ],
    "cookie": true,
    "storage": false
  },
  "config": [
    {
      "key": "baseUrl",
      "label": "站点地址",
      "type": "text",
      "default": "https://www.tvfans.top"
    }
  ]
}
*/
// Destiny TV（www.tvfans.top）JS 单文件插件，2026-12-27 实测。
// 只用公开页面/接口，不绕登录/付费/验证码；播放 CDN 域名会轮换，白名单含实测域名。
// 实测要点：
// - 分类 /vod/type/{id}?page=&class=&year=&by=；子分类本身也是 type id
//   （电影1>动作片2…、电视剧6>国产剧7…），从各一级分类页真实链接抓取。
// - 搜索 /vod/search?wd=&page=
// - 详情选集 /vod/play/{id}/{sid}/{nid} 链接；播放地址不在页面里，
//   GET /api/vod/{id}/play 返回加密 JSON {k,iv,d,t}：k 为 AES 密钥经 RSA 私钥
//   PKCS#1 v1.5 封装（客户端用 /api/crypto/public-key 公钥做公开指数运算还原），
//   d/t 为 AES-256-GCM 密文/标签。宿主 crypto 无 RSA/GCM，插件内纯 JS 实现
//   Montgomery 大数模幂 + AES-256-CTR（GCM 的加密部分，不验标签，解密后 JSON
//   解析成功即视为有效）。Rhino 无 BigInt，故用 16-bit limb 数组实现。

var BASE = "https://www.tvfans.top";
var UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120 Safari/537.36";
var CATS = [
  { id: "1", name: "电影" }, { id: "6", name: "电视剧" }, { id: "11", name: "综艺" },
  { id: "15", name: "动漫" }, { id: "34", name: "短剧" }
];
function init(cfg) { if (cfg && cfg.baseUrl) BASE = String(cfg.baseUrl).replace(/\/$/, ""); return { name: "Destiny TV" }; }

function get(path, ref) {
  var url = path.indexOf("http") === 0 ? path : BASE + path;
  var r = http.get(url, { headers: { "User-Agent": UA, "Referer": ref || (BASE + "/") } });
  if (r.status === 403) throw new Error("Destiny TV 触发站点安全验证（HTTP 403），请稍后重试或换源");
  if (r.status !== 200) throw new Error("Destiny TV 请求失败 HTTP " + r.status + "，站点可能改版或暂时不可达");
  return r.body;
}
function clean(s) {
  return String(s || "").replace(/<[^>]*>/g, "").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"')
    .replace(/&#x[0-9a-f]+;/gi, "").replace(/\s+/g, " ").trim();
}
function abs(u) {
  if (!u) return "";
  if (u.indexOf("//") === 0) return "https:" + u;
  if (u.indexOf("http") === 0) return u;
  return BASE + (u.charAt(0) === "/" ? "" : "/") + u;
}

function parseItems(body, limit) {
  var items = [], seen = {};
  // 卡片：aria-label="标题，备注" href="/vod/detail/{id}"，海报 img 在其后
  var re = /aria-label="([^"]{1,90})" href="\/vod\/detail\/(\d+)"/g, m;
  limit = limit || 60;
  while ((m = re.exec(body)) !== null) {
    var id = m[2];
    if (seen[id]) continue;
    var label = clean(m[1]);
    var title = label.split(/[，,]/)[0].trim();
    if (!title) continue;
    var seg = body.slice(m.index, m.index + 2600);
    var img = seg.match(/<img[^>]*\ssrc="([^"]+)"/);
    seen[id] = true;
    var remarks = label.length > title.length ? label.slice(title.length + 1).trim() : "";
    items.push({ id: id, title: title, poster: img ? abs(img[1]) : "", remarks: remarks });
    if (items.length >= limit) break;
  }
  // 兜底：无 aria-label 的列表形态（搜索页横卡），取 h3/标题 span，与上面合并去重
  var re2 = /href="\/vod\/detail\/(\d+)"/g;
  while ((m = re2.exec(body)) !== null) {
    if (seen[m[1]]) continue;
    var seg2 = body.slice(m.index, m.index + 4200);
    var h3 = seg2.match(/<h3[^>]*>([^<]{1,80})<\/h3>/) ||
      seg2.match(/class="truncate font-display[^"]*">([\s\S]{1,160}?)<\/span><\/span>/) ||
      seg2.match(/<p class="mt-2 truncate[^"]*">([^<]{1,80})<\/p>/);
    if (!h3) continue;
    seen[m[1]] = true;
    var img2 = seg2.match(/<img[^>]*\ssrc="([^"]+)"/);
    items.push({ id: m[1], title: clean(h3[1].replace(/<[^>]*>/g, "")), poster: img2 ? abs(img2[1]) : "", remarks: "" });
    if (items.length >= limit) break;
  }
  return items.slice(0, limit);
}

var SORT_MAP = { "最新上架": "time_add", "最多播放": "hits", "本周热门": "hits_week", "最高评分": "score" };
function buildTree() {
  var parentIds = {};
  CATS.forEach(function (c) { parentIds[c.id] = c.name; });
  return CATS.map(function (c) {
    var cat = { id: c.id, name: c.name, children: [], filters: {} };
    try {
      var body = get("/vod/type/" + c.id);
      var re = /href="\/vod\/type\/(\d+)(\?[^"]*)?"[^>]*>([^<]{1,16})</g, m, seen = {};
      while ((m = re.exec(body)) !== null) {
        var name = clean(m[3]), q = m[2] || "";
        if (!name || name === "全部" || name === "更多" || (/^\d+$/.test(name) && q.indexOf("?year=") !== 0)) continue;
        if (!q && m[1] !== c.id && !parentIds[m[1]] && !seen[m[1]]) {
          seen[m[1]] = 1;
          cat.children.push({ id: m[1], name: name });
        } else if (m[1] === c.id && q.indexOf("?class=") === 0) {
          if (!cat.filters["类型"]) cat.filters["类型"] = [];
          if (cat.filters["类型"].indexOf(name) < 0) cat.filters["类型"].push(name);
        } else if (m[1] === c.id && q.indexOf("?year=") === 0) {
          if (!cat.filters["年份"]) cat.filters["年份"] = [];
          if (cat.filters["年份"].indexOf(name) < 0) cat.filters["年份"].push(name);
        } else if (m[1] === c.id && SORT_MAP[name]) {
          if (!cat.filters["排序"]) cat.filters["排序"] = [];
          if (cat.filters["排序"].indexOf(name) < 0) cat.filters["排序"].push(name);
        }
      }
    } catch (e) { if (typeof log !== "undefined") log.warn("分类树抓取失败 " + c.name + ": " + e.message); }
    cat.children.forEach(function (ch) { ch.filters = cat.filters; });
    return cat;
  });
}

// 首页板块：站内真实 h2 板块标题（正在热播/最新上架/热度排行/电影/电视剧/综艺/动漫/短剧），
// 按标题切分；专题合集为专题卡非影片，解析为空自动跳过。
function parseSections(body) {
  var heads = [], re = /<h2 class="display-md[^"]*">([^<]{2,16})<\/h2>/g, m;
  while ((m = re.exec(body)) !== null) heads.push({ name: clean(m[1]), start: m.index, end: re.lastIndex });
  var sections = [];
  for (var i = 0; i < heads.length; i++) {
    var seg = body.slice(heads[i].end, i + 1 < heads.length ? heads[i + 1].start : body.length);
    var items = parseItems(seg, 30);
    if (heads[i].name && items.length) sections.push({ name: heads[i].name, items: items });
  }
  return sections;
}

function home() {
  var body = get("/");
  var items = parseItems(body);
  if (!items.length) throw new Error("Destiny TV 首页未解析到影片，站点可能改版或触发验证");
  return { categories: buildTree(), items: items, sections: parseSections(body) };
}

function category(catId, page, filters) {
  filters = filters || {};
  var qs = [];
  if (filters["类型"]) qs.push("class=" + encodeURIComponent(filters["类型"]));
  if (filters["年份"]) qs.push("year=" + encodeURIComponent(filters["年份"]));
  if (filters["排序"] && SORT_MAP[filters["排序"]]) qs.push("by=" + SORT_MAP[filters["排序"]]);
  if (page > 1) qs.push("page=" + page);
  var path = "/vod/type/" + encodeURIComponent(catId) + (qs.length ? "?" + qs.join("&") : "");
  var items = parseItems(get(path));
  return { items: items, page: page, pageCount: items.length ? 0 : page, total: 0 };
}

function search(keyword, page) {
  if (!keyword) return { items: [], page: page, pageCount: 1, total: 0 };
  var path = "/vod/search?wd=" + encodeURIComponent(keyword) + (page > 1 ? "&page=" + page : "");
  var items = parseItems(get(path));
  return { items: items, page: page, pageCount: items.length ? 0 : page, total: 0 };
}

function detail(vodId) {
  var body = get("/vod/detail/" + encodeURIComponent(vodId));
  var ogT = body.match(/property="og:title" content="([^"]+)"/);
  var ogI = body.match(/property="og:image" content="([^"]+)"/);
  var t = body.match(/<title>([^<]+)<\/title>/);
  var title = ogT ? clean(ogT[1]).split(/\s+(?:更新至|共\d+集|已完结)/)[0].trim()
    : (t ? clean(t[1]).split(/\s+-\s+/)[0].trim() : ("影片 " + vodId));
  var lineMap = {}, order = [], re = /href="(\/vod\/play\/\d+\/(\d+)\/\d+)"[^>]*>([^<]*)</g, m;
  while ((m = re.exec(body)) !== null) {
    var href = m[1], sid = m[2], name = clean(m[3]).replace(/\s+/g, "") || "正片";
    if (!lineMap[sid]) { lineMap[sid] = []; order.push(sid); }
    var dup = false;
    for (var i = 0; i < lineMap[sid].length; i++) {
      if (lineMap[sid][i].id === href) {
        dup = true;
        if (lineMap[sid][i].name === "立即播放" && name !== "立即播放") lineMap[sid][i].name = name;
      }
    }
    if (!dup) lineMap[sid].push({ name: name, id: href });
  }
  var lines = order.map(function (sid, i) {
    return { name: "线路" + (i + 1), episodes: lineMap[sid].filter(function (e) { return e.name !== "立即播放"; }) };
  }).filter(function (l) { return l.episodes.length; });
  if (!lines.length) throw new Error("Destiny TV 详情页未解析到选集，可能需登录或站点改版");
  var desc = body.match(/name="description" content="([^"]{10,600})"/);
  return { item: { id: String(vodId), title: title, poster: ogI ? abs(ogI[1]) : "" },
    intro: desc ? clean(desc[1]) : "", lines: lines };
}

/* ---------- RSA 公开指数运算 + AES-256-GCM(CTR) 纯 JS 解密 ---------- */
function b64Bytes(s) {
  var chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  var out = [], acc = 0, bits = 0;
  s = String(s || "").replace(/-/g, "+").replace(/_/g, "/").replace(/=+$/, "");
  for (var i = 0; i < s.length; i++) {
    var v = chars.indexOf(s.charAt(i));
    if (v < 0) continue;
    acc = (acc << 6) | v; bits += 6;
    if (bits >= 8) { bits -= 8; out.push((acc >> bits) & 255); }
  }
  return out;
}
function utf8Decode(bytes) {
  var out = "", i = 0;
  while (i < bytes.length) {
    var b = bytes[i];
    if (b < 128) { out += String.fromCharCode(b); i++; }
    else if (b >= 194 && b < 224 && i + 1 < bytes.length) {
      out += String.fromCharCode(((b & 31) << 6) | (bytes[i + 1] & 63)); i += 2;
    } else if (b >= 224 && b < 240 && i + 2 < bytes.length) {
      out += String.fromCharCode(((b & 15) << 12) | ((bytes[i + 1] & 63) << 6) | (bytes[i + 2] & 63)); i += 3;
    } else if (b >= 240 && i + 3 < bytes.length) {
      var cp = ((b & 7) << 18) | ((bytes[i + 1] & 63) << 12) | ((bytes[i + 2] & 63) << 6) | (bytes[i + 3] & 63);
      cp -= 65536;
      out += String.fromCharCode(55296 + (cp >> 10), 56320 + (cp & 1023)); i += 4;
    } else { i++; }
  }
  return out;
}
// SPKI DER 解析出 RSA n（字节数组）与 e（整数）
function parseRsaPublicKey(pem) {
  var der = b64Bytes(String(pem).replace(/-----[^-]+-----/g, ""));
  var pos = 0;
  function readLen() {
    var len = der[pos++];
    if (len & 128) { var n = len & 127; len = 0; for (var i = 0; i < n; i++) len = len * 256 + der[pos++]; }
    return len;
  }
  function readTlv() { var tag = der[pos++]; var len = readLen(); var start = pos; pos += len; return { tag: tag, start: start, len: len }; }
  var seq = readTlv(); pos = seq.start;
  var alg = readTlv(); pos = alg.start + alg.len;
  var bit = readTlv(); pos = bit.start + 1; // 跳过 unused-bits 字节
  var rsa = readTlv(); pos = rsa.start;
  var nTlv = readTlv();
  var nBytes = der.slice(nTlv.start, nTlv.start + nTlv.len);
  while (nBytes.length > 1 && nBytes[0] === 0) nBytes.shift();
  var eTlv = readTlv();
  var e = 0;
  for (var i = 0; i < eTlv.len; i++) e = e * 256 + der[eTlv.start + i];
  return { n: nBytes, e: e };
}
// Montgomery 模乘（16-bit limb，小端）
function montContext(nBytes) {
  var L = Math.ceil(nBytes.length / 2);
  var n = [];
  for (var i = 0; i < L; i++) {
    var lo = nBytes[nBytes.length - 1 - i * 2] || 0;
    var hi = nBytes[nBytes.length - 2 - i * 2] || 0;
    n.push(lo | (hi << 8));
  }
  var inv = 1;
  for (var k = 0; k < 4; k++) inv = (inv * (2 - n[0] * inv)) & 65535;
  var nprime = (65536 - inv) & 65535;
  function cmp(a, b) {
    for (var i = L - 1; i >= 0; i--) { if (a[i] !== b[i]) return a[i] > b[i] ? 1 : -1; }
    return 0;
  }
  function sub(a, b) {
    var out = [], borrow = 0;
    for (var i = 0; i < L; i++) {
      var v = a[i] - b[i] - borrow;
      if (v < 0) { v += 65536; borrow = 1; } else borrow = 0;
      out.push(v);
    }
    return out;
  }
  function addmod(a, b) {
    var out = [], carry = 0;
    for (var i = 0; i < L; i++) {
      var v = a[i] + b[i] + carry;
      out.push(v & 65535); carry = Math.floor(v / 65536);
    }
    if (carry || cmp(out, n) >= 0) out = sub(out, n);
    return out;
  }
  function mul(a, b) {
    var t = [];
    for (var i = 0; i < L + 2; i++) t.push(0);
    for (var i2 = 0; i2 < L; i2++) {
      var carry = 0, j, sum;
      for (j = 0; j < L; j++) {
        sum = t[j] + a[j] * b[i2] + carry;
        t[j] = sum & 65535; carry = Math.floor(sum / 65536);
      }
      sum = t[L] + carry; t[L] = sum & 65535; t[L + 1] = Math.floor(sum / 65536);
      var m = (t[0] * nprime) & 65535;
      carry = 0;
      for (j = 0; j < L; j++) {
        sum = t[j] + m * n[j] + carry;
        t[j] = sum & 65535; carry = Math.floor(sum / 65536);
      }
      sum = t[L] + carry; t[L] = sum & 65535; t[L + 1] += Math.floor(sum / 65536);
      for (j = 0; j <= L; j++) t[j] = t[j + 1];
      t[L + 1] = 0;
    }
    var out = t.slice(0, L);
    if (t[L] || cmp(out, n) >= 0) out = sub(out, n);
    return out;
  }
  function toMont(a) { // a * R mod n，R=2^(16L)，逐次倍加
    var out = a.slice();
    for (var i = 0; i < 16 * L; i++) out = addmod(out, out);
    return out;
  }
  function bytesToLimbs(bytes) {
    var out = [];
    for (var i = 0; i < L; i++) {
      var lo = bytes[bytes.length - 1 - i * 2] || 0;
      var hi = bytes[bytes.length - 2 - i * 2] || 0;
      out.push(lo | (hi << 8));
    }
    return out;
  }
  function limbsToBytes(limbs, len) {
    var out = [];
    for (var i = 0; i < len; i++) out.push(0);
    for (var pos = 0; pos < len; pos++) {
      var limb = limbs[Math.floor(pos / 2)] || 0;
      out[len - 1 - pos] = pos % 2 === 0 ? limb & 255 : (limb >> 8) & 255;
    }
    return out;
  }
  return { L: L, n: n, mul: mul, toMont: toMont, bytesToLimbs: bytesToLimbs, limbsToBytes: limbsToBytes };
}
function rsaPublicOp(cipherBytes, pub) {
  var ctx = montContext(pub.n);
  var one = []; for (var i = 0; i < ctx.L; i++) one.push(i === 0 ? 1 : 0);
  var result = ctx.toMont(one);
  var base = ctx.toMont(ctx.bytesToLimbs(cipherBytes));
  var e = pub.e;
  while (e > 0) {
    if (e & 1) result = ctx.mul(result, base);
    e = Math.floor(e / 2);
    if (e > 0) base = ctx.mul(base, base);
  }
  var plain = ctx.mul(result, one);
  return ctx.limbsToBytes(plain, pub.n.length);
}
// AES-256 加密单块（GCM CTR 只需加密方向）
var AES_SBOX = null;
function aesSbox() {
  if (AES_SBOX) return AES_SBOX;
  var p = 1, q = 1, sbox = [];
  do {
    p = p ^ ((p << 1) & 255) ^ (p & 128 ? 27 : 0);
    q ^= (q << 1) & 255; q ^= (q << 2) & 255; q ^= (q << 4) & 255;
    q &= 255; if (q & 128) q ^= 9;
    var x = q, s = q;
    for (var i = 0; i < 4; i++) { x = ((x << 1) | (x >> 7)) & 255; s ^= x; }
    sbox[p] = (s ^ 99) & 255;
  } while (p !== 1);
  sbox[0] = 99;
  AES_SBOX = sbox;
  return sbox;
}
function aesEncryptBlock(key, block) {
  var sbox = aesSbox();
  var Nk = key.length / 4, Nr = Nk + 6, w = key.slice();
  var rcon = 1;
  for (var i = Nk; i < 4 * (Nr + 1); i++) {
    var temp = w.slice((i - 1) * 4, i * 4);
    if (i % Nk === 0) {
      temp = [sbox[temp[1]] ^ rcon, sbox[temp[2]], sbox[temp[3]], sbox[temp[0]]];
      rcon = ((rcon << 1) ^ (rcon & 128 ? 27 : 0)) & 255;
    } else if (Nk > 6 && i % Nk === 4) {
      temp = [sbox[temp[0]], sbox[temp[1]], sbox[temp[2]], sbox[temp[3]]];
    }
    for (var j = 0; j < 4; j++) w.push(w[(i - Nk) * 4 + j] ^ temp[j]);
  }
  var s = block.slice();
  function addRound(round) { for (var i = 0; i < 16; i++) s[i] ^= w[round * 16 + i]; }
  function xtime(x) { return ((x << 1) ^ (x & 128 ? 27 : 0)) & 255; }
  addRound(0);
  for (var round = 1; round <= Nr; round++) {
    for (var i2 = 0; i2 < 16; i2++) s[i2] = sbox[s[i2]];
    var t = s.slice();
    for (var r = 0; r < 4; r++)
      for (var c = 0; c < 4; c++) s[c * 4 + r] = t[((c + r) % 4) * 4 + r];
    if (round < Nr) {
      for (var c2 = 0; c2 < 4; c2++) {
        var a0 = s[c2 * 4], a1 = s[c2 * 4 + 1], a2 = s[c2 * 4 + 2], a3 = s[c2 * 4 + 3];
        s[c2 * 4] = xtime(a0) ^ (xtime(a1) ^ a1) ^ a2 ^ a3;
        s[c2 * 4 + 1] = a0 ^ xtime(a1) ^ (xtime(a2) ^ a2) ^ a3;
        s[c2 * 4 + 2] = a0 ^ a1 ^ xtime(a2) ^ (xtime(a3) ^ a3);
        s[c2 * 4 + 3] = (xtime(a0) ^ a0) ^ a1 ^ a2 ^ xtime(a3);
      }
    }
    addRound(round);
  }
  return s;
}
function aesGcmDecrypt(key, iv, cipher) {
  var counter = iv.slice(0, 12).concat([0, 0, 0, 1]);
  var out = [];
  for (var off = 0; off < cipher.length; off += 16) {
    // inc32
    for (var i = 15; i >= 12; i--) { counter[i] = (counter[i] + 1) & 255; if (counter[i]) break; }
    var ks = aesEncryptBlock(key, counter);
    for (var j = 0; j < 16 && off + j < cipher.length; j++) out.push(cipher[off + j] ^ ks[j]);
  }
  return out;
}
function decryptPlayPayload(payload) {
  var pubBody = get("/api/crypto/public-key");
  var pubJson;
  try { pubJson = JSON.parse(pubBody); } catch (e) { throw new Error("Destiny TV 公钥接口返回异常，站点可能改版"); }
  if (!pubJson.publicKey) throw new Error("Destiny TV 公钥接口返回异常，站点可能改版");
  var pub = parseRsaPublicKey(pubJson.publicKey);
  var em = rsaPublicOp(b64Bytes(payload.k), pub);
  if (em[0] !== 0 || (em[1] !== 1 && em[1] !== 2)) throw new Error("Destiny TV 播放地址解密失败，站点可能改版");
  var sep = -1;
  for (var i = 2; i < em.length; i++) if (em[i] === 0) { sep = i; break; }
  if (sep < 10) throw new Error("Destiny TV 播放地址解密失败，站点可能改版");
  var aesKey = em.slice(sep + 1);
  var plain = aesGcmDecrypt(aesKey, b64Bytes(payload.iv), b64Bytes(payload.d));
  try { return JSON.parse(utf8Decode(plain)); }
  catch (e) { throw new Error("Destiny TV 播放地址解密失败，站点可能改版"); }
}

function play(episodeId) {
  var id = String(episodeId);
  if (/^https?:\/\//.test(id) && /\.(m3u8|mp4)/.test(id))
    return { url: id, format: /\.mp4/.test(id) ? "mp4" : "hls", headers: { "Referer": BASE + "/", "User-Agent": UA } };
  var m = id.match(/\/vod\/play\/(\d+)\/(\d+)\/(\d+)/);
  if (!m) throw new Error("Destiny TV 选集标识异常，请重新进入详情页");
  var vodId = m[1], sid = Number(m[2]), nid = Number(m[3]);
  var body = get("/api/vod/" + vodId + "/play", BASE + "/vod/play/" + vodId + "/" + sid + "/" + nid);
  var data;
  try { data = JSON.parse(body); } catch (e) { throw new Error("Destiny TV 播放接口返回异常，站点可能改版"); }
  if (data && data.k && data.d && data.iv) data = decryptPlayPayload(data);
  if (data && data.jumpurl) throw new Error("Destiny TV 该影片需跳转站外观看，插件内无法播放");
  if (data && data.error) throw new Error("Destiny TV " + data.error);
  var playList = (data && data.playList) || [];
  var line = null, ep = null;
  for (var i = 0; i < playList.length; i++) if (playList[i].sid === sid) line = playList[i];
  if (!line) line = playList[0];
  if (line) {
    var eps = line.episodes || [];
    for (var j = 0; j < eps.length; j++) if (eps[j].nid === nid) ep = eps[j];
    if (!ep) ep = eps[0];
  }
  if (!ep || !ep.url) throw new Error("Destiny TV 未取到播放地址，可能需登录/积分/VIP，请换集或换源");
  return { url: ep.url, format: /\.mp4/.test(ep.url) ? "mp4" : "hls",
    headers: { "Referer": BASE + "/", "User-Agent": UA } };
}
