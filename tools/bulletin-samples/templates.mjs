// 추천 주보 견본 4종. 교회 정보 없는 일반 견본(○○교회).
import { f, order, table, h2, group, noteLines } from "./parts.mjs";

const AC = "#23466e"; // 짙은 남색 (제목·선)

// ── 견본 글 ──
const MAIN = [
  ["예배의 부름", "", "인도자", "", "예배의부름 담당"],
  ["찬송", "8장 거룩 거룩 거룩 전능하신 주님", "다 같이", "찬송1", "찬송1 담당"],
  ["신앙고백", "사도신경", "다 같이", "신앙고백", "신앙고백 담당"],
  ["성시교독", "교독문 12번", "인도자", "성시교독", "성시교독 담당"],
  ["찬송", "79장 주 하나님 지으신 모든 세계", "다 같이", "찬송2", "찬송2 담당"],
  ["대표기도", "", "홍길동 장로", "", "대표기도"],
  ["성경봉독", "요한복음 3장 16-21절", "인도자", "본문", "성경봉독 담당"],
  ["찬양", "주님의 사랑", "찬양대", "찬양", "찬양 담당"],
  ["설교", "하나님이 세상을 이처럼 사랑하사", "담임목사", "설교제목", "설교자"],
  ["찬송", "304장 그 크신 하나님의 사랑", "다 같이", "찬송3", "찬송3 담당"],
  ["봉헌", "", "다 같이", "", "봉헌 담당"],
  ["교회소식", "", "인도자", "", "교회소식 담당"],
  ["축도", "", "담임목사", "", "축도"],
];
const PM = [
  ["찬송", "204장 주의 말씀 듣고서", "다 같이", "찬송1", "찬송1 담당"],
  ["기도", "", "김철수 집사", "", "기도"],
  ["성경봉독", "시편 23편 1-6절", "인도자", "본문", "성경봉독 담당"],
  ["설교", "선한 목자 되신 우리 주", "부목사", "설교제목", "설교자"],
  ["찬송", "570장 주는 나를 기르시는 목자", "다 같이", "찬송2", "찬송2 담당"],
  ["주기도문", "", "다 같이", "", "주기도문 담당"],
];
const WED = [
  ["찬송", "288장 예수를 나의 구주 삼고", "다 같이", "찬송1", "찬송1 담당"],
  ["기도", "", "이영희 권사", "", "기도"],
  ["성경봉독", "빌립보서 4장 4-7절", "인도자", "본문", "성경봉독 담당"],
  ["설교", "항상 기뻐하라", "담임목사", "설교제목", "설교자"],
  ["주기도문", "", "다 같이", "", "주기도문 담당"],
];
const NEWS = `1. 오늘 처음 오신 새가족을 주님의 이름으로 환영합니다. 예배 후 새가족실에서 담임목사님과 인사 나누시기 바랍니다.
2. 성탄 감사 예배: 12월 25일(금) 오전 11시, 본당. 예배 후 다 함께 식사합니다.
3. 송구영신 예배: 12월 31일(목) 밤 11시, 본당.
4. 신년 특별 새벽기도회: 1월 4일(월)~9일(토) 새벽 5시 30분.
5. 2027년 교회 달력을 안내 데스크에서 한 가정에 하나씩 받아 가십시오.
6. 다음 주일 오후에는 대청소가 있습니다. 많은 참여 바랍니다.
7. 교회학교 겨울 성경학교: 1월 8일(금)~9일(토), 교육관. 신청은 각 부서 선생님께 해 주십시오.
8. 2027년 각 기관 임원 명단은 다음 주 주보에 실립니다.`;
const NEWS6 = NEWS.split("\n").slice(0, 6).join("\n");
const NEWS_SHORT = `1. 오늘 처음 오신 새가족을 주님의 이름으로 환영합니다.
2. 성탄 감사 예배: 12월 25일(금) 오전 11시, 본당.
3. 송구영신 예배: 12월 31일(목) 밤 11시, 본당.
4. 신년 특별 새벽기도회: 1월 4일(월)~9일(토) 새벽 5시 30분.
5. 2027년 교회 달력을 안내 데스크에서 받아 가십시오.`;
const PRAYER = `· 나라와 민족, 위정자들을 위하여
· 병중에 있는 성도들의 회복을 위하여
· 다음 세대와 교회학교 교사들을 위하여
· 선교지와 선교사님들의 건강과 사역을 위하여`;
const OFFER = `감사: 홍길동, 김철수, 이영희, 박민수, 최지혜
십일조: 무명 3, 정성훈, 강은정, 윤서준
선교: 조하늘, 무명 1   건축: 한소망
절기: 성탄 감사 헌금을 드리신 모든 성도님`;
const TIMES = [["주일 낮 예배", "주일 오전 11:00"], ["주일 오후 예배", "주일 오후 2:00"], ["수요 기도회", "수요일 저녁 7:30"], ["금요 기도회", "금요일 저녁 8:30"], ["새벽 기도회", "월~토 새벽 5:30"], ["교회학교", "주일 오전 9:30"]];
const SERVE = [["대표기도", "홍길동 장로", "김영수 장로"], ["안내", "이영희 · 박민수", "최지혜 · 정성훈"], ["헌금", "강은정 · 윤서준", "조하늘 · 한소망"], ["식사", "1 여전도회", "2 여전도회"], ["꽃꽂이", "김은혜", "이사랑"]];
const DAWN = [["월", "창세기 1:1-13"], ["화", "창세기 1:14-25"], ["수", "창세기 1:26-31"], ["목", "창세기 2:1-9"], ["금", "창세기 2:10-17"], ["토", "창세기 2:18-25"]];

