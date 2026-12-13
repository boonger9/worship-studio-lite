// 추천 주보 견본 (3판): 크기 6가지 × 색 테마 4가지. 표지는 실제 사진(photos/, 출처 bulletin-samples/PHOTOS.md).
import { f, group } from "./parts.mjs";
import { icon } from "./art.mjs";

export const THEMES = [
  { id: "sky", name: "하늘", ac: "#2f7fbe", dark: "#1d4f78", soft: "#eef5fb", line: "#9cc3e3", head: "line", hfont: "동글-700", hk: 1.75, tfont: "동글-700", tk: 2.1, title: "예배 주보" },
  { id: "beige", name: "베이지", ac: "#8a6a52", dark: "#5a4334", soft: "#f6f1ea", line: "#d8c8b3", head: "band", band: "#c9b596", hfont: "프리텐다드-700", hk: 1, tfont: "동해독도", tk: 1.9, title: "예배가\n살아나는\n교회", lines: 3 },
  { id: "teal", name: "청록", ac: "#2e7d95", dark: "#1f5566", soft: "#eef5f6", line: "#a9cdd5", head: "band", band: "#7db4c1", hfont: "프리텐다드-700", hk: 1, tfont: "프리텐다드-800", tk: 1.3, title: "주일 예배" },
  { id: "green", name: "초록", ac: "#2f5d46", dark: "#24483a", soft: "#f1f4f0", line: "#b7c9bc", head: "pill", hfont: "프리텐다드-700", hk: 1, tfont: "검은고딕", tk: 1.5, title: "주일\n예배", lines: 2 },
];

// ── 견본 글 ──
const MAIN = [
  ["예배로의 부름", "", "인도자", "", "예배의부름 담당"],
  ["찬송", "찬송가 8장", "다같이", "찬송1", "찬송1 담당"],
  ["신앙고백", "사도신경", "다같이", "신앙고백", "신앙고백 담당"],
  ["성시교독", "교독문 12번", "인도자", "성시교독", "성시교독 담당"],
  ["찬송", "찬송가 79장", "다같이", "찬송2", "찬송2 담당"],
  ["대표기도", "", "홍길동 장로", "", "대표기도"],
  ["성경봉독", "요한복음 3:16-21", "인도자", "본문", "성경봉독 담당"],
  ["찬양", "주님의 사랑", "찬양대", "찬양", "찬양 담당"],
  ["말씀선포", "세상을 이처럼 사랑하사", "담임목사", "설교제목", "설교자"],
  ["찬송", "찬송가 304장", "다같이", "찬송3", "찬송3 담당"],
  ["봉헌", "", "다같이", "", "봉헌 담당"],
  ["교회소식", "", "인도자", "", "교회소식 담당"],
  ["축도", "", "담임목사", "", "축도"],
];
const PM = [
  ["찬송", "찬송가 204장", "다같이", "찬송1", "찬송1 담당"],
  ["기도", "", "김철수 집사", "", "기도"],
  ["성경봉독", "시편 23:1-6", "인도자", "본문", "성경봉독 담당"],
  ["말씀", "선한 목자 되신 주", "부목사", "설교제목", "설교자"],
  ["주기도문", "", "다같이", "", "주기도문 담당"],
];
const WED = [
  ["찬송", "찬송가 288장", "다같이", "찬송1", "찬송1 담당"],
  ["기도", "", "이영희 권사", "", "기도"],
  ["말씀", "항상 기뻐하라", "담임목사", "설교제목", "설교자"],
  ["주기도문", "", "다같이", "", "주기도문 담당"],
];
const NEWS = `1. 새가족을 환영합니다
오늘 처음 오신 분들을 주님의 이름으로 환영합니다. 예배 후 새가족실에서 담임목사님과 인사 나누시기 바랍니다.
2. 성탄 감사 예배
12월 25일(금) 오전 11시, 본당에서 드립니다. 예배 후 다 함께 식사합니다.
3. 송구영신 예배
12월 31일(목) 밤 11시, 본당.
4. 신년 특별 새벽기도회
1월 4일(월)~9일(토) 새벽 5시 30분.
5. 2027년 교회 달력
안내 데스크에서 한 가정에 하나씩 받아 가십시오.
6. 겨울 성경학교
1월 8일(금)~9일(토), 교육관. 신청은 각 부서 선생님께.
7. 성경 통독 모임
새해 성경 통독 모임이 1월 첫 주부터 시작됩니다. 수요일 저녁 예배 후 교육관.
8. 주차 안내
주일에는 교회 앞 공영주차장을 이용해 주십시오.`;
const NEWS_S = NEWS.split("\n").slice(0, 8).join("\n");
const NEWS_M = NEWS.split("\n").slice(0, 12).join("\n");
const PRAYER = `· 나라와 민족, 위정자들을 위하여
· 병중에 있는 성도들의 회복을 위하여
· 다음 세대와 교회학교 교사들을 위하여
· 선교지와 선교사님들의 건강과 사역을 위하여`;
const OFFER = `감사: 홍길동, 김철수, 이영희, 박민수, 최지혜
십일조: 무명 3, 정성훈, 강은정, 윤서준
선교: 조하늘, 무명 1   건축: 한소망`;
const TIMES = [["주일 낮 예배", "주일 오전 11:00", "본당"], ["주일 오후 예배", "주일 오후 2:00", "본당"], ["수요 기도회", "수요일 저녁 7:30", "본당"], ["금요 기도회", "금요일 저녁 8:30", "본당"], ["새벽 기도회", "월~토 새벽 5:30", "기도실"], ["교회학교", "주일 오전 9:30", "교육관"]];
const SERVE = [["대표기도", "홍길동 장로", "김영수 장로"], ["안내", "이영희 · 박민수", "최지혜 · 정성훈"], ["헌금", "강은정 · 윤서준", "조하늘 · 한소망"], ["식사", "1 여전도회", "2 여전도회"]];
const DAWN = [["월", "창세기 1:1-13"], ["화", "창세기 1:14-25"], ["수", "창세기 1:26-31"], ["목", "창세기 2:1-9"], ["금", "창세기 2:10-17"], ["토", "창세기 2:18-25"]];

