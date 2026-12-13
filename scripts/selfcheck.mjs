// 三源体检：真实搜索 + 真实取流，任何一源整体失效就退出码 1
globalThis.host = {
  t: (s) => s,
  storage: { m: new Map(), get(k) { return this.m.get(k); }, set(k, v) { this.m.set(k, v); } },
  setting: { get: () => undefined },
};

const mod = await import("../index.js");
const QUERIES = ["理想三旬", "夜空中最亮的星", "晴天"];
const SOURCES = ["wy", "qq", "kg"];
const results = { wy: { ok: 0, fail: 0 }, qq: { ok: 0, fail: 0 }, kg: { ok: 0, fail: 0 } };

for (const query of QUERIES) {
  let tracks = [];
  try {
    tracks = (await mod.search({ query, offset: 0 })).tracks || [];
  } catch (e) {
    console.log(`search "${query}" failed: ${e.message}`);
    continue;
  }
  for (const source of SOURCES) {
    const list = tracks.filter((t) => t.id.startsWith(source + ":")).slice(0, 2);
    for (const track of list) {
      try {
        const s = await mod.stream({ id: track.id, quality: "high" });
        const resp = await fetch(s.url, { headers: s.headers || {}, signal: AbortSignal.timeout(20000) });
        const buf = await resp.arrayBuffer();
        if (resp.ok && buf.byteLength > 200 * 1024) {
          results[source].ok++;
          console.log(`OK   ${source} ${track.name.slice(0, 16)} ${buf.byteLength}B`);
        } else {
          results[source].fail++;
          console.log(`BAD  ${source} ${track.name.slice(0, 16)} ${resp.status} ${buf.byteLength}B`);
        }
      } catch (e) {
        results[source].fail++;
        console.log(`FAIL ${source} ${track.name.slice(0, 16)} ${String(e.message).slice(0, 40)}`);
      }
    }
  }
}

let broken = [];
for (const source of SOURCES) {
  const r = results[source];
  console.log(`${source}: ok=${r.ok} fail=${r.fail}`);
  if (r.ok === 0 && r.fail > 0) broken.push(source);
}
if (broken.length) {
  console.log(`::error::音源失效: ${broken.join(", ")}`);
  process.exit(1);
}
console.log("all sources ok");