// ── 조각 ──
const timesBlock = (size = 8.8) => `<div>${TIMES.map(([a, b], i) => `<div class="row" style="padding:0.75mm 0;border-bottom:0.35pt dotted #c4c4c4">${f(`time_${i + 1}_name`, `예배시간 이름${i + 1}`, a, { size, font: "고딕-500", w: "30mm", often: "yearly" })}${f(`time_${i + 1}_when`, `예배시간${i + 1}`, b, { size, align: "right", often: "yearly" })}</div>`).join("")}</div>`;
const serveBlock = (size = 8.3) => table(["섬김", "이번 주", "다음 주"], SERVE.map(([n, a, b], i) => [n, [`serve_${i + 1}_this`, a, `섬김 ${n} 이번 주`], [`serve_${i + 1}_next`, b, `섬김 ${n} 다음 주`]]), { size, fw: "16mm" });
const dawnBlock = (size = 8.5) => `<div>${DAWN.map(([d, t], i) => `<div class="row" style="padding:0.6mm 0;border-bottom:0.35pt dotted #c4c4c4"><div class="lab" style="width:8mm;font-size:${size}pt;text-align:center">${d}</div>${f(`dawn_${i + 1}`, `새벽기도 ${d}요일`, t, { size })}</div>`).join("")}</div>`;
const footer = (size = 8) => `<div class="row" style="gap:3mm;color:#555;flex:1 1 0">${f("address", "교회 주소", "○○시 ○○구 ○○로 123 (우 12345)", { size, often: "yearly" })}${f("phone", "교회 전화", "☎ 000-000-0000", { size, w: "28mm", align: "right", often: "yearly" })}</div>`;
const head = (title, time, tsz = 11.5) => `<div class="h2"><span style="font-size:${tsz}pt">${title}</span>${f(time[0], time[1], time[2], { size: 8.5, w: "40mm", align: "right", color: "#555555", often: "yearly" })}</div>`;
const cross = (s, c = AC, o = 0.12) => `<svg width="${s}" height="${s * 1.35}" viewBox="0 0 40 54" style="display:block"><path d="M16 0h8v14h16v8H24v32h-8V22H0v-8h16z" fill="${c}" fill-opacity="${o}"/></svg>`;

