// 주보 글꼴: 한글 주보에 쓰인 글꼴이 이 컴퓨터에 없으면, 굵기·느낌이 비슷한 무료 글꼴(OFL, js/vendor/fonts)로 바꿔 그림.
// - 교회 컴퓨터에 원래 글꼴이 깔려 있으면 그 글꼴을 그대로 씀
// - 바꾼 글꼴은 화면에 알려 주고, 교회가 직접 다른 글꼴을 고를 수 있음(이 컴퓨터에 기억)
// - 글꼴 파일은 주보 화면에서 필요한 것만 내려받음
const BASE = new URL("./vendor/fonts/", import.meta.url);

/** 함께 들어 있는 무료 글꼴: 열쇠 → [파일, 이름, 굵기] */
export const FONTS = {
  "고딕-300": ["GothicA1-Light", "고딕 A1 가늘게", 300],
  "고딕-400": ["GothicA1-Regular", "고딕 A1 보통", 400],
  "고딕-500": ["GothicA1-Medium", "고딕 A1 중간", 500],
  "고딕-700": ["GothicA1-Bold", "고딕 A1 굵게", 700],
  "고딕-800": ["GothicA1-ExtraBold", "고딕 A1 아주 굵게", 800],
  "고딕-900": ["GothicA1-Black", "고딕 A1 가장 굵게", 900],
  "명조-400": ["NanumMyeongjo-Regular", "나눔명조 보통", 400],
  "명조-700": ["NanumMyeongjo-Bold", "나눔명조 굵게", 700],
  "명조-800": ["NanumMyeongjo-ExtraBold", "나눔명조 아주 굵게", 800],
  "고운바탕-400": ["GowunBatang-Regular", "고운바탕 보통", 400],
  "고운바탕-700": ["GowunBatang-Bold", "고운바탕 굵게", 700],
  "고운돋움": ["GowunDodum-Regular", "고운돋움", 400],
  "송명": ["SongMyung-Regular", "송명 (궁서 느낌)", 400],
  "검은고딕": ["BlackHanSans-Regular", "검은고딕 (아주 굵은 제목)", 900],
  "도현": ["DoHyeon-Regular", "도현 (제목)", 700],
  "주아": ["Jua-Regular", "주아 (둥근 제목)", 700],
  "연성": ["YeonSung-Regular", "연성 (붓 제목)", 400],
  "해바라기": ["Sunflower-Medium", "해바라기 (제목)", 500],
  "펜": ["NanumPenScript-Regular", "나눔손글씨 펜", 400],
  "붓": ["NanumBrushScript-Regular", "나눔손글씨 붓", 400],
  "개구-400": ["Gaegu-Regular", "개구 (손글씨)", 400],
  "개구-700": ["Gaegu-Bold", "개구 굵게 (손글씨)", 700],
  "하이멜로디": ["HiMelody-Regular", "하이멜로디 (손글씨)", 400],
  "감자꽃": ["GamjaFlower-Regular", "감자꽃 (손글씨)", 400],
  "프리텐다드-400": ["Pretendard-Regular", "프리텐다드 보통", 400],
  "프리텐다드-500": ["Pretendard-Medium", "프리텐다드 중간", 500],
  "프리텐다드-600": ["Pretendard-SemiBold", "프리텐다드 조금 굵게", 600],
  "프리텐다드-700": ["Pretendard-Bold", "프리텐다드 굵게", 700],
  "프리텐다드-800": ["Pretendard-ExtraBold", "프리텐다드 아주 굵게", 800],
  "프리텐다드-900": ["Pretendard-Black", "프리텐다드 가장 굵게", 900],
  "동글-400": ["Dongle-Regular", "동글 (둥근 제목)", 400],
  "동글-700": ["Dongle-Bold", "동글 굵게 (둥근 제목)", 700],
  "동해독도": ["EastSeaDokdo-Regular", "동해독도 (붓 손글씨)", 400],
};
/** 굵게(진하게) 글자에 쓸 한 단계 굵은 글꼴 */
const BOLDER = { "고딕-300": "고딕-500", "고딕-400": "고딕-700", "고딕-500": "고딕-800", "고딕-700": "고딕-900", "고딕-800": "고딕-900",
  "명조-400": "명조-700", "명조-700": "명조-800", "고운바탕-400": "고운바탕-700", "개구-400": "개구-700",
  "프리텐다드-400": "프리텐다드-700", "프리텐다드-500": "프리텐다드-800", "프리텐다드-600": "프리텐다드-800", "프리텐다드-700": "프리텐다드-900", "동글-400": "동글-700" };