// ── 조각 ──
/** 제목: 테마마다 모양 (line: 글+점선 밑줄 / band: 색 띠 / pill: 가운데 알약) */
function H(T, title, k, o = {}) {
  const sz = 14 * k;
  if (T.head === "band") return `<div style="flex:none;margin:0 calc(-1 * var(--px)) ${3 * k}mm;padding:${2.4 * k}mm max(var(--px), ${2.5 * k}mm);background:${T.band};display:flex;align-items:center;justify-content:space-between"><span style="font-family:'프리텐다드-700';font-size:${sz}pt;color:#fff;letter-spacing:0.02em;white-space:nowrap">${title}</span>${o.right || ""}</div>`;
  if (T.head === "pill") return `<div style="flex:none;display:flex;align-items:center;gap:${2 * k}mm;margin-bottom:${o.right ? 1 : 3 * k}mm"><div style="flex:1;height:0.8pt;background:${T.ac}"></div><span style="font-family:'프리텐다드-700';font-size:${sz * 0.92}pt;color:#fff;background:${T.ac};border-radius:99px;padding:${1.2 * k}mm ${6 * k}mm;white-space:nowrap">${title}</span><div style="flex:1;height:0.8pt;background:${T.ac}"></div></div>${o.right ? `<div style="flex:none;display:flex;justify-content:flex-end;margin-bottom:${1.5 * k}mm">${o.right}</div>` : ""}`;
  return `<div style="flex:none;display:flex;align-items:flex-end;justify-content:space-between;padding-bottom:${1.6 * k}mm;margin-bottom:${3 * k}mm;border-bottom:1.6pt dotted ${T.line}"><span style="font-family:'${T.hfont}';font-size:${sz * T.hk}pt;line-height:1;color:${T.ac};white-space:nowrap">${title}</span>${o.right || ""}</div>`;
}
const rightCol = (T) => (T.head === "band" ? "#ffffff" : "#777777");