// 표지 (반쪽·3단용)
function cover(wmm, hmm, o = {}) {
  const big = o.big || 26;
  return `<div style="height:${hmm}mm;display:flex;flex-direction:column;align-items:center;padding:${o.pt || 18}mm ${o.px || 12}mm 12mm;text-align:center">
    ${f("motto", "표어", "말씀으로 세워지고 사랑으로 하나 되는 교회", { size: 10, align: "center", w: "100%", color: AC, font: "명조-700", often: "yearly" })}
    <div style="height:1pt;width:22mm;background:${AC};margin:4mm 0 ${o.gap || 16}mm"></div>
    ${cross(o.cross || 34, AC, 0.9)}
    <div style="height:${o.gap2 || 12}mm"></div>
    ${f("church_name", "교회 이름", "○○교회", { size: big, align: "center", w: "100%", font: "명조-800", ls: 0.08, often: "yearly" })}
    <div style="height:3mm"></div>
    ${f("church_en", "교회 영문 이름", "○○ PRESBYTERIAN CHURCH", { size: 8, align: "center", w: "100%", ls: 0.18, color: "#666666", often: "yearly" })}
    <div style="flex:1"></div>
    <div class="box" style="width:100%;border-color:#d6dbe2;background:#f6f8fa;padding:4mm 5mm">
      ${f("verse", "표지 말씀", "하나님이 세상을 이처럼 사랑하사 독생자를 주셨으니 이는 그를 믿는 자마다 멸망하지 않고 영생을 얻게 하려 하심이라", { size: 9, lines: 3, lh: 1.6, align: "center", w: "100%", font: "명조-400", often: "sometimes" })}
      <div style="height:1.5mm"></div>
      ${f("verse_ref", "표지 말씀 장절", "요한복음 3장 16절", { size: 8.5, align: "center", w: "100%", color: "#555555", often: "sometimes" })}
    </div>
    <div style="height:${o.gap3 || 9}mm"></div>
    <div class="row" style="width:100%;justify-content:center;gap:3mm">${f("date", "날짜", "2026년 12월 20일", { size: 11, align: "right", font: "고딕-700", w: "48%" })}<div style="width:0.6pt;height:10pt;background:#999"></div>${f("issue", "호수", "제 51호", { size: 11, align: "left", font: "고딕-700", w: "48%" })}</div>
  </div>`;
}