const flat = (s) => String(s || "").toLowerCase().replace(/[\s_\-]+/g, "");
/** 글꼴 이름으로 굵기 짐작 (Light·Medium·Bold·견·헤드라인·끝 숫자 …) */
export function guessWeight(name) {
  const n = flat(name);
  if (/black|헤드라인|headline|heavy|ultra|blk|굵은|태$/.test(n)) return 900;
  if (/extrabold|xbold|견|gyeon|extra|eb$|xb$/.test(n)) return 800;
  if (/semibold|demibold|sb$|db$/.test(n)) return 700;
  if (/bold|진한|bd$|b$/.test(n)) return 700;
  if (/medium|중|md$|m$/.test(n)) return 500;
  if (/thin|hairline|extralight|얇|가는|light|lt$|l$/.test(n)) return 300;
  const d = n.match(/(\d)(\d)$/);           // 예: HaanYGodic25 → 끝자리가 클수록 굵게 (짐작)
  if (d) return +d[2] >= 5 ? 700 : +d[2] >= 3 ? 500 : 400;
  return 400;
}
const near = (w, list) => list.reduce((a, b) => Math.abs(b - w) < Math.abs(a - w) ? b : a);
/** 글꼴 이름 → 비슷한 무료 글꼴 열쇠 */
export function guessFont(name) {
  const n = flat(name), w = guessWeight(name);
  if (/궁서|gungs|서예|청자|옛체|oldstyle/.test(n)) return "송명";
  if (/붓|brush|흘림|참숯|soot|캘리|calli|휘날림/.test(n)) return "붓";
  if (/펜|pen|손글씨|필기|hand|script|엽서|post|melody|멜로디|매직|magic/.test(n)) return "펜";
  if (/둥근|둥글|round|주아|jua|구슬/.test(n)) return "주아";
  if (/명조|myeong|myung|mj|바탕|batang|serif|신명|순명|명$|sm$|청소/.test(n)) return "명조-" + near(w, [400, 700, 800]);
  return "고딕-" + near(w, [300, 400, 500, 700, 800, 900]);
}

/* 이 컴퓨터에 그 글꼴이 깔려 있나 (이름·전체 이름 둘 다 확인) */
const probeCache = new Map();
async function installed(names) {
  for (const nm of names) {
    if (!nm) continue;
    if (!probeCache.has(nm)) probeCache.set(nm, (async () => {
      try { await new FontFace("probe-" + Math.random().toString(36).slice(2), `local("${nm.replace(/"/g, "")}")`).load(); return true; } catch (e) { /* 아래에서 다시 */ }
      try {
        const c = document.createElement("canvas").getContext("2d"), t = "가나다라 Wwgi 0123";
        return ["monospace", "serif", "sans-serif"].some((g) => {
          c.font = `40px ${g}`; const a = c.measureText(t).width;
          c.font = `40px "${nm.replace(/"/g, "")}", ${g}`; return c.measureText(t).width !== a;
        });
      } catch (e) { return false; }
    })());
    if (await probeCache.get(nm)) return true;
  }
  return false;
}

