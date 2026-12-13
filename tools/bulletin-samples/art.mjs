// 표지 그림: 실제 사진(CC0, 출처는 bulletin-samples/PHOTOS.md) + 글이 잘 보이게 어둡게 덮는 막.
// photo(theme, wpx, hpx, dataUrl) → HTML (gen.mjs가 JPEG로 찍음). 사진 파일: tools/bulletin-samples/photos/<테마>.jpg
// art(theme, wmm, hmm) → 예전 직접 그린 그림(SVG). 사진이 없을 때만 씀.

/** 테마마다 사진에서 중심이 될 곳(가로 x, 세로 y, 0~1)과 덮는 막 */
export const PHOTO = {
  sky: { pos: [0.3, 0.5], narrow: [0.6, 0.5], wide: [0.15, 0.3], zoom: 1.5, shade: "linear-gradient(180deg, rgba(8,28,48,.45) 0%, rgba(8,28,48,.15) 40%, rgba(8,28,48,0) 62%, rgba(8,28,48,.25) 100%)", tint: "rgba(47,127,190,.18)" },
  beige: { pos: [0.30, 0.40], wide: [0.3, 0.42], shade: "linear-gradient(180deg, rgba(40,22,10,.58) 0%, rgba(40,22,10,.22) 40%, rgba(40,22,10,.08) 65%, rgba(40,22,10,.40) 100%)" },
  teal: { pos: [0.5, 0.42], wide: [1, 0.35], zoom: 1.4, filter: "brightness(1.35) contrast(.92)", shade: "linear-gradient(180deg, rgba(6,30,38,.45) 0%, rgba(6,30,38,.12) 40%, rgba(6,30,38,0) 65%, rgba(6,30,38,.25) 100%)", tint: "rgba(46,125,149,.25)" },
  green: { pos: [0.5, 0.62], wide: [0.5, 0.55], shade: "linear-gradient(180deg, rgba(10,28,20,.66) 0%, rgba(10,28,20,.30) 38%, rgba(10,28,20,.06) 62%, rgba(10,28,20,.30) 100%)" },
};
export function photo(theme, w, h, url) {
  const P = PHOTO[theme], wd = w / h > 2, [x, y] = wd ? P.wide : w / h < 0.8 && P.narrow ? P.narrow : P.pos;   // narrow: 3단 접기처럼 좁고 긴 표지
  const size = wd && P.zoom ? `${P.zoom * 100}% auto` : "cover"; // 가로로 긴 머리 그림: 사진을 키워 중심(십자가)을 옆으로
  return `<div style="position:relative;width:${w}px;height:${h}px;overflow:hidden;background:#222">
    <div style="position:absolute;inset:0;background:url(${url}) ${x * 100}% ${y * 100}%/${size} no-repeat${P.filter ? `;filter:${P.filter}` : ""}"></div>
    ${P.tint ? `<div style="position:absolute;inset:0;background:${P.tint};mix-blend-mode:color"></div>` : ""}
    <div style="position:absolute;inset:0;background:${P.shade}"></div></div>`;
}

const grain = (id, op = 0.06) => `<filter id="${id}" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed="3" result="n"/><feColorMatrix type="saturate" values="0"/><feComponentTransfer><feFuncA type="table" tableValues="0 ${op}"/></feComponentTransfer></filter>`;

function clouds(w, h, seed, y0, y1, op = 1) {
  // 뭉게구름: 잡음을 아래쪽 띠에만 보이게
  return `<filter id="cl${seed}" x="0" y="0" width="100%" height="100%">
    <feTurbulence type="fractalNoise" baseFrequency="${(0.9 / w).toFixed(4)} ${(1.8 / w).toFixed(4)}" numOctaves="5" seed="${seed}" result="n"/>
    <feColorMatrix in="n" type="matrix" values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  2.8 0 0 0 -1.05" result="c"/>
    <feGaussianBlur in="c" stdDeviation="${(w / 900).toFixed(3)}"/>
  </filter>
  <linearGradient id="cm${seed}" x1="0" y1="0" x2="0" y2="1"><stop offset="${y0}" stop-color="#fff" stop-opacity="0"/><stop offset="${(y0 + y1) / 2}" stop-color="#fff" stop-opacity="${op}"/><stop offset="1" stop-color="#fff" stop-opacity="1"/></linearGradient>
  <mask id="mk${seed}"><rect width="${w}" height="${h}" fill="url(#cm${seed})"/></mask>`;
}