// ── 1) A4 세로 1면 ──
export function one() {
  const page = `<div class="page" style="width:210mm;height:297mm;padding:13mm 13mm 11mm;--ac:${AC}">
  <div class="row" style="align-items:flex-end;border-bottom:2pt solid ${AC};padding-bottom:2.5mm">
    ${f("church_name", "교회 이름", "○○교회", { size: 22, font: "명조-800", w: "70mm", ls: 0.06, often: "yearly" })}
    ${f("motto", "표어", "말씀으로 세워지고 사랑으로 하나 되는 교회", { size: 9.5, font: "명조-700", color: AC, align: "center", often: "yearly" })}
    <div style="width:46mm">${f("date", "날짜", "2026년 12월 20일", { size: 10.5, font: "고딕-700", align: "right", w: "100%" })}${f("issue", "호수", "제 51호", { size: 8.5, align: "right", w: "100%", color: "#555555" })}</div>
  </div>
  <div style="height:5mm"></div>
  <div style="display:flex;gap:8mm">
    <div style="width:98mm">
      ${group("주일 낮 예배")}${head("주일 낮 예배", ["main_time", "주일 낮 예배 시간", "오전 11시"])}
      ${order("main", MAIN, { size: 9.5, pad: 1.25, ww: "20mm" })}
      <div style="height:6mm"></div>
      ${group("주일 오후 예배")}${head("주일 오후 예배", ["pm_time", "주일 오후 예배 시간", "오후 2시"])}
      ${order("pm", PM, { size: 9.5, pad: 1.1, lp: "오후예배 ", ww: "20mm" })}
      <div style="height:6mm"></div>
      ${group("새벽 기도회")}${h2("새벽 기도회 말씀")}
      ${dawnBlock(8.8)}
    </div>
    <div style="flex:1">
      ${group("교회 소식")}${h2("교회 소식")}
      ${f("news", "교회소식", NEWS6, { size: 8.8, lines: 13, lh: 1.55, w: "100%" })}
      <div style="height:4mm"></div>
      ${group("기도 제목")}${h2("함께 드리는 기도")}
      ${f("prayer", "기도제목", PRAYER, { size: 8.8, lines: 4, lh: 1.5, w: "100%" })}
      <div style="height:4mm"></div>
      ${group("섬김")}${h2("섬기는 분들")}
      ${serveBlock(8.2)}
      <div style="height:4mm"></div>
      ${group("헌금")}${h2("헌금 드린 분")}
      ${f("offering", "헌금", OFFER, { size: 8.3, lines: 4, lh: 1.5, w: "100%" })}
      <div style="height:4mm"></div>
      ${group("예배 안내")}${h2("예배 안내")}
      ${timesBlock(8.6)}
    </div>
  </div>
  <div style="position:absolute;left:13mm;right:13mm;bottom:9mm;border-top:0.6pt solid #c8ccd2;padding-top:2mm" class="row">
    ${group("교회 정보")}${f("pastor", "담임목사", "담임목사  ○ ○ ○", { size: 8.3, font: "고딕-500", w: "45mm", often: "yearly" })}${footer(8.3)}
  </div>
</div>`;
  return { id: "a4-1", name: "A4 한 장 (1면)", desc: "A4 세로 한 면에 예배 순서·소식·섬김을 모두 담은 가장 간단한 주보", pages: [[210, 297]], fold: "접지 않음", html: page };
}

