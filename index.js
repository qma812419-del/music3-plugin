// 显示名：网易云 + QQ音乐（wy-qq）
// 双源合一：网易云走公开接口，QQ 音乐用公开搜索找 mid、再用官方 vkey 接口取直链。
// 不登录、不填 Cookie；会员/独家曲目拿不到完整音频，返回 unavailable 交给播放器换源。
// 汽水音乐未包含：接口带 App 级签名且音频加密，纯插件环境拿不到可播直链。

const BASE = "https://music.163.com";
const QQ_VKEY = "https://u.y.qq.com/cgi-bin/musicu.fcg";
const QQ_LYRIC = "https://c.y.qq.com/lyric/fcgi-bin/fcg_query_lyric_new.fcg";
const QQ_SEARCH = "https://api.vkeys.cn/v2/music/tencent";
const KUGOU_SEARCH = "https://songsearch.kugou.com/song_search_v2";
const KUGOU_TRACKER = "https://trackercdnbj.kugou.com/i/v2/";
const KUGOU_KRC = "https://krcs.kugou.com/search";
const KUGOU_LYRIC = "https://lyrics.kugou.com/download";
const UA =
  "Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36";
const PAGE_SIZE = 30;
const QQ_PAGE = 20;
const CACHE_TTL = 3 * 60 * 1000;

const t = (text) => host.t(text);

function fail(code, message) {
  const error = new Error(message || code);
  error.code = code;
  return error;
}

function stored(key, fallback) {
  const value = host.storage.get(key);
  return value === undefined || value === null ? fallback : value;
}

function keep(key, value) {
  host.storage.set(key, value);
}

const cache = new Map();

async function readJson(url, options, attempt) {
  const tries = attempt || 0;
  const key = url + "|" + (options && options.method ? options.method : "GET");
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < CACHE_TTL) return hit.data;

  let response;
  try {
    response = await fetch(url, options || {});
  } catch (error) {
    if (tries < 2) {
      await new Promise((resolve) => setTimeout(resolve, 500));
      return readJson(url, options, tries + 1);
    }
    throw fail("unavailable", "连不上音乐服务：" + (error && error.message ? error.message : "网络错误"));
  }
  if (!response.ok) {
    if (tries < 2) {
      await new Promise((resolve) => setTimeout(resolve, 500));
      return readJson(url, options, tries + 1);
    }
    throw fail("unavailable", "音乐服务返回了 " + response.status);
  }
  const text = await response.text();
  let data = null;
  try {
    data = JSON.parse(text);
  } catch (error) {
    if (tries < 2) {
      await new Promise((resolve) => setTimeout(resolve, 500));
      return readJson(url, options, tries + 1);
    }
    throw fail("unavailable", "音乐服务返回了无法解析的内容");
  }
  cache.set(key, { data, at: Date.now() });
  if (cache.size > 80) {
    const sorted = [...cache.entries()].sort((a, b) => a[1].at - b[1].at);
    if (sorted[0]) cache.delete(sorted[0][0]);
  }
  return data;
}

function wyJson(url) {
  return readJson(url, { headers: { "user-agent": UA, referer: BASE + "/", accept: "application/json, text/plain, */*" } });
}