/** 십자가 모양(가운데 x, 위 y, 세로 길이 L) */
const crossPath = (cx, top, L, t = L * 0.11, arm = L * 0.62, armY = L * 0.27) =>
  `M${cx - t / 2} ${top} h${t} v${armY} h${(arm - t) / 2} v${t} h${-(arm - t) / 2} v${L - armY - t} h${-t} v${-(L - armY - t)} h${-(arm - t) / 2} v${-t} h${(arm - t) / 2} z`;

export function art(theme, w, h) {
  const S = Math.min(w, h);
  if (theme === "sky") {
    const wide = w / h > 1.2, L = h * (wide ? 0.75 : 0.62), cx = w * (wide ? 0.82 : 0.6), top = h * (wide ? 0.2 : 0.3), t = L * 0.115;
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}mm" height="${h}mm"><defs>
      <linearGradient id="sk" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2f7fbe"/><stop offset="0.55" stop-color="#6fb0de"/><stop offset="1" stop-color="#cfe6f6"/></linearGradient>
      ${clouds(w, h, 7, 0.32, 0.7)}${clouds(w, h, 19, 0.15, 0.5, 0.55)}
      <linearGradient id="cr" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#f4f6f8"/><stop offset="0.5" stop-color="#e3e8ee"/><stop offset="0.5" stop-color="#b9c4d0"/><stop offset="1" stop-color="#a7b3c1"/></linearGradient>
      ${grain("gr", 0.07)}</defs>
      <rect width="${w}" height="${h}" fill="url(#sk)"/>
      <rect width="${w}" height="${h}" filter="url(#cl19)" mask="url(#mk19)" opacity="0.6"/>
      <rect width="${w}" height="${h}" filter="url(#cl7)" mask="url(#mk7)"/>
      <path d="${crossPath(cx, top, L, t, L * 0.6, L * 0.25)}" fill="url(#cr)"/>
      <path d="${crossPath(cx, top, L, t, L * 0.6, L * 0.25)}" fill="none" stroke="#7d8a99" stroke-width="${S / 600}" opacity="0.5"/>
      <path d="M0 ${h} L0 ${h * 0.93} L${w * 0.6} ${h * 0.86} L${w} ${h * 0.93} L${w} ${h} Z" fill="#2d3640"/>
      <path d="M0 ${h * 0.93} L${w * 0.6} ${h * 0.86} L${w} ${h * 0.93}" fill="none" stroke="#5b6672" stroke-width="${S / 160}"/>
      <rect width="${w}" height="${h}" filter="url(#gr)"/></svg>`;
  }
  if (theme === "beige") {
    // 새벽 언덕 위 십자가와 빛
    const cx = w * (w / h > 1.2 ? 0.8 : 0.62), hill = h * 0.74, L = h * (w / h > 1.2 ? 0.32 : 0.2);
    const rays = Array.from({ length: 13 }, (_, i) => { const a = (-90 + (i - 6) * 11) * Math.PI / 180, R = h * 1.2; return `<path d="M${cx} ${hill - L * 0.8} L${cx + R * Math.cos(a - 0.035)} ${hill - L * 0.8 + R * Math.sin(a - 0.035)} L${cx + R * Math.cos(a + 0.035)} ${hill - L * 0.8 + R * Math.sin(a + 0.035)} Z" fill="#fff" opacity="${0.05 + (i % 2) * 0.05}"/>`; }).join("");
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}mm" height="${h}mm"><defs>
      <linearGradient id="sk" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#5a4334"/><stop offset="0.45" stop-color="#a77d5c"/><stop offset="0.72" stop-color="#e8c49a"/><stop offset="1" stop-color="#f6e6cf"/></linearGradient>
      <radialGradient id="sun" cx="${cx / w}" cy="${(hill - L * 0.8) / h}" r="0.55"><stop offset="0" stop-color="#fff6e2" stop-opacity="0.95"/><stop offset="0.25" stop-color="#ffe2b0" stop-opacity="0.5"/><stop offset="1" stop-color="#ffe2b0" stop-opacity="0"/></radialGradient>
      ${grain("gr", 0.08)}</defs>
      <rect width="${w}" height="${h}" fill="url(#sk)"/><rect width="${w}" height="${h}" fill="url(#sun)"/>${rays}
      <path d="M0 ${h * 0.8} C ${w * 0.25} ${h * 0.74}, ${w * 0.45} ${h * 0.8}, ${w * 0.7} ${h * 0.77} S ${w} ${h * 0.74}, ${w} ${h * 0.74} L${w} ${h} L0 ${h}Z" fill="#8a6a52" opacity="0.75"/>
      <path d="M0 ${h * 0.86} C ${w * 0.2} ${h * 0.8}, ${w * 0.45} ${h * 0.76}, ${cx} ${hill} S ${w * 0.9} ${h * 0.82}, ${w} ${h * 0.84} L${w} ${h} L0 ${h}Z" fill="#5e4636"/>
      <path d="M0 ${h * 0.93} C ${w * 0.3} ${h * 0.88}, ${w * 0.6} ${h * 0.95}, ${w} ${h * 0.9} L${w} ${h} L0 ${h}Z" fill="#3e2e24"/>
      <path d="${crossPath(cx, hill - L + S * 0.004, L, L * 0.1, L * 0.58, L * 0.26)}" fill="#2e2119"/>
      <rect width="${w}" height="${h}" filter="url(#gr)"/></svg>`;
  }
  if (theme === "teal") {
    // 청록 하늘 + 지붕 위 나무 십자가
    const wide = w / h > 1.2, cx = w * (wide ? 0.82 : 0.62), L = h * (wide ? 0.62 : 0.5), top = h * (wide ? 0.17 : 0.3);
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}mm" height="${h}mm"><defs>
      <linearGradient id="sk" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2e7d95"/><stop offset="0.6" stop-color="#6fb2bf"/><stop offset="1" stop-color="#bfe0e2"/></linearGradient>
      <radialGradient id="gl" cx="0.85" cy="0.15" r="0.7"><stop offset="0" stop-color="#fffbe9" stop-opacity="0.55"/><stop offset="1" stop-color="#fffbe9" stop-opacity="0"/></radialGradient>
      <linearGradient id="wd" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#f1cd98"/><stop offset="0.55" stop-color="#d9a76b"/><stop offset="1" stop-color="#a8723f"/></linearGradient>
      ${clouds(w, h, 23, 0.55, 0.95, 0.5)}${grain("gr", 0.07)}</defs>
      <rect width="${w}" height="${h}" fill="url(#sk)"/><rect width="${w}" height="${h}" fill="url(#gl)"/>
      <rect width="${w}" height="${h}" filter="url(#cl23)" mask="url(#mk23)" opacity="0.5"/>
      <path d="${crossPath(cx, top, L, L * 0.1, L * 0.58, L * 0.24)}" fill="url(#wd)"/>
      <path d="M0 ${h} L0 ${h * 0.9} L${w * 0.35} ${h * 0.79} L${w} ${h * 0.79} L${w} ${h} Z" fill="#23343b"/>
      <path d="M${w * 0.35} ${h * 0.79} L${w} ${h * 0.79}" stroke="#4e6670" stroke-width="${S / 150}"/>
      <rect width="${w}" height="${h}" filter="url(#gr)"/></svg>`;
  }
  // green: 연보라 하늘 + 초록 지붕 예배당 그림
  const bx = w * 0.42, bw = w * 0.5, base = h * 0.9, wall = h * 0.26, roofH = h * 0.2, towerW = bw * 0.36, tx = bx + bw * 0.5 - towerW / 2;
  const spireTop = base - wall - roofH - h * 0.27;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}mm" height="${h}mm"><defs>
    <linearGradient id="sk" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#c7cdea"/><stop offset="0.7" stop-color="#e6e9f5"/><stop offset="1" stop-color="#f3f4f8"/></linearGradient>
    ${clouds(w, h, 31, 0.2, 0.6, 0.6)}${grain("gr", 0.05)}</defs>
    <rect width="${w}" height="${h}" fill="url(#sk)"/>
    <rect width="${w}" height="${h}" filter="url(#cl31)" mask="url(#mk31)" opacity="0.7"/>
    <path d="M0 ${h * 0.93} C ${w * 0.3} ${h * 0.88}, ${w * 0.7} ${h * 0.9}, ${w} ${h * 0.86} L${w} ${h} L0 ${h}Z" fill="#7fa37f"/>
    <rect x="${bx}" y="${base - wall}" width="${bw}" height="${wall}" fill="#f4efe6"/>
    ${Array.from({ length: 9 }, (_, i) => `<line x1="${bx}" x2="${bx + bw}" y1="${base - wall + (i + 1) * wall / 10}" y2="${base - wall + (i + 1) * wall / 10}" stroke="#d9d1c3" stroke-width="${S / 500}"/>`).join("")}
    <path d="M${bx - bw * 0.06} ${base - wall} L${bx + bw / 2} ${base - wall - roofH} L${bx + bw * 1.06} ${base - wall} Z" fill="#2f5d46"/>
    <rect x="${tx}" y="${base - wall - roofH - h * 0.08}" width="${towerW}" height="${h * 0.08 + roofH}" fill="#f4efe6"/>
    <path d="M${tx - towerW * 0.12} ${base - wall - roofH - h * 0.08} L${tx + towerW / 2} ${spireTop} L${tx + towerW * 1.12} ${base - wall - roofH - h * 0.08} Z" fill="#2f5d46"/>
    <path d="${crossPath(tx + towerW / 2, spireTop - h * 0.07, h * 0.075)}" fill="#4a5a52"/>
    <path d="M${tx + towerW * 0.3} ${base - wall - roofH * 0.2} v${-roofH * 0.35} a${towerW * 0.2} ${towerW * 0.2} 0 0 1 ${towerW * 0.4} 0 v${roofH * 0.35} z" fill="#2f5d46" opacity="0.85"/>
    <path d="M${bx + bw * 0.4} ${base} v${-wall * 0.5} a${bw * 0.1} ${bw * 0.1} 0 0 1 ${bw * 0.2} 0 v${wall * 0.5} z" fill="#2f5d46"/>
    <rect width="${w}" height="${h}" filter="url(#gr)"/></svg>`;
}