// ── 2) A4 세로 앞뒤 2면 ──
export function two() {
  const p1 = `<div class="page" style="width:210mm;height:297mm;padding:14mm 16mm 11mm;--ac:${AC}">
  <div style="text-align:center">
    ${f("motto", "표어", "말씀으로 세워지고 사랑으로 하나 되는 교회", { size: 10, align: "center", w: "100%", color: AC, font: "명조-700", often: "yearly" })}
    <div style="height:2.5mm"></div>
    ${f("church_name", "교회 이름", "○○교회", { size: 28, align: "center", w: "100%", font: "명조-800", ls: 0.1, often: "yearly" })}
    <div style="height:3mm"></div>
    <div class="row" style="justify-content:center;gap:3mm;border-top:0.6pt solid ${AC};border-bottom:0.6pt solid ${AC};padding:1.6mm 0">${f("date", "날짜", "2026년 12월 20일", { size: 10.5, align: "right", font: "고딕-700", w: "50%" })}<div style="width:0.6pt;height:9pt;background:#999"></div>${f("issue", "호수", "제 51호", { size: 10.5, font: "고딕-700", w: "50%" })}</div>
  </div>
  <div style="height:4mm"></div>
  <div class="box" style="background:#f6f8fa;border-color:#d6dbe2;padding:3mm 6mm;text-align:center">
    ${f("verse", "표지 말씀", "하나님이 세상을 이처럼 사랑하사 독생자를 주셨으니 이는 그를 믿는 자마다 멸망하지 않고 영생을 얻게 하려 하심이라", { size: 9.5, lines: 2, lh: 1.55, align: "center", w: "100%", font: "명조-400", often: "sometimes" })}
    ${f("verse_ref", "표지 말씀 장절", "요한복음 3장 16절", { size: 8.5, align: "center", w: "100%", color: "#555555", often: "sometimes" })}
  </div>
  <div style="height:6mm"></div>
  ${group("주일 낮 예배")}${head("주일 낮 예배", ["main_time", "주일 낮 예배 시간", "오전 11시"], 12.5)}
  ${order("main", MAIN, { size: 10.5, pad: 2.05, iw: "20mm", ww: "26mm" })}
  <div style="height:6mm"></div>
  <div style="display:flex;gap:8mm">
    <div style="flex:1">${group("주일 오후 예배")}${head("주일 오후 예배", ["pm_time", "주일 오후 예배 시간", "오후 2시"])}${order("pm", PM, { size: 8.8, pad: 1.5, lp: "오후예배 ", iw: "14mm", ww: "17mm" })}</div>
    <div style="flex:1">${group("수요 기도회")}${head("수요 기도회", ["wed_time", "수요 기도회 시간", "저녁 7시 30분"])}${order("wed", WED, { size: 8.8, pad: 1.5, lp: "수요예배 ", iw: "14mm", ww: "17mm" })}</div>
  </div>
  <div style="position:absolute;left:16mm;right:16mm;bottom:9mm;border-top:0.6pt solid #c8ccd2;padding-top:2mm" class="row">
    ${group("교회 정보")}${f("pastor", "담임목사", "담임목사  ○ ○ ○", { size: 8.3, font: "고딕-500", w: "45mm", often: "yearly" })}${footer(8.3)}
  </div>
</div>`;
  const p2 = `<div class="page" style="width:210mm;height:297mm;padding:14mm 16mm 11mm;--ac:${AC}">
  ${group("교회 소식")}${h2("교회 소식")}
  ${f("news", "교회소식", NEWS, { size: 9.8, lines: 16, lh: 1.6, w: "100%" })}
  <div style="height:6mm"></div>
  <div style="display:flex;gap:8mm">
    <div style="flex:1">
      ${group("기도 제목")}${h2("함께 드리는 기도")}
      ${f("prayer", "기도제목", PRAYER, { size: 9, lines: 6, lh: 1.55, w: "100%" })}
      <div style="height:5mm"></div>
      ${group("새벽 기도회")}${h2("새벽 기도회 말씀")}
      ${dawnBlock(9)}
    </div>
    <div style="flex:1">
      ${group("섬김")}${h2("섬기는 분들")}
      ${serveBlock(8.6)}
      <div style="height:5mm"></div>
      ${group("예배 안내")}${h2("예배 안내")}
      ${timesBlock(9)}
    </div>
  </div>
  <div style="height:6mm"></div>
  ${group("헌금")}${h2("헌금 드린 분")}
  ${f("offering", "헌금", OFFER, { size: 9, lines: 6, lh: 1.55, w: "100%" })}
  <div style="position:absolute;left:16mm;right:16mm;bottom:10mm;text-align:center;font-family:'명조-400';font-size:8.5pt;color:#777">처음 오신 분을 진심으로 환영합니다. 예배 후 안내 데스크에 들러 주세요.</div>
</div>`;
  return { id: "a4-2", name: "A4 앞뒤 (2면)", desc: "A4 한 장 앞면은 예배 순서, 뒷면은 소식·섬김·헌금. 양면 인쇄", pages: [[210, 297], [210, 297]], fold: "접지 않음 (양면 인쇄: 긴 쪽으로 넘김)", html: p1 + p2 };
}