/** 예배 순서: 순서 ……… 내용 ……… 담당 (점선은 배경, 글 뒤는 바탕색으로 가림) */
function order(T, prefix, rows, k, o = {}) {
  const size = (o.size || 10.6) * k, pre = o.lp || "", bg = o.bg || "#ffffff";
  return `<div style="${o.spread ? "flex:1 1 0;min-height:0;display:flex;flex-direction:column;justify-content:space-evenly" : "flex:none"}">` + rows.map(([a, b, c, lb, lc], i) => {
    const n = i + 1;
    return `<div class="lrow" style="--lead:${(o.iw || 23) * k}mm;--ldot:${T.line};padding:${(o.pad || 1.5) * k}mm 0">${f(`${prefix}_${n}_item`, `${pre}순서이름${n}`, a, { size, font: "프리텐다드-700", w: `var(--lead)`, color: "#2a2a2a", often: "sometimes" })}${f(`${prefix}_${n}_text`, pre + (lb || `순서내용${n}`), b, { size, align: "center", knock: bg, color: "#333333" })}${f(`${prefix}_${n}_who`, pre + (lc || `순서담당${n}`), c, { size, align: "right", w: `${(o.ww || 19) * k}mm`, knock: bg, color: "#333333" })}</div>`;
  }).join("") + `</div>`;
}
const timeHead = (T, k, key = "main_time", label = "주일 낮 예배 시간", s = "오전 11시") => ({ right: f(key, label, s, { size: 8.3 * k, w: `${30 * k}mm`, align: "right", color: rightCol(T), often: "yearly" }) });

function times(T, k, cols = 3) {
  const s = 9.4 * k;
  return `<table class="t2" style="--line:${T.line};font-size:${s}pt">${TIMES.map(([a, b, c], i) => `<tr><td style="width:36%">${f(`time_${i + 1}_name`, `예배시간 이름${i + 1}`, a, { size: s, font: "프리텐다드-700", w: "100%", color: T.dark, often: "yearly" })}</td><td>${f(`time_${i + 1}_when`, `예배시간${i + 1}`, b, { size: s, w: "100%", often: "yearly" })}</td>${cols === 3 ? `<td style="width:18%">${f(`time_${i + 1}_where`, `예배장소${i + 1}`, c, { size: s, w: "100%", align: "right", color: "#666666", often: "yearly" })}</td>` : ""}</tr>`).join("")}</table>`;
}
function serve(T, k) {
  const s = 9 * k;
  return `<table class="t2" style="--line:${T.line};font-size:${s}pt"><tr class="th" style="color:${T.ac}"><td style="width:24%"></td><td>이번 주</td><td>다음 주</td></tr>${SERVE.map(([n, a, b], i) => `<tr><td style="font-family:'프리텐다드-700';color:${T.dark}">${n}</td><td>${f(`serve_${i + 1}_this`, `섬김 ${n} 이번 주`, a, { size: s, w: "100%" })}</td><td>${f(`serve_${i + 1}_next`, `섬김 ${n} 다음 주`, b, { size: s, w: "100%", color: "#666666" })}</td></tr>`).join("")}</table>`;
}
function dawn(T, k) {
  const s = 9.2 * k;
  return `<div style="flex:none;display:grid;grid-template-columns:1fr 1fr;grid-template-rows:repeat(3,auto);grid-auto-flow:column;column-gap:${4 * k}mm">${DAWN.map(([d, t], i) => `<div style="display:flex;align-items:center;padding:${0.8 * k}mm 0;border-bottom:0.4pt dotted ${T.line}"><div style="width:${5.5 * k}mm;flex:none;font-family:'프리텐다드-700';font-size:${s}pt;color:${T.ac}">${d}</div>${f(`dawn_${i + 1}`, `새벽기도 ${d}요일`, t, { size: s })}</div>`).join("")}</div>`;
}
/** 남은 높이만큼 채우는 여러 줄 칸 (부모가 flex 세로) */
const fillF = (key, label, sample, size, lh, o = {}) => `<div class="fillbox">${f(key, label, sample, { size, lines: 2, lh, w: "100%", fill: true, ...o })}</div>`;
/** 설교 노트 줄 (남은 높이만큼) */
const notes = (T, k, g = 7.5) => `<div class="notes" data-gap="${(g * k).toFixed(2)}" style="--nl:${T.line}"></div>`;

