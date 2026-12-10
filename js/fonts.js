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
};
/** 굵게(진하게) 글자에 쓸 한 단계 굵은 글꼴 */
const BOLDER = { "고딕-300": "고딕-500", "고딕-400": "고딕-700", "고딕-500": "고딕-800", "고딕-700": "고딕-900", "고딕-800": "고딕-900",
  "명조-400": "명조-700", "명조-700": "명조-800", "고운바탕-400": "고운바탕-700", "개구-400": "개구-700" };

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
    const guessed = guessFont(f.name), pick = choice[f.name];
    // 깔려 있어도 교회가 직접 고른 글꼴이 있으면 그걸 씀
    const key = pick === "원래" ? null : pick && FONTS[pick] ? pick : local ? null : guessed;
    out.push({ name: f.name, sample: f.sample || "", local, key, guessed });
  }
  return out;
}

/* 글꼴 파일 받기 (한 번 받은 것은 기억) */
const files = new Map();
function fontBytes(key) {
  const f = FONTS[key];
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
    const faces = [[p.key, "100 599"], [BOLDER[p.key] || null, "600 900"]];
    for (const [k, w] of faces) {
      if (!k) continue;
      const buf = await fontBytes(k);
      const face = new FontFace(p.name, buf, { weight: w });
      await face.load(); document.fonts.add(face); added.push(face);
      if (!b64Cache.has(k)) b64Cache.set(k, b64(buf));
      css.push(`@font-face{font-family:"${esc(p.name)}";font-weight:${w};src:url(data:font/woff2;base64,${b64Cache.get(k)}) format("woff2")}`);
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