// ── 3) A4 가로 반 접기 4면 ──
export function four() {
  const W = 148.5, H = 210;
  const s1 = `<div class="page" style="width:297mm;height:210mm;display:flex;--ac:${AC}">
  <div style="width:${W}mm;height:${H}mm;padding:13mm 13mm 11mm 12mm;position:relative">
    ${group("예배 안내")}${h2("예배 안내")}
    ${timesBlock(9)}
    <div style="height:6mm"></div>
    ${group("섬김")}${h2("섬기는 분들")}
    ${serveBlock(8.5)}
    <div style="height:6mm"></div>
    ${group("새벽 기도회")}${h2("새벽 기도회 말씀")}
    ${dawnBlock(8.8)}
    <div style="position:absolute;left:12mm;right:13mm;bottom:10mm;border-top:0.6pt solid #c8ccd2;padding-top:2.5mm">
      ${group("교회 정보")}${f("staff", "섬기는 교역자", "담임목사 ○○○   부목사 ○○○   전도사 ○○○", { size: 8.3, font: "고딕-500", w: "100%", often: "yearly" })}
      <div style="height:1.2mm"></div>${footer(8.3)}
    </div>
  </div>
  <div style="width:${W}mm;height:${H}mm">${group("표지")}${cover(W, H, { big: 26, pt: 16 })}</div>
</div>`;
  const s2 = `<div class="page" style="width:297mm;height:210mm;display:flex;--ac:${AC}">
  <div style="width:${W}mm;height:${H}mm;padding:13mm 12mm 11mm 13mm">
    ${group("주일 낮 예배")}${head("주일 낮 예배", ["main_time", "주일 낮 예배 시간", "오전 11시"])}
    ${order("main", MAIN, { size: 9.5, pad: 1.15, ww: "20mm" })}
    <div style="height:5mm"></div>
    ${group("주일 오후 예배")}${head("주일 오후 예배", ["pm_time", "주일 오후 예배 시간", "오후 2시"])}
    ${order("pm", PM, { size: 9, pad: 0.8, lp: "오후예배 ", ww: "20mm" })}
  </div>
  <div style="width:${W}mm;height:${H}mm;padding:13mm 13mm 11mm 12mm">
    ${group("교회 소식")}${h2("교회 소식")}
    ${f("news", "교회소식", NEWS, { size: 8.8, lines: 15, lh: 1.55, w: "100%" })}
    <div style="height:4mm"></div>
    ${group("기도 제목")}${h2("함께 드리는 기도")}
    ${f("prayer", "기도제목", PRAYER, { size: 8.8, lines: 4, lh: 1.5, w: "100%" })}
    <div style="height:4mm"></div>
    ${group("헌금")}${h2("헌금 드린 분")}
    ${f("offering", "헌금", OFFER, { size: 8.3, lines: 5, lh: 1.5, w: "100%" })}
  </div>
</div>`;
  return { id: "a4-fold4", name: "A4 반 접기 (4면)", desc: "A4 가로 한 장을 반으로 접는 가장 흔한 주보. 1면 표지, 2·3면 예배와 소식, 4면 안내", pages: [[297, 210], [297, 210]], fold: "양면 인쇄(짧은 쪽으로 넘김) 후 가운데를 반으로 접기", html: s1 + s2 };
}