/** 오늘의 말씀 상자: 제목·본문 (예배 순서의 설교제목·본문과 같은 값) */
function wordBox(T, k) {
  const s = 9.4 * k;
  return `<div style="flex:none;background:${T.soft};border-radius:${2.5 * k}mm;padding:${2.6 * k}mm ${4 * k}mm;margin-bottom:${2.5 * k}mm">
    <div class="row" style="gap:${2 * k}mm;padding:${0.7 * k}mm 0"><span style="flex:none;font-family:'프리텐다드-700';font-size:${s}pt;color:${T.ac};width:${9 * k}mm">제목</span>${f("word_title", "설교제목(말씀 칸)", "세상을 이처럼 사랑하사", { size: s * 1.05, font: "프리텐다드-700", same: "main_9_text" })}</div>
    <div class="row" style="gap:${2 * k}mm;padding:${0.7 * k}mm 0"><span style="flex:none;font-family:'프리텐다드-700';font-size:${s}pt;color:${T.ac};width:${9 * k}mm">본문</span>${f("word_ref", "본문(말씀 칸)", "요한복음 3:16-21", { size: s, same: "main_7_text" })}</div>
  </div>`;
}

/** 표지 (그림 + 교회 정보) */
function cover(T, w, h, k, o = {}) {
  const artH = +(h * (o.artRatio || 0.74)).toFixed(2), g = T.id === "green";
  const onArt = "#ffffff"; // 사진 위 글은 모두 흰색 (사진 위쪽을 어둡게 덮음)
  return `<div style="flex:none;width:${w}mm;height:${h}mm;position:relative;overflow:hidden">
    <img src="ART:${T.id}:${w}:${artH}" style="position:absolute;left:0;top:0;width:${w}mm;height:${artH}mm">
    <div style="position:absolute;left:0;top:0;width:${w}mm;height:${artH}mm;padding:${8 * k}mm ${8 * k}mm;display:flex;flex-direction:column">
      <div class="row" style="justify-content:space-between">${f("issue", "호수", "제 51호", { size: 8 * k, w: "35%", color: onArt, font: "프리텐다드-500" })}${f("date", "날짜", "2026년 12월 20일", { size: 8 * k, w: "60%", align: "right", color: onArt, font: "프리텐다드-500" })}</div>
      <div style="height:${8 * k}mm"></div>
      ${f("motto", "표어", "말씀으로 세워지고 사랑으로 하나 되는 교회", { size: 9.5 * k, w: g ? "62%" : "100%", lines: g ? 2 : 1, lh: 1.4, align: g ? "left" : "center", color: onArt, font: "프리텐다드-500", often: "yearly" })}
      <div style="height:${2.5 * k}mm"></div>
      ${f("cover_title", "표지 제목", w / h > 1.2 ? T.title.replace(/\n/g, " ") : T.title, { size: 30 * T.tk * k * (w / h > 1.2 && T.lines > 1 ? 0.8 : 1), lines: w / h > 1.2 ? 1 : T.lines || 1, lh: T.tfont === "동글-700" ? 1.45 : T.tfont === "동해독도" ? 1.05 : 1.25, w: g ? "70%" : "100%", align: g ? "left" : "center", color: "#ffffff", font: T.tfont, often: "yearly" })}
    </div>
    <div style="position:absolute;left:0;top:${artH}mm;width:${w}mm;height:${(h - artH).toFixed(2)}mm;background:${o.foot || "#ffffff"};padding:${4 * k}mm ${8 * k}mm;display:flex;flex-direction:column;align-items:center;justify-content:center">
      <div class="row" style="gap:${2.5 * k}mm;justify-content:center;width:100%">${icon("church", 10 * k * 3.78, T.ac)}${f("church_name", "교회 이름", "○○교회", { size: 20 * k, font: "프리텐다드-800", color: T.dark, w: "55%", often: "yearly" })}</div>
      <div style="height:${2.5 * k}mm"></div>
      ${f("pastor", "담임목사", "담임목사  ○ ○ ○", { size: 10 * k, w: "100%", align: "center", font: "프리텐다드-700", color: "#333333", often: "yearly" })}
      <div style="height:${1.2 * k}mm"></div>
      ${f("address", "교회 주소", "○○시 ○○구 ○○로 123", { size: 8.5 * k, w: "100%", align: "center", color: "#666666", often: "yearly" })}
      ${f("phone", "교회 전화", "000-000-0000", { size: 8.5 * k, w: "100%", align: "center", color: "#666666", often: "yearly" })}
    </div>
  </div>`;
}