/** 줄 아이콘 (24×24 선 그림) */
export const ICONS = {
  hands: `<path d="M4 14c2-1 4-1 6 0l3 1c1 .4 1 2-.5 2H9m-5 2h9l6-4c1-.7 0-2.3-1.2-1.8L14 15"/><path d="M12 4c-1.2-1.3-3.5-.6-3.5 1.3 0 1.8 3.5 4 3.5 4s3.5-2.2 3.5-4C15.5 3.4 13.2 2.7 12 4z"/>`,
  people: `<circle cx="8" cy="7" r="2.5"/><circle cx="16" cy="7" r="2.5"/><path d="M3.5 19v-2.5A3.5 3.5 0 0 1 7 13h2a3.5 3.5 0 0 1 3.5 3.5V19m-1-2.5A3.5 3.5 0 0 1 15 13h2a3.5 3.5 0 0 1 3.5 3.5V19"/>`,
  bible: `<path d="M5 4h11a2 2 0 0 1 2 2v14H7a2 2 0 0 1-2-2z"/><path d="M5 18a2 2 0 0 1 2-2h11"/><path d="M11.5 7v6M9 9.2h5"/>`,
  clock: `<circle cx="12" cy="12" r="8.5"/><path d="M12 7v5l3.5 2"/>`,
  church: `<path d="M12 2.5v4M10.3 4.2h3.4"/><path d="M7 21V11l5-4.5 5 4.5v10"/><path d="M3.5 21v-6l3.5-2.5M20.5 21v-6L17 12.5"/><path d="M10.3 21v-3.5a1.7 1.7 0 0 1 3.4 0V21"/><path d="M2.5 21h19"/>`,
  dove: `<path d="M3 13c3 0 5-1 7-4l3-4c1 2 1 4 0 6l6-2-3 5c-2 3-6 4-9 3l-4 3 1-4"/>`,
  pray: `<path d="M12 3c-1 2-1.5 4-1.5 6v6l-4 4m5.5-16c1 2 1.5 4 1.5 6v6l4 4"/><path d="M10.5 15h3"/>`,
  note: `<path d="M6 3h9l4 4v14H6z"/><path d="M15 3v4h4M9 11h7M9 14.5h7M9 18h4"/>`,
};
export const icon = (k, size, color) => `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="${color}" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" style="display:block;flex:none">${ICONS[k]}</svg>`;