// ── 4) A4 가로 3단 접기 6면 ──
export function six() {
  const A = 100, B = 97, H = 210; // 안으로 접히는 날개(B)는 3mm 좁게
  const pad = "11mm 9mm 10mm";
  const welcome = `<div class="box" style="border-color:#d6dbe2;background:#f6f8fa;text-align:center;padding:4mm 3mm"><div style="font-family:'명조-700';font-size:10pt;color:${AC}">처음 오신 분을 환영합니다</div><div style="height:2mm"></div><div style="font-family:'명조-400';font-size:8.3pt;line-height:1.6;color:#444">주님의 사랑으로 함께 예배드리게 되어<br>참으로 기쁩니다. 예배 후 안내 데스크에<br>들러 주시면 반갑게 맞이하겠습니다.</div></div>`;
  const out = `<div class="page" style="width:297mm;height:210mm;display:flex;--ac:${AC}">
  <div style="width:${B}mm;height:${H}mm;padding:${pad}">
    ${group("헌금")}${h2("헌금 드린 분")}
    ${f("offering", "헌금", OFFER, { size: 8, lines: 8, lh: 1.5, w: "100%" })}
    <div style="height:6mm"></div>
    ${h2("말씀 노트")}
    ${noteLines(14, 7.5)}
  </div>
  <div style="width:${A}mm;height:${H}mm;padding:${pad};position:relative">
    ${group("예배 안내")}${h2("예배 안내")}
    ${timesBlock(8.5)}
    <div style="height:6mm"></div>
    ${group("섬김")}${h2("섬기는 분들")}
    ${serveBlock(7.8)}
    <div style="height:7mm"></div>
    ${welcome}
    <div style="position:absolute;left:9mm;right:9mm;bottom:10mm;border-top:0.6pt solid #c8ccd2;padding-top:2.5mm;text-align:center">
      ${group("교회 정보")}${f("staff", "섬기는 교역자", "담임목사 ○○○  부목사 ○○○", { size: 8, font: "고딕-500", w: "100%", align: "center", often: "yearly" })}
      <div style="height:1mm"></div>${f("address", "교회 주소", "○○시 ○○구 ○○로 123", { size: 8, w: "100%", align: "center", often: "yearly" })}
      <div style="height:1mm"></div>${f("phone", "교회 전화", "☎ 000-000-0000", { size: 8, w: "100%", align: "center", often: "yearly" })}
    </div>
  </div>
  <div style="width:${A}mm;height:${H}mm">${group("표지")}${cover(A, H, { big: 22, pt: 14, px: 9, gap: 11, gap2: 9, cross: 28, gap3: 7 })}</div>
</div>`;
  const inn = `<div class="page" style="width:297mm;height:210mm;display:flex;--ac:${AC}">
  <div style="width:${A}mm;height:${H}mm;padding:${pad}">
    ${group("주일 낮 예배")}${head("주일 낮 예배", ["main_time", "주일 낮 예배 시간", "오전 11시"], 11)}
    ${order("main", MAIN, { size: 8.4, pad: 1.85, iw: "16mm", ww: "16mm" })}
    <div style="height:6mm"></div>
    ${group("새벽 기도회")}${h2("새벽 기도회 말씀")}
    ${dawnBlock(8.3)}
  </div>
  <div style="width:${A}mm;height:${H}mm;padding:${pad}">
    ${group("주일 오후 예배")}${head("주일 오후 예배", ["pm_time", "주일 오후 예배 시간", "오후 2시"], 11)}
    ${order("pm", PM, { size: 8.6, pad: 1.5, lp: "오후예배 ", iw: "14mm", ww: "17mm" })}
    <div style="height:7mm"></div>
    ${group("수요 기도회")}${head("수요 기도회", ["wed_time", "수요 기도회 시간", "저녁 7시 30분"], 11)}
    ${order("wed", WED, { size: 8.6, pad: 1.5, lp: "수요예배 ", iw: "14mm", ww: "17mm" })}
    <div style="height:7mm"></div>
    ${group("기도 제목")}${h2("함께 드리는 기도")}
    ${f("prayer", "기도제목", PRAYER, { size: 8.3, lines: 6, lh: 1.55, w: "100%" })}
  </div>
  <div style="width:${B}mm;height:${H}mm;padding:${pad}">
    ${group("교회 소식")}${h2("교회 소식")}
    ${f("news", "교회소식", NEWS, { size: 8.3, lines: 31, lh: 1.6, w: "100%" })}
  </div>
</div>`;
  return { id: "a4-fold6", name: "A4 3단 접기 (6면)", desc: "A4 가로 한 장을 세 번 접는 리플릿 주보. 펼치면 예배 순서 세 면이 한눈에", pages: [[297, 210], [297, 210]], fold: "양면 인쇄(짧은 쪽으로 넘김) 후 오른쪽 표지가 앞에 오도록 3단(편지) 접기. 좁은 날개 면이 안으로 들어감", html: out + inn };
}

export const ALL = [one, two, four, six];