const MAP_KEY = "ws-font-map";
/** 원본 그림에 맞춰 고른 무료 글꼴 { 원래 글꼴: 열쇠 } (교회 전체에 같게, 드라이브 다리에 기억. js/tune.js) */
let tuned = {};
export function setTuned(m) { tuned = { ...(m || {}) }; usedSig = null; }
/** 교회가 직접 고른 글꼴 (이 컴퓨터에 기억) { 원래 글꼴: 열쇠 } */
export function savedChoices() { try { return JSON.parse(localStorage.getItem(MAP_KEY) || "{}"); } catch (e) { return {}; } }
export function saveChoice(name, key) {
  const m = savedChoices(); if (key) m[name] = key; else delete m[name];
  try { localStorage.setItem(MAP_KEY, JSON.stringify(m)); } catch (e) { /* 저장 못 해도 이번엔 씀 */ }
}

/**
 * 문서에 쓰인 글꼴들을 살펴 계획을 세움
 * fonts: [{ name: 그림에 쓰이는 글꼴 이름, alias: [같은 글꼴의 다른 이름], sample: 그 글꼴로 된 글자 }]
 * → [{ name, sample, local: 깔려 있음, key: 바꿀 무료 글꼴(없으면 null), guessed: 짐작한 열쇠 }]
 */
export async function planFonts(fonts) {
  const choice = savedChoices(), out = [];
  for (const f of fonts) {
    const local = await installed([f.name, ...(f.alias || [])]);
    const church = churchMatch([f.name, ...(f.alias || [])]);
    const guessed = church || (tuned[f.name] && FONTS[tuned[f.name]] ? tuned[f.name] : guessFont(f.name)), pick = choice[f.name];
    // 깔려 있어도 교회가 직접 고른 글꼴이 있으면 그걸 씀. 없으면: 이 기기에 깔린 원래 글꼴 > 교회가 올린 원래 글꼴 > 비슷한 무료 글꼴
    const key = pick === "원래" ? null : pick && FONTS[pick] ? pick : local ? null : guessed;
    out.push({ name: f.name, sample: f.sample || "", local, key, guessed, church: !!church });
  }
  return out;
}

/* 글꼴 파일 받기 (한 번 받은 것은 기억) */
const files = new Map();
function fontBytes(key) {
  const f = FONTS[key];
  if (f && f[3] && f[3].load) { if (!files.has(key)) files.set(key, f[3].load().catch((e) => { files.delete(key); throw e; })); return files.get(key); }
  if (!files.has(key)) files.set(key, fetch(new URL(f[0] + ".woff2", BASE)).then((r) => {
    if (!r.ok) throw new Error("글꼴을 받지 못했습니다: " + f[1]);
    return r.arrayBuffer();
  }).catch((e) => { files.delete(key); throw e; }));
  return files.get(key);
}
const b64 = (buf) => { const u = new Uint8Array(buf); let s = ""; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return btoa(s); };
const b64Cache = new Map();

let svgCss = "";
const added = [];
/**
 * 계획대로 글꼴을 준비: 이 화면(글자 폭 재기)과 쪽 그림(SVG) 둘 다 같은 글꼴을 쓰게 함.
 * 한글 파일을 열기 **전에** 불러야 줄 나눔·글자 자리가 바꾼 글꼴에 맞음.
 * 돌려줌: 바꾼 글꼴 목록 [{ name, label }]
 */