function pic(url) {
  if (!url) return "";
  let out = String(url).trim();
  if (out.startsWith("//")) out = "https:" + out;
  out = out.replace(/^http:\/\//i, "https://");
  if (out.indexOf("?") >= 0) return out + "&param=500y500";
  return out + "?param=500y500";
}

function withSource(source, id) {
  return source + ":" + id;
}

function splitId(id) {
  const raw = String(id || "");
  const index = raw.indexOf(":");
  if (index < 0) return { source: "wy", id: raw };
  return { source: raw.slice(0, index), id: raw.slice(index + 1) };
}

function artistsOf(list) {
  return (list || [])
    .map((item) => ({
      id: item && item.id !== undefined && item.id !== null ? String(item.id) : "",
      name: String((item && item.name) || "").trim(),
    }))
    .filter((item) => item.name);
}

function wyTrack(song) {
  const album = song.album || song.al || {};
  let names = song.artists || song.ar;
  if (!names && song.artist) names = [{ id: song.artistId, name: song.artist }];
  return {
    id: withSource("wy", String(song.id)),
    name: String(song.name || "").trim(),
    artists: artistsOf(names),
    album: {
      id: album && album.id !== undefined ? String(album.id) : "",
      name: String((album && (album.name || album.sname)) || ""),
      imageUrl: pic(album && (album.picUrl || album.picUrlStr || album.pic)),
    },
    duration: Number(song.duration || song.dt || 0),
    url: "",
  };
}

function qqDuration(interval, secondsRaw) {
  const text = String(interval || "").trim();
  let m = text.match(/^(\d+):(\d+)$/);
  if (m) return (Number(m[1]) * 60 + Number(m[2])) * 1000;
  m = text.match(/(\d+)\s*分\s*(\d+)\s*秒/);
  if (m) return (Number(m[1]) * 60 + Number(m[2])) * 1000;
  m = text.match(/^(\d+)\s*秒$/);
  if (m) return Number(m[1]) * 1000;
  if (secondsRaw) return Number(secondsRaw) * 1000;
  return 0;
}

function plainImage(url) {
  if (!url) return "";
  let out = String(url).trim();
  if (out.startsWith("//")) out = "https:" + out;
  return out.replace(/^http:\/\//i, "https://");
}

function qqTrack(item) {
  const albumName = typeof item.album === "string" ? item.album : (item.album && item.album.name) || "";
  const singer = String(item.singer || "").trim();
  return {
    id: withSource("qq", String(item.mid || item.id || "")),
    name: String(item.song || "").trim(),
    artists: singer ? [{ id: "", name: singer }] : [],
    album: { id: "", name: String(albumName || ""), imageUrl: plainImage(item.cover) },
    duration: qqDuration(item.interval, item.duration || item.time),
    url: "",
  };
}

const knownTracks = new Map();

function rememberTracks(tracks) {
  const index = stored("trackIndex", {});
  let changed = false;
  for (const track of tracks || []) {
    if (!track || !track.id) continue;
    knownTracks.set(track.id, track);
    index[track.id] = {
      id: track.id,
      name: track.name,
      artists: track.artists,
      album: track.album,
      duration: track.duration,
    };
    changed = true;
  }
  if (changed) {
    // 只保留最近 400 条，避免无限膨胀
    const keys = Object.keys(index);
    if (keys.length > 400) for (const key of keys.slice(0, keys.length - 400)) delete index[key];
    keep("trackIndex", index);
  }
}

function trackBy(id) {
  if (knownTracks.has(id)) return knownTracks.get(id);
  const liked = stored("likedTracks", {});
  if (liked && liked[id]) return liked[id];
  const history = stored("historyTracks", {});
  if (history && history[id]) return history[id];
  const index = stored("trackIndex", {});
  return (index && index[id]) || null;
}


/* ---------------- 酷狗：md5 签名 + tracker 取流 ---------------- */

function utf8Bytes(str) {
  const out = [];
  const text = String(str);
  for (let i = 0; i < text.length; i++) {
    let c = text.charCodeAt(i);
    if (c < 128) {
      out.push(c);
    } else if (c < 2048) {
      out.push((c >> 6) | 192, (c & 63) | 128);
    } else if (c < 55296 || c >= 57344) {
      out.push((c >> 12) | 224, ((c >> 6) & 63) | 128, (c & 63) | 128);
    } else {
      i += 1;
      c = 65536 + (((c & 1023) << 10) | (text.charCodeAt(i) & 1023));
      out.push((c >> 18) | 240, ((c >> 12) & 63) | 128, ((c >> 6) & 63) | 128, (c & 63) | 128);
    }
  }
  return out;
}

function md5(input) {
  const bytes = utf8Bytes(input);
  const len = bytes.length;
  const words = [];
  for (let i = 0; i < len; i++) words[i >> 2] = (words[i >> 2] || 0) | (bytes[i] << ((i % 4) * 8));
  words[len >> 2] = (words[len >> 2] || 0) | (0x80 << ((len % 4) * 8));
  const bitLen = len * 8;
  const total = (((len + 8) >> 6) + 1) << 4;
  for (let i = 0; i < total; i++) if (words[i] === undefined) words[i] = 0;
  words[total - 2] = bitLen & 0xffffffff;
  words[total - 1] = Math.floor(bitLen / 4294967296);

  const S = [7, 12, 17, 22, 5, 9, 14, 20, 4, 11, 16, 23, 6, 10, 15, 21];
  const K = [];
  for (let i = 0; i < 64; i++) K[i] = Math.floor(Math.abs(Math.sin(i + 1)) * 4294967296);

  let a0 = 1732584193;
  let b0 = -271733879;
  let c0 = -1732584194;
  let d0 = 271733878;

  const rotl = (x, c) => (x << c) | (x >>> (32 - c));

  for (let i = 0; i < words.length; i += 16) {
    let A = a0;
    let B = b0;
    let C = c0;
    let D = d0;
    for (let j = 0; j < 64; j++) {
      let F;
      let g;
      if (j < 16) {
        F = (B & C) | (~B & D);
        g = j;
      } else if (j < 32) {
        F = (D & B) | (~D & C);
        g = (5 * j + 1) % 16;
      } else if (j < 48) {
        F = B ^ C ^ D;
        g = (3 * j + 5) % 16;
      } else {
        F = C ^ (B | ~D);
        g = (7 * j) % 16;
      }
      const tmp = D;
      D = C;
      C = B;
      const sum = (A + F + K[j] + (words[i + g] | 0)) | 0;
      B = (B + rotl(sum, S[(j >> 4) * 4 + (j % 4)])) | 0;
      A = tmp;
    }
    a0 = (a0 + A) | 0;
    b0 = (b0 + B) | 0;
    c0 = (c0 + C) | 0;
    d0 = (d0 + D) | 0;
  }

  const toHex = (n) => {
    let out = "";
    for (let i = 0; i < 4; i++) {
      const byte = (n >>> (i * 8)) & 255;
      out += (byte < 16 ? "0" : "") + byte.toString(16);
    }
    return out;
  };
  return toHex(a0) + toHex(b0) + toHex(c0) + toHex(d0);
}

function b64decode(text) {
  const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  const clean = String(text).replace(/[^A-Za-z0-9+/]/g, "");
  const bytes = [];
  for (let i = 0; i < clean.length; i += 4) {
    const c0 = chars.indexOf(clean[i]);
    const c1 = chars.indexOf(clean[i + 1]);
    const c2 = chars.indexOf(clean[i + 2]);
    const c3 = chars.indexOf(clean[i + 3]);
    const n = (c0 << 18) | (c1 << 12) | ((c2 < 0 ? 0 : c2) << 6) | (c3 < 0 ? 0 : c3);
    bytes.push((n >> 16) & 255);
    if (c2 >= 0) bytes.push((n >> 8) & 255);
    if (c3 >= 0) bytes.push(n & 255);
  }
  let out = "";
  let i = 0;
  while (i < bytes.length) {
    const b = bytes[i];
    if (b < 128) {
      out += String.fromCharCode(b);
      i += 1;
    } else if (b >= 192 && b < 224 && i + 1 < bytes.length) {
      out += String.fromCharCode(((b & 31) << 6) | (bytes[i + 1] & 63));
      i += 2;
    } else if (b >= 224 && i + 2 < bytes.length) {
      out += String.fromCharCode(((b & 15) << 12) | ((bytes[i + 1] & 63) << 6) | (bytes[i + 2] & 63));
      i += 3;
    } else {
      out += String.fromCharCode(b);
      i += 1;
    }
  }
  return out;
}

function kgTrack(item) {
  const hash = String(item.FileHash || item.Hash || "").trim();
  const name = String(item.SongName || "").trim();
  const singer = String(item.SingerName || "").trim();
  const seconds = Number(item.Duration || 0);
  let cover = String(item.Image || "").trim();
  if (cover.indexOf("{size}") >= 0) cover = cover.replace(/\{size\}/g, "400");
  return {
    id: withSource("kg", hash),
    name,
    artists: singer ? [{ id: "", name: singer }] : [],
    album: { id: "", name: String(item.AlbumName || "").trim(), imageUrl: cover ? pic(cover) : "" },
    duration: seconds > 0 ? seconds * 1000 : 0,
    url: "",
  };
}

async function kgSearch(term, offset) {
  const page = Math.floor(Number(offset || 0) / PAGE_SIZE) + 1;
  const url =
    KUGOU_SEARCH +
    "?format=json&keyword=" +
    encodeURIComponent(term) +
    "&platform=WebFilter&page=" +
    page +
    "&pagesize=" +
    PAGE_SIZE;
  const data = await readJson(url, { headers: { "user-agent": UA, accept: "application/json" } });
  const lists = (data && data.data && data.data.lists) || [];
  return lists.map(kgTrack).filter((track) => track.name && track.id !== "kg:");
}

async function kgStream(hash) {
  const key = md5(hash + "kgcloudv2");
  const url =
    KUGOU_TRACKER +
    "?cmd=23&pid=1&behavior=play&hash=" +
    encodeURIComponent(hash) +
    "&key=" +
    key;
  const data = await readJson(url, { headers: { "user-agent": UA, referer: "https://www.kugou.com/" } });
  const playUrl = data && (data.url || data.backup_url || data.backupUrl || (Array.isArray(data.url) && data.url[0]));
  if (!playUrl) throw fail("unavailable", "酷狗这首歌要付费，换个音源试试");
  let type = "mp3";
  const ext = String((data && data.extName) || "").toLowerCase();
  if (ext === "flac") type = "flac";
  else if (ext === "m4a") type = "m4a";
  const size = Number((data && data.fileSize) || 0);
  return {
    url: String(playUrl),
    type,
    headers: { referer: "https://www.kugou.com/" },
    size: size > 0 ? size : undefined,
  };
}

async function kgLyric(hash) {
  const search = await readJson(
    KUGOU_KRC + "?ver=1&man=yes&client=mobi&hash=" + encodeURIComponent(hash),
    { headers: { "user-agent": UA } },
  );
  const cand = search && search.candidates && search.candidates[0];
  if (!cand || !cand.id) return "";
  const data = await readJson(
    KUGOU_LYRIC +
      "?ver=1&client=pc&id=" +
      encodeURIComponent(cand.id) +
      "&accesskey=" +
      encodeURIComponent(cand.accesskey) +
      "&fmt=lrc&charset=utf8",
    { headers: { "user-agent": UA } },
  );
  const content = String((data && data.content) || "").trim();
  if (!content) return "";
  const text = b64decode(content);
  return text.indexOf("[") >= 0 ? text.trim() : "";
}

const CHARTS = [
  { id: "3778678", title: "热歌榜" },
  { id: "19723756", title: "飙升榜" },
  { id: "3779629", title: "新歌榜" },
  { id: "2884035", title: "原创榜" },
  { id: "3778425", title: "华语榜" },
];

function chartOf(id) {
  const found = CHARTS.find((item) => item.id === id);
  if (!found) throw fail("unavailable", "没有这个榜单");
  return found;
}

async function chartTracks(chartId) {
  const data = await wyJson(BASE + "/api/playlist/detail?id=" + encodeURIComponent(chartId));
  const result = (data && data.result) || {};
  const cover = pic(result.coverImgUrl);
  const tracks = (result.tracks || [])
    .filter((song) => song && song.id)
    .map((song) => {
      const track = wyTrack(song);
      if (!track.album.imageUrl) track.album.imageUrl = cover;
      return track;
    })
    .filter((track) => track.name);
  rememberTracks(tracks);
  return {
    record: {
      id: "chart:" + chartId,
      name: String(result.name || ""),
      imageUrl: cover,
      description: String(result.description || "").replace(/\s+/g, " ").trim(),
      trackCount: tracks.length,
    },
    tracks,
  };
}

async function wySearch(term, offset, light) {
  const enc = encodeURIComponent(term);
  const start = Number(offset || 0);
  const cacheKey = "wySearch:" + enc + ":" + start;
  const cached = stored(cacheKey, null);
  if (cached && Date.now() - cached.at < 2 * 60 * 1000) return cached.tracks;

  // 网易云对高频请求会返回 405「操作频繁」，三个入口轮流兜底
  const endpoints = [
    BASE + "/api/search/get/web?s=" + enc + "&type=1&offset=" + start + "&limit=" + PAGE_SIZE,
    BASE + "/api/search/get?s=" + enc + "&type=1&offset=" + start + "&limit=" + PAGE_SIZE,
    BASE + "/api/cloudsearch/pc?s=" + enc + "&type=1&offset=" + start + "&limit=" + PAGE_SIZE,
  ];
  let songs = [];
  let lastError = null;
  for (const url of endpoints) {
    try {
      const data = await wyJson(url);
      songs = (data && data.result && data.result.songs) || [];
      if (songs.length) break;
    } catch (error) {
      lastError = error;
    }
  }
  if (!songs.length && lastError) throw lastError;
  const tracks = songs.map(wyTrack).filter((track) => track.name);
  if (tracks.length && !light) {
    // 搜索接口不带封面，按 id 批量查一次详情补上
    try {
      const ids = songs
        .filter((song) => song && song.id)
        .map((song) => song.id)
        .join(",");
      const detail = await wyJson(BASE + "/api/song/detail?ids=%5B" + ids + "%5D");
      const byId = {};
      for (const item of (detail && detail.songs) || []) byId[String(item.id)] = item;
      for (const track of tracks) {
        const item = byId[String(track.id).slice(3)];
        if (item && item.album && item.album.picUrl) {
          track.album.imageUrl = pic(item.album.picUrl);
          if (item.album.name) track.album.name = item.album.name;
        }
      }
    } catch (error) {
      // 补封面失败不影响搜索
    }
  }
  if (tracks.length) keep(cacheKey, { tracks, at: Date.now() });
  return tracks;
}

async function qqSearch(term, offset) {
  const page = Math.floor(Number(offset || 0) / QQ_PAGE) + 1;
  const url =
    QQ_SEARCH +
    "?word=" +
    encodeURIComponent(term) +
    "&page=" +
    page +
    "&num=" +
    QQ_PAGE;
  const data = await readJson(url, { headers: { "user-agent": UA, accept: "application/json" } });
  const items = (data && data.data) || [];
  return items.map(qqTrack).filter((track) => track.name && track.id !== "qq:");
}

function signature(track) {
  const artist = track.artists.map((item) => item.name).join("/");
  return (track.name + "|" + artist).toLowerCase();
}

export async function home() {
  const sections = [];
  for (const chart of CHARTS.slice(0, 3)) {
    try {
      const data = await chartTracks(chart.id);
      if (data.tracks.length) {
        sections.push({
          title: chart.title,
          subtitle: "网易云音乐",
          tracks: data.tracks.slice(0, 12),
          morePage: "chart:" + chart.id,
          pageTitle: chart.title,
        });
      }
    } catch (error) {
      // 单个榜单挂了不影响首页
    }
  }
  sections.push({
    title: t("Charts"),
    links: CHARTS.map((chart) => ({ title: chart.title, page: "chart:" + chart.id })),
  });
  return { title: "网易云 + QQ + 酷狗", subtitle: "三个音源合并搜索 · 免费曲目直连", sections };
}

export async function browse({ page }) {
  const match = String(page || "").match(/^chart:(\d+)$/);
  if (match) {
    const chart = chartOf(match[1]);
    const data = await chartTracks(chart.id);
    return {
      title: chart.title,
      subtitle: data.tracks.length + " 首",
      sections: [{ title: chart.title, tracks: data.tracks }],
    };
  }
  if (page === "charts") {
    const sections = [];
    for (const chart of CHARTS) {
      try {
        const data = await chartTracks(chart.id);
        if (data.tracks.length) {
          sections.push({ title: chart.title, tracks: data.tracks.slice(0, 10), morePage: "chart:" + chart.id });
        }
      } catch (error) {
        // 跳过
      }
    }
    sections.push({
      title: "全部榜单",
      links: CHARTS.map((chart) => ({ title: chart.title, page: "chart:" + chart.id })),
    });
    return { title: t("Charts"), subtitle: "网易云热歌、飙升、新歌与原创榜", sections: sections };
  }
  throw fail("unavailable", "没有这个页面");
}

export async function search({ query, kind, offset }) {
  if ((kind || "tracks") !== "tracks") return { tracks: [], more: false };
  const term = String(query || "").trim();
  if (!term) return { tracks: [], more: false };

  let wy = [];
  let qq = [];
  let kg = [];
  try {
    wy = await wySearch(term, offset);
  } catch (error) {
    // 网易云失败还有别的源
  }
  try {
    qq = await qqSearch(term, offset);
  } catch (error) {
    // QQ 失败还有别的源
  }
  try {
    kg = await kgSearch(term, offset);
  } catch (error) {
    // 酷狗失败还有别的源
  }
  if (!wy.length && !qq.length && !kg.length) {
    throw fail("unavailable", "三个音源都没搜到，检查一下网络");
  }

  const seen = new Set();
  const tracks = [];
  for (const track of wy) {
    const key = signature(track);
    if (seen.has(key)) continue;
    seen.add(key);
    tracks.push(track);
  }
  let extra = 0;
  for (const track of qq) {
    const key = signature(track);
    if (seen.has(key)) continue;
    seen.add(key);
    tracks.push(track);
    extra += 1;
  }
  for (const track of kg) {
    const key = signature(track);
    if (seen.has(key)) continue;
    seen.add(key);
    tracks.push(track);
    extra += 1;
  }
  rememberTracks(tracks);
  return { tracks, more: wy.length >= PAGE_SIZE || qq.length >= QQ_PAGE || kg.length >= PAGE_SIZE };
}

export async function suggest({ query }) {
  const term = String(query || "").trim();
  if (!term) return [];
  try {
    const data = await wyJson(BASE + "/api/search/get/web?s=" + encodeURIComponent(term) + "&type=1&offset=0&limit=8");
    const songs = (data && data.result && data.result.songs) || [];
    return songs
      .map((song) => {
        const track = wyTrack(song);
        const artist = track.artists.map((item) => item.name).join("/");
        return artist ? artist + " - " + track.name : track.name;
      })
      .filter(Boolean)
      .slice(0, 10);
  } catch (error) {
    return [];
  }
}

export async function playlist({ id }) {
  const raw = String(id || "");
  const chartId = raw.indexOf("chart:") === 0 ? raw.slice(6) : raw;
  const chart = chartOf(chartId);
  const data = await chartTracks(chart.id);
  return {
    id,
    name: data.record.name || chart.title,
    imageUrl: data.record.imageUrl,
    description: data.record.description,
    trackCount: data.tracks.length,
    tracks: data.tracks,
  };
}

async function wyLyric(songId) {
  const data = await wyJson(BASE + "/api/song/lyric?id=" + encodeURIComponent(songId) + "&lv=-1&kv=-1&tv=-1");
  const lrc = String((data && data.lrc && data.lrc.lyric) || "").trim();
  const translation = String((data && data.tlyric && data.tlyric.lyric) || "").trim();
  return { lrc, translation };
}

async function qqLyric(mid) {
  const url =
    QQ_LYRIC +
    "?songmid=" +
    encodeURIComponent(mid) +
    "&format=json&nobase64=1&g_tk=5381";
  const data = await readJson(url, { headers: { "user-agent": UA, referer: "https://y.qq.com/" } });
  const lyric = String((data && data.lyric) || "").trim();
  return lyric;
}

export async function lyrics({ id }) {
  const parsed = splitId(id);
  try {
    if (parsed.source === "qq") {
      const lrc = await qqLyric(parsed.id);
      return lrc ? { lrc } : {};
    }
    if (parsed.source === "kg") {
      const lrc = await kgLyric(parsed.id);
      return lrc ? { lrc } : {};
    }
    const wy = await wyLyric(parsed.id);
    if (!wy.lrc) return wy.translation ? { lrc: "", translation: wy.translation } : {};
    return wy.translation ? { lrc: wy.lrc, translation: wy.translation } : { lrc: wy.lrc };
  } catch (error) {
    return {};
  }
}

async function wyStream(songId, quality) {
  const rates = quality === "low" || quality === "128" ? [128000] : [320000, 128000];
  for (const br of rates) {
    try {
      const data = await wyJson(
        BASE + "/api/song/enhance/player/url?ids=%5B" + encodeURIComponent(songId) + "%5D&br=" + br,
      );
      const first = data && data.data && data.data[0];
      const url = first && first.url ? String(first.url) : "";
      if (url) {
        // 会员曲目只下发 30 秒试听，freeTrialInfo 非空就是这个情况，交给上层换源
        if (first.freeTrialInfo) throw fail("unavailable", "网易云只提供试听片段");
        return {
          url: url.replace(/^http:\/\//i, "https://"),
          type: "mp3",
          headers: { referer: BASE + "/" },
          size: Number(first.size || 0) || undefined,
          quality: br >= 320000 ? "320k" : "128k",
        };
      }
    } catch (error) {
      // 换码率再试
    }
  }
  throw fail("unavailable", "网易云这首歌没有可播地址");
}

async function qqStream(mid, fast) {
  const body = {
    req_0: {
      module: "vkey.GetVkeyServer",
      method: "CgiGetVkey",
      param: {
        guid: "10000",
        songmid: [mid],
        songtype: [0],
        uin: "0",
        loginflag: 1,
        platform: "20",
      },
    },
    comm: { uin: 0, format: "json", ct: 24, cv: 0 },
  };
  const data = await readJson(QQ_VKEY, {
    method: "POST",
    headers: {
      "user-agent": UA,
      "content-type": "application/json",
      referer: "https://y.qq.com/",
    },
    body: JSON.stringify(body),
  });
  const info = data && data.req_0 && data.req_0.data;
  const first = info && info.midurlinfo && info.midurlinfo[0];
  const purl = first && first.purl ? String(first.purl) : "";
  if (!purl) throw fail("unavailable", "QQ 音乐这首歌要会员，换个音源试试");
  const host = (info && info.sip && info.sip[0]) || "https://dl.stream.qqmusic.qq.com/";
  const base = host.indexOf("http") === 0 ? host : "https://" + host.replace(/^\/\//, "");
  const url = base.replace(/\/?$/, "/") + purl.replace(/^\//, "");
  let type = "m4a";
  if (/\.mp3(\?|$)/i.test(purl)) type = "mp3";
  else if (/\.flac(\?|$)/i.test(purl)) type = "flac";
  let size;
  if (!fast) {
    try {
      const probe = await fetch(url, { headers: { "user-agent": UA, referer: "https://y.qq.com/", range: "bytes=0-0" } });
      const range = probe.headers.get("content-range") || "";
      const total = range.split("/")[1];
      if (total && !isNaN(Number(total))) size = Number(total);
    } catch (error) {
      // 拿不到大小也不影响播放
    }
  }
  return { url, type, headers: { referer: "https://y.qq.com/" }, size };
}

async function streamFrom(source, id, quality, fast) {
  if (source === "qq") return qqStream(id, fast);
  if (source === "kg") return kgStream(id);
  return wyStream(id, quality);
}

function normalizeName(name) {
  return String(name || "")
    .toLowerCase()
    .replace(/[（(].*?[）)]/g, "")
    .replace(/[\s·\-—_/]/g, "")
    .trim();
}

const BAD_VARIANT = /(伴奏|铃声|片段|dj|remix|慢摇|喊麦)/i;
const LIVE_VARIANT = /(live|现场|演唱会|unplugged)/i;

function rankMatches(list, track, excludeId) {
  if (!list || !list.length) return [];
  const name = normalizeName(track.name);
  const targetArtists = track.artists.map((item) => normalizeName(item.name)).filter(Boolean);
  const scored = [];
  for (const item of list) {
    if (excludeId && item.id === excludeId) continue;
    const itemName = normalizeName(item.name);
    if (!itemName || !name) continue;

    // 歌名：完全一致 40 分，前后缀一致 25 分
    let score;
    if (itemName === name) score = 40;
    else if (itemName.startsWith(name) || name.startsWith(itemName) || itemName.includes(name)) score = 25;
    else continue;

    // 同一歌手 +25（不同歌手的翻唱只在时长很接近时才可能过线）
    const itemArtists = item.artists.map((a) => normalizeName(a.name)).join("");
    const sameArtist =
      !!itemArtists && targetArtists.some((a) => a && (itemArtists.includes(a) || a.includes(itemArtists)));
    if (sameArtist) score += 25;

    const label = String(item.name || "");
    if (BAD_VARIANT.test(label)) score -= 35;
    else if (LIVE_VARIANT.test(label)) score -= 8; // Live 可以接受，排在录音室版后面

    if (track.duration > 60000 && item.duration > 0) {
      const diff = Math.abs(track.duration - item.duration) / 1000;
      if (diff <= 15) score += 10;
      else if (diff <= 45) score += 4;
      else if (diff > 90) score -= 25;
    }

    if (score >= 45) scored.push({ item, score });
  }
  scored.sort((a, b) => b.score - a.score);
  return scored.map((entry) => entry.item);
}

async function searchBySource(source, term) {
  if (source === "qq") return qqSearch(term, 0);
  if (source === "kg") return kgSearch(term, 0);
  return wySearch(term, 0);
}

async function streamElsewhere(except, track, quality) {
  if (!track) return null;
  const term = (track.name + " " + track.artists.map((item) => item.name).join(" ")).trim();
  if (!term) return null;
  const sources = ["qq", "kg", "wy"];
  const failedId = track.id;
  const found = await Promise.all(
    sources.map(async (source) => {
      try {
        const list = source === "wy" ? await wySearch(term, 0, true) : await searchBySource(source, term);
        return rankMatches(list, track, failedId).slice(0, 3).map((hit) => ({ source, hit }));
      } catch (error) {
        return [];
      }
    }),
  );
  const candidates = found.flat();
  if (!candidates.length) return null;
  // 所有候选并行试流（最多 6 个），谁先成功用谁
  const attempts = candidates.slice(0, 6).map((entry) =>
    streamFrom(entry.source, String(entry.hit.id).slice(entry.source.length + 1), quality, true).catch(() => null),
  );
  const results = await Promise.all(attempts);
  for (const result of results) if (result && result.url) return result;
  return null;
}

const streamCache = new Map();
const STREAM_TTL = 8 * 60 * 1000;

export async function stream({ id, quality }) {
  const parsed = splitId(id);
  if (!parsed.id) throw fail("unavailable", "这首歌没有可用的播放地址");
  const cached = streamCache.get(id);
  if (cached && Date.now() - cached.at < STREAM_TTL) return cached.value;
  try {
    const value = await streamFrom(parsed.source, parsed.id, quality);
    streamCache.set(id, { value, at: Date.now() });
    return value;
  } catch (error) {
    if (error && error.code && error.code !== "unavailable") throw error;
    const fallback = await streamElsewhere(parsed.source, trackBy(id) || knownTracks.get(id), quality);
    if (fallback) {
      streamCache.set(id, { value: fallback, at: Date.now() });
      return fallback;
    }
    throw fail("unavailable", "这首歌只有会员或试听版本，点列表里其他版本（翻唱 / Live）试试");
  }
}

export function like({ id, on }) {
  const ids = new Set(stored("liked", []));
  const kept = stored("likedTracks", {});
  if (on) {
    ids.add(id);
    const track = trackBy(id);
    if (track) {
      kept[id] = track;
      keep("likedTracks", kept);
    }
  } else {
    ids.delete(id);
  }
  keep("liked", [...ids]);
}

export function isLiked({ ids }) {
  const liked = new Set(stored("liked", []));
  const out = {};
  for (const id of ids || []) out[id] = liked.has(id);
  return out;
}

export function liked({ offset }) {
  const start = Number(offset || 0);
  const ids = stored("liked", []).slice().reverse();
  const data = stored("likedTracks", {});
  const tracks = ids
    .map((id) => data[id] || knownTracks.get(id))
    .filter(Boolean)
    .slice(start, start + 60);
  return { tracks, more: ids.length > start + 60 };
}

export function played({ id }) {
  const history = stored("history", []).filter((entry) => entry !== id);
  history.push(id);
  keep("history", history.slice(-40));
  const track = knownTracks.get(id);
  if (track) {
    const data = stored("historyTracks", {});
    data[id] = track;
    const ids = new Set(history.slice(-40));
    for (const key of Object.keys(data)) if (!ids.has(key)) delete data[key];
    keep("historyTracks", data);
  }
}

export function recent() {
  const ids = stored("history", []).slice().reverse();
  const data = stored("historyTracks", {});
  return ids
    .map((id) => data[id] || knownTracks.get(id))
    .filter(Boolean)
    .slice(0, 20);
}