/** 늘어나는 빈칸 (면 안에서 위아래 고르게) */
const sp = (min) => `<div style="flex:1 1 0;min-height:${min}mm;max-height:${(min * 2.6).toFixed(1)}mm"></div>`;
const VISION = [["hands", "예배의 감격", "하나님께 드리는 예배로 회복과 기쁨을 누리는 교회"], ["dove", "세상을 향한 나눔", "이웃을 섬기며 빛과 소금의 역할을 감당하는 교회"], ["people", "사랑의 교제", "따뜻한 나눔과 소통으로 한 가족을 이루는 교회"]];
function vision(T, k) {
  return `<div style="flex:none">${VISION.map(([ic, a, b], i) => `<div style="display:flex;gap:${3 * k}mm;align-items:center;padding:${1.4 * k}mm 0"><div style="flex:none;width:${10 * k}mm;height:${10 * k}mm;border-radius:${2 * k}mm;background:${T.soft};display:flex;align-items:center;justify-content:center">${icon(ic, 7 * k * 3.78, T.ac)}</div><div style="flex:1;min-width:0">${f(`vision_${i + 1}_title`, `비전 제목${i + 1}`, a, { size: 9.5 * k, font: "프리텐다드-700", w: "100%", color: T.ac, often: "yearly" })}${f(`vision_${i + 1}_text`, `비전 설명${i + 1}`, b, { size: 8 * k, w: "100%", color: "#555555", often: "yearly" })}</div></div>`).join("")}</div>`;
}

const panel = (w, h, inner, o = {}) => `<div class="panel" style="flex:none;width:${w}mm;height:${h}mm;--px:${o.px || 9}mm;padding:${o.pt || 10}mm var(--px) ${o.pb || 9}mm;background:${o.bg || "#ffffff"}">${inner}</div>`;
const gap = (mm) => `<div style="height:${mm}mm;flex:none"></div>`;
const grow = (inner, fl = 1) => `<div style="flex:${fl} 1 0;min-height:0;display:flex;flex-direction:column">${inner}</div>`;
const welcome = (T, k) => `<div style="flex:none;background:${T.soft};border-radius:${2.5 * k}mm;padding:${3.5 * k}mm;display:flex;gap:${3 * k}mm;align-items:center">${icon("hands", 11 * k * 3.78, T.ac)}<div><div style="font-family:'프리텐다드-700';font-size:${9.5 * k}pt;color:${T.ac}">처음 오신 분을 환영합니다</div><div style="font-size:${8 * k}pt;line-height:1.55;color:#555;margin-top:${1 * k}mm">주님의 사랑으로 함께 예배드리게 되어 기쁩니다. 예배 후 안내 데스크에 들러 주세요.</div></div></div>`;