let usedSig = null, usedDone = [];
export async function useFonts(plan) {
  const sig = JSON.stringify((plan || []).map((p) => [p.name, p.key]));
  if (sig === usedSig) return usedDone;   // 같은 계획이면 다시 등록하지 않음 (미리보기마다 불림)
  for (const f of added.splice(0)) try { document.fonts.delete(f); } catch (e) { /* 없음 */ }
  const css = [], done = [];
  const esc = (s) => s.replace(/["\\]/g, "");
  for (const p of plan || []) {
    if (!p.key || !FONTS[p.key]) continue;
    const faces = FONTS[p.key][3] ? churchFaces(p.key) : [[p.key, "100 599"], [BOLDER[p.key] || null, "600 900"]];   // 교회가 올린 원래 글꼴: 같은 글꼴의 가는·굵은 파일을 함께
    for (const [k, w] of faces) {
      if (!k) continue;
      const buf = await fontBytes(k);
      const face = new FontFace(p.name, buf, { weight: w });
      await face.load(); document.fonts.add(face); added.push(face);
      if (!b64Cache.has(k)) b64Cache.set(k, b64(buf));
      const fmt = FONTS[k][3] ? FONTS[k][3].fmt : "woff2";
      css.push(`@font-face{font-family:"${esc(p.name)}";font-weight:${w};src:url(data:font/${fmt};base64,${b64Cache.get(k)}) format("${fmt}")}`);
    }
    done.push({ name: p.name, label: FONTS[p.key][1] });
  }
  svgCss = css.join("");
  if (globalThis.hwpMeasureReset) globalThis.hwpMeasureReset();
  usedSig = sig; usedDone = done;
  return done;
}
/** 쪽 그림(SVG)에 바꾼 글꼴을 넣음 (그 쪽에 쓰인 글꼴만) */
export function withFonts(svg) {
  if (!svgCss) return svg;
  const used = svgCss.split("@font-face").filter((r) => { const m = r.match(/font-family:"([^"]+)"/); return m && svg.includes(m[1]); });
  if (!used.length) return svg;
  return svg.replace(/<svg\b[^>]*>/, (t) => t + `<defs><style>${used.map((r) => "@font-face" + r).join("")}</style></defs>`);
}


/* ---------- 교회가 올린 원래 글꼴 (하고 싶은 교회만: 드라이브 예배스튜디오/주보글꼴) ----------
 * 주보에 쓰인 글꼴이 이 기기에 없을 때, 비슷한 무료 글꼴 대신 교회가 올린 진짜 글꼴로 그림 → 원본과 같은 모양
 * 글꼴 파일은 교회 자기 드라이브에만 있고, 이 앱(공개 저장소)에는 들어가지 않음 */
const fl = (s) => flat(s).replace(/(regular|normal)$/, "");
/** 글꼴 파일 안의 이름표(name 표)에서 글꼴 이름들 (ttf·otf·ttc·woff. woff2는 못 읽어 빈 목록) */
export async function fontNames(bytes) {
  let b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  const dv = () => new DataView(b.buffer, b.byteOffset, b.byteLength);
  let v = dv(), tag = v.getUint32(0), names = new Set(), weight = 400;
  const tables = {};
  if (tag === 0x774f4646) {   // woff: 표마다 zlib 압축
    const n = v.getUint16(12);
    for (let i = 0; i < n; i++) {
      const o = 44 + i * 20, t = String.fromCharCode(b[o], b[o + 1], b[o + 2], b[o + 3]);
      if (t !== "name" && t !== "OS/2") continue;
      const off = v.getUint32(o + 4), comp = v.getUint32(o + 8), orig = v.getUint32(o + 12);
      let data = b.subarray(off, off + comp);
      if (comp < orig) data = new Uint8Array(await new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream("deflate"))).arrayBuffer());
      tables[t] = data;
    }
  } else {
    let base = 0;
    if (tag === 0x74746366) base = v.getUint32(12);   // ttc: 첫 글꼴
    else if (tag !== 0x00010000 && tag !== 0x4f54544f && tag !== 0x74727565) return { names: [], weight };
    const n = v.getUint16(base + 4);
    for (let i = 0; i < n; i++) {
      const o = base + 12 + i * 16, t = String.fromCharCode(b[o], b[o + 1], b[o + 2], b[o + 3]);
      if (t === "name" || t === "OS/2") tables[t] = b.subarray(v.getUint32(o + 8), v.getUint32(o + 8) + v.getUint32(o + 12));
    }
  }
  if (tables["OS/2"] && tables["OS/2"].length > 6) weight = new DataView(tables["OS/2"].buffer, tables["OS/2"].byteOffset).getUint16(4);
  const t = tables.name;
  if (t && t.length > 6) {
    const d = new DataView(t.buffer, t.byteOffset, t.byteLength), count = d.getUint16(2), so = d.getUint16(4);
    for (let i = 0; i < count; i++) {
      const r = 6 + i * 12; if (r + 12 > t.length) break;
      const pid = d.getUint16(r), id = d.getUint16(r + 6), len = d.getUint16(r + 8), off = d.getUint16(r + 10);
      if (![1, 4, 16, 6].includes(id)) continue;
      const raw = t.subarray(so + off, so + off + len);
      let s = "";
      if (pid === 3 || pid === 0) for (let k = 0; k + 1 < raw.length; k += 2) s += String.fromCharCode((raw[k] << 8) | raw[k + 1]);
      else if (pid === 1) s = String.fromCharCode(...raw);   // 맥 이름표 (영문)
      s = s.replace(/\0/g, "").trim(); if (s) names.add(s);
    }
  }
  return { names: [...names], weight };
}
const church = [];   // [{ key, names:[flat], label }]
/** 교회 글꼴 목록 등록: list [{ id, name(파일 이름), names(글꼴 이름들), load: () => 바이트 }] */
export function setChurchFonts(list) {
  for (const k of Object.keys(FONTS)) if (k.startsWith("교회:")) delete FONTS[k];
  church.length = 0;
  for (const f of list || []) {
    const key = "교회:" + f.id, fmt = /\.woff2$/i.test(f.name) ? "woff2" : /\.woff$/i.test(f.name) ? "woff" : /\.otf$/i.test(f.name) ? "opentype" : "truetype";
    const fam = fl(String((f.names || [])[0] || f.name).replace(/\.[a-z0-9]+$/i, "").replace(/[\s_\-]*(thin|extralight|light|regular|medium|semibold|bold|extrabold|heavy|black|[lrmb])$/i, ""));
    FONTS[key] = [null, "교회 글꼴 " + String(f.name).replace(/\.[a-z0-9]+$/i, ""), f.weight || 400, { load: f.load, fmt, fam }];
    church.push({ key, names: [...(f.names || []), String(f.name).replace(/\.[a-z0-9]+$/i, "")].map(fl).filter(Boolean) });
  }
  usedSig = null;
}
/** 같은 글꼴 묶음(가는·보통·굵은 파일)을 굵기 범위로: 하나면 모든 굵기, 여럿이면 600 아래·위로 나눔 */
function churchFaces(key) {
  const fam = FONTS[key][3].fam, sib = Object.keys(FONTS).filter((k) => FONTS[k][3] && FONTS[k][3].fam === fam);
  if (sib.length < 2) return [[key, "100 900"]];
  const thin = sib.filter((k) => FONTS[k][2] < 600).sort((a, b) => Math.abs(FONTS[a][2] - 400) - Math.abs(FONTS[b][2] - 400))[0];
  const bold = sib.filter((k) => FONTS[k][2] >= 600).sort((a, b) => Math.abs(FONTS[a][2] - 700) - Math.abs(FONTS[b][2] - 700))[0];
  return [[thin || bold, "100 599"], [bold || thin, "600 900"]];
}
function churchMatch(names) {
  const want = names.map(fl).filter(Boolean);
  for (const c of church) if (c.names.some((n) => want.includes(n))) return c.key;
  // 파일 이름이 글꼴 이름을 품고 있으면 (예: 'HY견고딕.ttf' ↔ 'HY견고딕')
  for (const c of church) if (c.names.some((n) => want.some((w) => w.length >= 3 && (n.includes(w) || w.includes(n))))) return c.key;
  return null;
}