/** 접는 주보 바깥 왼쪽(뒷면): 예배 안내·섬김·새벽·헌금 */
function backPanel(T, w, h, k) {
  const big = h > 270;
  return panel(w, h, `${group("예배 안내")}${H(T, "예배 안내", k)}${times(T, k)}${sp(3 * k)}
    ${group("섬김")}${H(T, "섬기는 분들", k)}${serve(T, k)}${sp(4 * k)}
    ${group("새벽 기도회")}${H(T, "새벽 기도회 말씀", k)}${dawn(T, k)}${sp(4 * k)}
    ${group("헌금")}${H(T, "헌금 드린 분", k)}${f("offering", "헌금", OFFER, { size: 8.6 * k, lines: 4, lh: 1.5, w: "100%" })}
    ${big ? `${sp(4 * k)}${group("교회 비전")}${H(T, "비전과 핵심 가치", k)}${vision(T, k)}` : ""}`, { px: 10 * k, pt: 10 * k });
}
function orderPanel(T, w, h, k) {
  return panel(w, h, `${group("주일 낮 예배")}${H(T, "주일 낮 예배", k, timeHead(T, k))}${order(T, "main", MAIN, k, { pad: 1.6, size: 13, iw: 28, ww: 24, spread: true })}${gap(6 * k)}
    ${group("주일 오후 예배")}${H(T, "주일 오후 예배", k, timeHead(T, k, "pm_time", "주일 오후 예배 시간", "오후 2시"))}${order(T, "pm", PM, k, { pad: 1.5, lp: "오후예배 ", size: 11.5, iw: 26, ww: 24 })}`, { px: 10 * k, pt: 10 * k });
}
function newsPanel(T, w, h, k) {
  return panel(w, h, `${group("교회 소식")}${H(T, "교회 소식", k)}
    ${grow(fillF("news", "교회소식", h > 270 ? NEWS : NEWS_M, 10.4 * k, 1.6), 1.6)}${gap(4 * k)}
    ${group("오늘의 말씀")}${H(T, "오늘의 말씀", k)}${wordBox(T, k)}${gap(2 * k)}
    ${group("기도 제목")}${H(T, "예배를 위해 기도해 주세요", k)}${grow(fillF("prayer", "기도제목", PRAYER, 9.8 * k, 1.6, { color: "#444444" }))}`, { px: 10 * k, pt: 10 * k });
}

// ── 크기 ──
function fold4(T, id, name, paper, F, k) {
  const sheetW = F[0] * 2, H_ = F[1];
  const s1 = `<div class="page" style="width:${sheetW}mm;height:${H_}mm;display:flex">${backPanel(T, F[0], H_, k)}${group("표지")}${cover(T, F[0], H_, k)}</div>`;
  const s2 = `<div class="page" style="width:${sheetW}mm;height:${H_}mm;display:flex">${orderPanel(T, F[0], H_, k)}${newsPanel(T, F[0], H_, k)}</div>`;
  return { id, name, paper, faces: 4, desc: `${paper} 가로 한 장을 반으로 접어 ${name.match(/\((.+)\)/)[1]}`, pages: [[sheetW, H_], [sheetW, H_]], fold: "양면 인쇄(짧은 쪽으로 넘김) 후 가운데를 반으로 접기. 오른쪽이 표지", html: s1 + s2 };
}

export const LAYOUTS = [
  {
    id: "a4-1", make(T) {
      const k = 1, g = T.id === "green", on = "#ffffff";
      const head = `<div style="flex:none;position:relative;height:52mm;margin:-10mm -12mm 6mm;overflow:hidden"><img src="ART:${T.id}:210:52" style="position:absolute;left:0;top:0;width:210mm;height:52mm">
        <div style="position:absolute;left:0;top:0;width:210mm;height:52mm;padding:8mm 12mm;display:flex;flex-direction:column;justify-content:space-between">
          <div class="row" style="justify-content:space-between">${f("motto", "표어", "말씀으로 세워지고 사랑으로 하나 되는 교회", { size: 9, w: "62%", color: on, font: "프리텐다드-500", often: "yearly" })}${f("issue", "호수", "제 51호", { size: 8.5, w: "25%", align: "right", color: on })}</div>
          <div class="row" style="align-items:flex-end;justify-content:space-between">${f("church_name", "교회 이름", "○○교회", { size: 26, lh: 1.45, font: T.tfont, w: "58%", color: "#ffffff", often: "yearly" })}${f("date", "날짜", "2026년 12월 20일", { size: 11, font: "프리텐다드-700", w: "38%", align: "right", color: on })}</div>
        </div></div>`;
      const body = `<div class="page" style="width:210mm;height:297mm">${panel(210, 297, `${group("머리")}${head}
        <div style="display:flex;gap:8mm;flex:1 1 0;min-height:0">
          <div class="col" style="width:98mm;--px:0mm">${group("주일 낮 예배")}${H(T, "주일 낮 예배", k, timeHead(T, k))}${order(T, "main", MAIN, k, { pad: 1.25, size: 10.4, iw: 25, ww: 21 })}${gap(4.5)}
            ${group("주일 오후 예배")}${H(T, "주일 오후 예배", k)}${order(T, "pm", PM, k, { pad: 0.85, lp: "오후예배 ", size: 9 })}${gap(4.5)}
            ${group("새벽 기도회")}${H(T, "새벽 기도회 말씀", k)}${dawn(T, k)}</div>
          <div class="col" style="flex:1;min-width:0;--px:0mm">${group("교회 소식")}${H(T, "교회 소식", k)}${grow(fillF("news", "교회소식", NEWS_S, 8.5, 1.55))}${gap(4)}
            ${group("섬김")}${H(T, "섬기는 분들", k)}${serve(T, 0.95)}${gap(4)}
            ${group("예배 안내")}${H(T, "예배 안내", k)}${times(T, 0.95, 2)}</div>
        </div>
        <div class="row" style="flex:none;border-top:0.6pt solid ${T.line};padding-top:2mm;margin-top:4mm;gap:3mm">${group("교회 정보")}${f("pastor", "담임목사", "담임목사  ○ ○ ○", { size: 8.2, font: "프리텐다드-700", w: "40mm", color: T.dark, often: "yearly" })}${f("address", "교회 주소", "○○시 ○○구 ○○로 123", { size: 8.2, color: "#666666", often: "yearly" })}${f("phone", "교회 전화", "000-000-0000", { size: 8.2, w: "30mm", align: "right", color: "#666666", often: "yearly" })}</div>`, { px: 12, pt: 10 })}</div>`;
      return { id: "a4-1", name: "A4 한 장 (1면)", paper: "A4", faces: 1, desc: "A4 세로 한 면에 예배 순서·소식·섬김을 모두 담은 가장 간단한 주보", pages: [[210, 297]], fold: "접지 않음", html: body };
    },
  },
  {
    id: "a4-2", make(T) {
      const k = 1.05;
      const p1 = `<div class="page" style="width:210mm;height:297mm;display:flex;flex-direction:column">${group("표지")}${cover(T, 210, 124, 1.05, { artRatio: 0.66, foot: T.soft })}
        ${panel(210, 173, `${group("주일 낮 예배")}${H(T, "주일 낮 예배", k, timeHead(T, k))}${order(T, "main", MAIN, k, { pad: 1.6, size: 12.4, iw: 30, ww: 30, spread: true })}`, { px: 16, pt: 9 })}</div>`;
      const p2 = `<div class="page" style="width:210mm;height:297mm">${panel(210, 297, `
        <div style="display:flex;gap:9mm;flex:1 1 0;min-height:0">
          <div class="col" style="flex:1;min-width:0;--px:0mm">${group("교회 소식")}${H(T, "교회 소식", k)}${grow(fillF("news", "교회소식", NEWS, 8.9, 1.6))}${gap(5)}${group("헌금")}${H(T, "헌금 드린 분", k)}${f("offering", "헌금", OFFER, { size: 8.4, lines: 4, lh: 1.55, w: "100%" })}</div>
          <div class="col" style="flex:1;min-width:0;--px:0mm">${group("오늘의 말씀")}${H(T, "오늘의 말씀", k)}${wordBox(T, 1)}${grow(notes(T, 1))}${gap(5)}
            ${group("주일 오후 예배")}${H(T, "주일 오후 예배", k)}${order(T, "pm", PM, 1, { pad: 1, lp: "오후예배 ", size: 9 })}</div>
        </div>${gap(6)}
        <div style="flex:none;display:flex;gap:9mm"><div style="flex:1;min-width:0;--px:0mm">${group("섬김")}${H(T, "섬기는 분들", k)}${serve(T, 1)}</div><div style="flex:1;min-width:0;--px:0mm">${group("예배 안내")}${H(T, "예배 안내", k)}${times(T, 0.95, 2)}</div></div>${gap(6)}
        ${welcome(T, 1)}`, { px: 14, pt: 12 })}</div>`;
      return { id: "a4-2", name: "A4 앞뒤 (2면)", paper: "A4", faces: 2, desc: "A4 한 장 앞면은 표지 그림과 예배 순서, 뒷면은 소식·말씀 노트·섬김", pages: [[210, 297], [210, 297]], fold: "접지 않음 (양면 인쇄: 긴 쪽으로 넘김)", html: p1 + p2 };
    },
  },
  { id: "a3-fold4", make: (T) => fold4(T, "a3-fold4", "A3 반 접기 (A4 4면)", "A3", [210, 297], 1.2) },
  { id: "b4-fold4", make: (T) => fold4(T, "b4-fold4", "B4 반 접기 (B5 4면)", "B4", [182, 257], 1.07) },
  { id: "a4-fold4", make: (T) => fold4(T, "a4-fold4", "A4 반 접기 (A5 4면)", "A4", [148.5, 210], 0.86) },
  {
    id: "a4-fold6", make(T) {
      const A = 100, B = 97, H_ = 210, k = 0.82;
      const out = `<div class="page" style="width:297mm;height:${H_}mm;display:flex">
        ${panel(B, H_, `${group("오늘의 말씀")}${H(T, "오늘의 말씀", k)}${wordBox(T, k)}${gap(3)}${H(T, "설교 노트", k)}${grow(notes(T, k, 8))}`, { px: 8, pt: 10 })}
        ${panel(A, H_, `${group("예배 안내")}${H(T, "예배 안내", k)}${times(T, k)}${gap(5)}${group("섬김")}${H(T, "섬기는 분들", k)}${serve(T, k)}${gap(5)}${group("헌금")}${H(T, "헌금 드린 분", k)}${f("offering", "헌금", OFFER, { size: 7.6, lines: 4, lh: 1.5, w: "100%" })}${gap(5)}${welcome(T, k)}`, { px: 8, pt: 10 })}
        ${group("표지")}${cover(T, A, H_, 0.85)}</div>`;
      const inn = `<div class="page" style="width:297mm;height:${H_}mm;display:flex">
        ${panel(A, H_, `${group("주일 낮 예배")}${H(T, "주일 낮 예배", k, timeHead(T, k))}${order(T, "main", MAIN, k, { pad: 1.6, size: 13.4, iw: 26, ww: 22, spread: true })}`, { px: 8, pt: 10 })}
        ${panel(A, H_, `${group("주일 오후 예배")}${H(T, "주일 오후 예배", k)}${order(T, "pm", PM, k, { pad: 1.5, lp: "오후예배 ", size: 12, iw: 25, ww: 22 })}${gap(4)}${group("수요 기도회")}${H(T, "수요 기도회", k)}${order(T, "wed", WED, k, { pad: 1.5, lp: "수요예배 ", size: 12, iw: 25, ww: 22 })}${gap(4)}${group("새벽 기도회")}${H(T, "새벽 기도회 말씀", k)}${dawn(T, k)}`, { px: 8, pt: 10 })}
        ${panel(B, H_, `${group("교회 소식")}${H(T, "교회 소식", k)}${grow(fillF("news", "교회소식", NEWS, 9.2, 1.58), 2.2)}${gap(4)}${group("기도 제목")}${H(T, "기도해 주세요", k)}${grow(fillF("prayer", "기도제목", PRAYER, 8.8, 1.55, { color: "#444444" }))}`, { px: 8, pt: 10 })}</div>`;
      return { id: "a4-fold6", name: "A4 3단 접기 (6면)", paper: "A4", faces: 6, desc: "A4 가로 한 장을 세 번 접는 리플릿 주보. 펼치면 예배 순서·소식이 한눈에", pages: [[297, H_], [297, H_]], fold: "양면 인쇄(짧은 쪽으로 넘김) 후 오른쪽 표지가 앞에 오도록 3단(편지) 접기. 좁은 날개 면이 안으로 들어감", html: out + inn };
    },
  },
];
