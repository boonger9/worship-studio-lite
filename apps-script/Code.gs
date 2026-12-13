/**
 * 예배 스튜디오 라이트 · 구글 드라이브 다리 (Apps Script, 무료)
 *
 * 하는 일: 교회 구글 드라이브의 '예배스튜디오' 폴더에서 찬송가 악보·PPT, 복음송가 악보·PPT, 성시교독을 읽어
 *          (폴더 안의 하위 폴더까지 모두 찾습니다. 파일 이름은 바꾸지 않아도 됩니다)
 *          예배 스튜디오에 건네 주고, 콘티 PDF를 '콘티PDF' 폴더에 저장합니다.
 *          '주보틀'의 교회 주보 문서를 복사해 {{표시}} 자리를 채운 뒤 PDF로 '주보PDF' 폴더에 저장합니다.
 *          한글(hwp·hwpx)·파워포인트(pptx) 주보는 예배 스튜디오 화면이 직접 채워 그리고, 이 스크립트는 파일을 읽고 저장만 합니다.
 *          파일은 공개 링크로 바꾸지 않습니다. (이 스크립트가 교회 계정으로 대신 읽어 줌)
 *
 * 설치 (한 번만, 고칠 곳 없음):
 *   1. script.google.com → [새 프로젝트] → 이 파일 내용을 통째로 붙여 넣기 → 저장
 *   2. [배포] → [새 배포] → 톱니바퀴 → [웹 앱]
 *        실행 계정: 나 / 액세스 권한: 모든 사용자 → [배포] → 권한 허용
 *   3. 나오는 '웹 앱 URL'을 복사해 예배 스튜디오 홈 → [드라이브 연결]에 붙여 넣기
 *   ※ 비밀값은 예배 스튜디오가 처음 연결할 때 저절로 정해 이 스크립트에 저장합니다.
 *      다시 연결하려면 Apps Script → 프로젝트 설정 → 스크립트 속성에서 STUDIO_SECRET을 지우세요.
 */
const VERSION = '2026-12-14a';
const ROOT_NAME = '예배스튜디오';
const LIBRARY = ['찬송가악보', '찬송가PPT', '복음송가악보', '복음송가PPT', '성시교독', '설교원고', '성경'];
// 설교원고: 설교자가 원고(한글·워드)를 올리면 제목·본문을 읽어 주보에 채움. 성경: 교회가 가진 성경 본문 파일(장절로 찾아 슬라이드에 넣음)
const FOLDERS = ['찬송가악보', '찬송가PPT', '복음송가악보', '복음송가PPT', '성시교독', '설교원고', '성경', '주보틀', '주보PDF', '콘티PDF', '주보글꼴'];
// 주보글꼴: (하고 싶을 때만) 교회가 가진 주보 글꼴 파일(.ttf·.otf·.woff)을 넣으면 예배 스튜디오가 그 글꼴로 주보를 그림
const MAX_BYTES = 30 * 1024 * 1024;

function doGet() {
  return ContentService.createTextOutput('예배 스튜디오 드라이브 다리가 켜져 있습니다. (버전 ' + VERSION + ')');
}

function doPost(e) {
  try {
    const req = JSON.parse(e.postData.contents);
    const props = PropertiesService.getScriptProperties();
    const saved = props.getProperty('STUDIO_SECRET');
    // 처음 연결: 예배 스튜디오가 만든 비밀값을 저장 (그 뒤로는 같은 값이어야 함)
    if (req.action === 'pair') {
      if (saved && saved !== req.secret) return json_({ ok: false, error: '이미 다른 예배 스튜디오와 연결되어 있습니다. 다시 연결하려면 Apps Script 프로젝트 설정 → 스크립트 속성에서 STUDIO_SECRET을 지워 주세요.' });
      if (!req.secret || String(req.secret).length < 24) return json_({ ok: false, error: '비밀값이 너무 짧습니다' });
      if (!saved) props.setProperty('STUDIO_SECRET', String(req.secret));
      return json_(health_());
    }
    if (!saved || req.secret !== saved) return json_({ ok: false, error: '인증 실패: 예배 스튜디오 홈에서 [드라이브 연결]을 다시 해 주세요.' });
    const handlers = { health: health_, setup: setup_, list: list_, file: file_, saveConti: saveConti_,
      bulletinFiles: bulletinFiles_, bulletinFields: bulletinFields_, docParagraphs: docParagraphs_, markTemplate: markTemplate_, makeBulletin: makeBulletin_, pdf: pdf_,
      saveHwpTemplate: saveHwpTemplate_, saveBulletinFiles: saveBulletinFiles_, convertPpt: convertPpt_,
      gConvert: gConvert_, gEdit: gEdit_, gMake: gMake_, fonts: fonts_, saveFont: saveFont_, prefs: prefs_, bgPut: bgPut_ };
    const h = handlers[req.action];
    if (!h) return json_({ ok: false, error: '알 수 없는 요청: ' + req.action });
    return json_(h(req));
  } catch (err) {
    return json_({ ok: false, error: String((err && err.message) || err) });
  }
}

/** 내 드라이브 맨 위의 '예배스튜디오' 폴더 (없으면 null) */
function root_() {
  const it = DriveApp.getRootFolder().getFoldersByName(ROOT_NAME);
  return it.hasNext() ? it.next() : null;
}
function sub_(root, name, create) {
  const it = root.getFoldersByName(name);
  if (it.hasNext()) return it.next();
  return create ? root.createFolder(name) : null;
}

/** 🩺 상태: 버전, 폴더가 있는지, 파일 수 (하위 폴더 안 파일까지 셈) */
function health_() {
  const root = root_();
  const out = { ok: true, version: VERSION, root: !!root, rootUrl: root ? root.getUrl() : '', folders: {} };
  if (root) FOLDERS.forEach(function (n) {
    const f = sub_(root, n, false);
    // 개수를 다 세면 큰 드라이브(파일 수천 개)에서 1분 넘게 걸림 → 파일이 하나라도 있는지만 봄 (0 = 비어 있음, 1 = 있음)
    out.folders[n] = f ? countFiles_(f, 0, 1) : -1;
  });
  return out;
}
function countFiles_(folder, c, max) {
  const it = folder.getFiles(); while (it.hasNext() && c < max) { it.next(); c++; }
  const subs = folder.getFolders(); while (subs.hasNext() && c < max) c = countFiles_(subs.next(), c, max);
  return c;
}

/** 폴더 틀 만들기 (이미 있는 폴더는 그대로 둠) */
function setup_() {
  const root = root_() || DriveApp.getRootFolder().createFolder(ROOT_NAME);
  FOLDERS.forEach(function (n) { sub_(root, n, true); });
  return health_();
}

/** 악보·PPT·교독문 파일 목록 (이름과 하위 폴더 이름만). 이름 속 번호·제목은 예배 스튜디오가 읽음
 *  dir: 그 폴더 안에서의 하위 폴더 길 (예: '교독문126-137'). 바로 아래 파일은 '' */
function list_() {
  const root = root_();
  if (!root) throw new Error('내 드라이브에 "' + ROOT_NAME + '" 폴더가 없습니다. 홈 → [드라이브 연결] → [폴더 틀 만들기]를 눌러 주세요.');
  const out = {};
  LIBRARY.forEach(function (n) {
    const f = sub_(root, n, false), files = [];
    if (f) walk_(f, function (file, dir) { files.push({ id: file.getId(), name: file.getName(), mime: file.getMimeType(), dir: dir }); });
    out[n] = files;
  });
  return { ok: true, files: out };
}

/** 파일 하나를 base64로. PPT·구글 슬라이드는 PDF로 바꿔서 줌. '예배스튜디오' 폴더 안 파일만 */
function file_(req) {
  const root = root_();
  const f = DriveApp.getFileById(req.id);
  if (!root || !inside_(f, root.getId())) throw new Error('예배스튜디오 폴더 밖의 파일은 읽을 수 없습니다');
  let blob, mime = f.getMimeType();
  // raw: 파워포인트 주보틀은 바꾸지 않고 그대로 (구글 슬라이드면 .pptx로 내보내서)
  if (req.raw && mime === MimeType.GOOGLE_SLIDES) blob = slidesToPptx_(f);
  else if (req.raw) blob = f.getBlob();
  else if (mime === MimeType.GOOGLE_SLIDES) blob = slidesToPdf_(f);
  else if (/presentation|powerpoint/.test(mime)) blob = pptToPdf_(f);
  else blob = f.getBlob();
  const bytes = blob.getBytes();
  if (bytes.length > MAX_BYTES) throw new Error('파일이 30MB를 넘습니다: ' + f.getName());
  return { ok: true, name: f.getName(), mime: blob.getContentType(), base64: Utilities.base64Encode(bytes) };
}

/** 발표자 화면에서 PC의 PPT를 넣을 때: 받은 pptx → (잠깐 드라이브에 두고) PDF로 바꿔 돌려줌 → 임시 파일은 휴지통으로 */
function convertPpt_(req) {
  const name = String(req.name || 'slides.pptx').slice(0, 120);
  if (!/\.(pptx?|odp)$/i.test(name)) throw new Error('PPT 파일(.pptx)만 바꿀 수 있습니다');
  const bytes = Utilities.base64Decode(String(req.base64 || ''));
  if (!bytes.length) throw new Error('파일 내용이 비어 있습니다');
  if (bytes.length > MAX_BYTES) throw new Error('파일이 30MB를 넘습니다');
  const mime = /\.ppt$/i.test(name) ? 'application/vnd.ms-powerpoint' : /\.odp$/i.test(name) ? 'application/vnd.oasis.opendocument.presentation' : 'application/vnd.openxmlformats-officedocument.presentationml.presentation';
  const root = root_() || DriveApp.getRootFolder();
  const tmp = root.createFile(Utilities.newBlob(bytes, mime, '(임시) ' + name));
  try {
    const pdf = pptToPdf_(tmp).getBytes();
    if (pdf.length > MAX_BYTES) throw new Error('바꾼 PDF가 30MB를 넘습니다');
    return { ok: true, name: name, mime: 'application/pdf', base64: Utilities.base64Encode(pdf) };
  } finally { tmp.setTrashed(true); }
}

const PPTX_MIME = 'application/vnd.openxmlformats-officedocument.presentationml.presentation';
/** 구글 슬라이드 → .pptx 바이트 (드라이브가 올린 파워포인트를 슬라이드로 바꿔 둔 경우) */
function slidesToPptx_(f) {
  const res = UrlFetchApp.fetch('https://www.googleapis.com/drive/v3/files/' + f.getId() + '/export?mimeType=' + encodeURIComponent(PPTX_MIME),
    { headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() }, muteHttpExceptions: true });
  if (res.getResponseCode() !== 200) throw new Error('구글 슬라이드를 파워포인트로 내보내지 못했습니다: ' + f.getName() + ' (' + res.getResponseCode() + ')');
  return res.getBlob().setName(f.getName() + '.pptx');
}
/** pptx → (잠깐 구글 슬라이드로 복사) → PDF → 복사본은 휴지통으로 */
function pptToPdf_(f) {
  const tmp = convertCopy_(f, 'application/vnd.google-apps.presentation', '(임시) ' + f.getName(), null);
  try { fixSlidesFonts_(tmp.getId()); return tmp.getAs(MimeType.PDF); }
  finally { tmp.setTrashed(true); }
}
/** 구글 슬라이드 → (임시 사본에서 한글 글꼴만 고침) → PDF. 원본은 건드리지 않음 */
function slidesToPdf_(f) {
  const tmp = f.makeCopy('(임시) ' + f.getName());
  try { fixSlidesFonts_(tmp.getId()); return tmp.getAs(MimeType.PDF); }
  finally { tmp.setTrashed(true); }
}

/* ---------- 한글 글꼴 고치기 (PDF로 바꾸기 직전, 임시 사본에서만) ----------
 * 구글 서버가 PDF를 만들 때, 한글이 없는 글꼴(Arial·기본 글꼴)이나 구글에 없는 글꼴(맑은 고딕·함초롬 등)의 한글은
 * 굴림 등으로 바뀌어 굵은 글씨가 사라지고 줄이 밀려 쪽 수가 늘어남 → 그런 글자만 Noto Sans KR(명조 계열은 Noto Serif KR)로.
 * 교회가 일부러 고른 구글 한글 글꼴(나눔·Noto·고운 등)은 그대로 둠. */
const KO_OK = /^(Noto Sans KR|Noto Serif KR|Nanum|Gothic A1|IBM Plex Sans KR|Gowun|Song Myung|Black Han Sans|Do Hyeon|Jua|Sunflower|Gaegu|Hi Melody|Yeon Sung|Stylish|Dongle|Gamja Flower|Poor Story|Cute Font|Single Day|East Sea Dokdo|Kirang Haerang|Gugi|Dokdo|Hahmlet|Orbit|Black And White Picture)/i;
const SERIFISH = /명조|바탕|궁서|Batang|Myeongjo|Gungsuh|Serif|Times|Georgia|Garamond|Cambria/i;
const HANGUL = /[\u3131-\u318E\uAC00-\uD7A3]/;
function koFont_(font) { return SERIFISH.test(font || '') ? 'Noto Serif KR' : 'Noto Sans KR'; }

function fixDocFonts_(el) {
  const T = DocumentApp.ElementType;
  if (el.getType() === T.TEXT) {
    const tx = el.asText(), text = tx.getText();
    if (!HANGUL.test(text)) return;
    const idx = tx.getTextAttributeIndices();
    for (let i = 0; i < idx.length; i++) {
      const a = idx[i], b = (i + 1 < idx.length ? idx[i + 1] : text.length) - 1;
      if (b < a || !HANGUL.test(text.substring(a, b + 1))) continue;
      const f = tx.getFontFamily(a);
      if (f && KO_OK.test(f)) continue;
      // 한글 글자 묶음만 바꿈 (같은 줄의 영어·숫자는 원래 글꼴 그대로)
      const seg = text.substring(a, b + 1), re = /[\u3131-\u318E\uAC00-\uD7A3](?:[\s\u3131-\u318E\uAC00-\uD7A3]*[\u3131-\u318E\uAC00-\uD7A3])?/g;
      let m; while ((m = re.exec(seg))) tx.setFontFamily(a + m.index, a + m.index + m[0].length - 1, koFont_(f));
    }
    return;
  }
  if (typeof el.getNumChildren === 'function') for (let i = 0; i < el.getNumChildren(); i++) fixDocFonts_(el.getChild(i));
}
/**
 * 점선 맞추기: 표 칸 안에서 '·'(가운뎃점) 2개 이상으로 시작하는 줄을 그 칸 너비에 맞게 다시 채움.
 * 예) "······ {{찬송}} ······" → 값이 길면 점을 줄이고, 짧으면 늘림 (한글 주보의 '··· 내용 ···' 모양)
 * 글자 너비는 나눔고딕 기준 근삿값(글자 크기 1 = 1em). 너비를 모르면 그대로 둠.
 */
function dotPlan_(text, availPt, size) {
  const m = /^(·{2,})( ?)(.*?)( ?)(·*)$/.exec(text);
  if (!m) return null;
  const core = m[3], dot = 0.29 * size;
  if (!core) return { lead: '·'.repeat(Math.max(2, Math.floor(availPt / dot))), core: '', trail: '' };
  let w = 0;
  for (const ch of core) {
    if (/[\u1100-\u11FF\u3130-\u318F\uAC00-\uD7A3\u4E00-\u9FFF\u2460-\u24FF]/.test(ch)) w += 0.94;
    else if (ch === ' ') w += 0.28;
    else if (ch === '·') w += 0.29;
    else if (/[0-9]/.test(ch)) w += 0.61;
    else if (/[A-Z]/.test(ch)) w += 0.68;
    else if (/[a-z]/.test(ch)) w += 0.55;
    else if (/[~@%&#WMm]/.test(ch)) w += 0.9;
    else w += 0.38;
  }
  const side = Math.floor((availPt - w * size - 2 * 0.28 * size) / 2 / dot);
  if (side < 2) return { lead: '', core: core, trail: '' };
  return { lead: '·'.repeat(side) + ' ', core: core, trail: ' ' + '·'.repeat(side) };
}
function padDots_(el) {
  const T = DocumentApp.ElementType;
  if (el.getType() === T.TABLE_CELL) {
    const cell = el.asTableCell(), width = cell.getWidth();
    if (width) {
      const avail = (width - (cell.getPaddingLeft() || 0) - (cell.getPaddingRight() || 0)) * 0.94;
      for (let i = 0; i < cell.getNumChildren(); i++) {
        const ch = cell.getChild(i);
        if (ch.getType() !== T.PARAGRAPH) continue;
        const tx = ch.asParagraph().editAsText(), s = tx.getText();
        if (!/^·{2,}/.test(s)) continue;
        const m = /^(·{2,} ?)(.*?)( ?·*)$/.exec(s);
        const at = m[1].length;
        const size = tx.getFontSize(m[2] ? at : 0) || 10;
        const plan = dotPlan_(s, avail, size);
        if (!plan) continue;
        // 뒤쪽 점부터 바꾸고(앞 글자 위치가 안 바뀌게) 앞쪽 점
        if (m[3]) tx.deleteText(s.length - m[3].length, s.length - 1);
        if (plan.trail) tx.appendText(plan.trail);
        if (plan.lead) tx.insertText(at, plan.lead);
        tx.deleteText(0, at - 1);
      }
    }
  }
  if (typeof el.getNumChildren === 'function') for (let i = 0; i < el.getNumChildren(); i++) padDots_(el.getChild(i));
}
/** 문서 끝의 빈 줄 지우기 (끝에 빈 쪽이 하나 더 나오는 것 막기). 마지막 한 줄은 문서 규칙상 남김 */
function trimTrailingEmpty_(body) {
  const T = DocumentApp.ElementType;
  const empty = function (el) {
    if (el.getType() !== T.PARAGRAPH) return false;
    const p = el.asParagraph();
    if (p.getText().replace(/\s/g, '') !== '') return false;
    for (let i = 0; i < p.getNumChildren(); i++) if (p.getChild(i).getType() !== T.TEXT) return false;   // 그림·쪽 나눔은 남김
    return true;
  };
  for (let guard = 0; guard < 200; guard++) {
    const n = body.getNumChildren(); if (n < 2) return;
    if (!empty(body.getChild(n - 1)) || !empty(body.getChild(n - 2))) return;
    try { body.getChild(n - 2).removeFromParent(); } catch (e) { return; }
  }
}
function fixSlidesFonts_(presId) {
  try {
    const p = SlidesApp.openById(presId);
    p.getSlides().forEach(function (sl) { sl.getPageElements().forEach(fixSlideEl_); });
    p.saveAndClose();
  } catch (e) { /* 글꼴을 못 고쳐도 PDF는 만듦 */ }
}
function fixSlideEl_(pe) {
  const T = SlidesApp.PageElementType, t = pe.getPageElementType();
  try {
    if (t === T.SHAPE) fixRuns_(pe.asShape().getText());
    else if (t === T.GROUP) pe.asGroup().getChildren().forEach(fixSlideEl_);
    else if (t === T.TABLE) {
      const tb = pe.asTable();
      for (let r = 0; r < tb.getNumRows(); r++) for (let c = 0; c < tb.getNumColumns(); c++) {
        try { fixRuns_(tb.getCell(r, c).getText()); } catch (e) {}
      }
    }
  } catch (e) {}
}
function fixRuns_(tr) {
  tr.getRuns().forEach(function (run) {
    const str = run.asString();
    if (!HANGUL.test(str)) return;
    const f = run.getTextStyle().getFontFamily();
    if (f && KO_OK.test(f)) return;
    const re = /[\u3131-\u318E\uAC00-\uD7A3](?:[\s\u3131-\u318E\uAC00-\uD7A3]*[\u3131-\u318E\uAC00-\uD7A3])?/g;
    let m; while ((m = re.exec(str))) run.getRange(m.index, m.index + m[0].length).getTextStyle().setFontFamily(koFont_(f));
  });
}

/** 파일을 구글 문서/슬라이드로 바꾼 복사본 만들기 (워드·PPT → 구글 형식). folder가 있으면 그 안에 */
function convertCopy_(f, mime, name, folder) {
  const body = { name: name, mimeType: mime };
  if (folder) body.parents = [folder.getId()];
  const res = UrlFetchApp.fetch('https://www.googleapis.com/drive/v3/files/' + f.getId() + '/copy?supportsAllDrives=true', {
    method: 'post', contentType: 'application/json', muteHttpExceptions: true,
    headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() },
    payload: JSON.stringify(body)
  });
  if (res.getResponseCode() !== 200) throw new Error('파일을 구글 형식으로 바꾸지 못했습니다: ' + f.getName() + ' (' + res.getResponseCode() + ')');
  return DriveApp.getFileById(JSON.parse(res.getContentText()).id);
}

/* ---------- 주보 ---------- */
const DOC_MIME = 'application/vnd.google-apps.document';
function isDocLike_(m) { return m === DOC_MIME || /wordprocessingml|msword|opendocument\.text/.test(m); }
function isHwp_(f) { return /\.hwpx?$/i.test(f.getName()) || /hwp|haansoft|hancom/i.test(f.getMimeType()); }
/** 파워포인트(.pptx) 주보 — 구글 슬라이드로 바뀌어 올라간 것도 (화면이 .pptx로 받아 씀) */
function isPptx_(f) { return /\.pptx$/i.test(f.getName()) || f.getMimeType() === PPTX_MIME || f.getMimeType() === MimeType.GOOGLE_SLIDES; }

function bulletinFolder_(create) {
  const root = root_();
  if (!root) throw new Error('예배스튜디오 폴더가 없습니다. 홈 → [드라이브 연결] → [폴더 틀 만들기]를 눌러 주세요.');
  return sub_(root, '주보틀', create);
}
/** 문서를 구글 문서로 열기. 워드면 잠깐 바꾼 복사본(temp)을 열고, 다 쓰면 휴지통으로 */
function openDoc_(id) {
  const root = root_();
  const f = DriveApp.getFileById(id);
  if (!root || !inside_(f, root.getId())) throw new Error('예배스튜디오 폴더 밖의 파일은 읽을 수 없습니다');
  if (f.getMimeType() === DOC_MIME) return { doc: DocumentApp.openById(id), temp: null, file: f };
  if (!isDocLike_(f.getMimeType())) throw new Error('워드나 구글 문서가 아닙니다: ' + f.getName());
  const t = convertCopy_(f, DOC_MIME, '(임시) ' + f.getName(), null);
  return { doc: DocumentApp.openById(t.getId()), temp: t, file: f };
}
/** 문서의 모든 문단 (본문(표 포함) → 머리말 → 꼬리말). 읽기와 표시하기가 같은 순서를 씀 */
function paragraphs_(doc) {
  let out = doc.getBody().getParagraphs();
  [doc.getHeader(), doc.getFooter()].forEach(function (s) { if (s) out = out.concat(s.getParagraphs()); });
  return out;
}
function fieldsOf_(doc) {
  const names = [], seen = {};
  paragraphs_(doc).forEach(function (p) {
    const re = /\{\{\s*([^{}]{1,30}?)\s*\}\}/g; let m; const t = p.getText();
    while ((m = re.exec(t))) if (!seen[m[1]]) { seen[m[1]] = true; names.push(m[1]); }
  });
  return names;
}

/** 주보틀 폴더의 문서 목록 (최근 것 먼저) */
function bulletinFiles_() {
  const folder = bulletinFolder_(true), out = [];
  const it = folder.getFiles();
  while (it.hasNext()) {
    const f = it.next();
    if (BG_TPL.test(f.getName())) { out.push({ id: f.getId(), name: f.getName().replace(BG_TPL, ''), mime: 'application/json', kind: 'bg', updated: f.getLastUpdated().getTime(), url: f.getUrl() }); continue; }
    const hwp = isHwp_(f), pptx = !hwp && isPptx_(f);
    if (hwp || pptx || isDocLike_(f.getMimeType())) out.push({ id: f.getId(), name: f.getName(), mime: f.getMimeType(), kind: hwp ? 'hwp' : pptx ? 'pptx' : 'doc', updated: f.getLastUpdated().getTime(), url: f.getUrl() });
  }
  out.sort(function (a, b) { return b.updated - a.updated; });
  return { ok: true, files: out };
}
/** 틀 문서의 {{표시}} 이름들 */
function bulletinFields_(req) {
  const o = openDoc_(req.id);
  try { return { ok: true, fields: fieldsOf_(o.doc) }; }
  finally { if (o.temp) o.temp.setTrashed(true); }
}
/** 문서의 문단 글자들 (표시 도우미가 지난주·이번 주를 비교할 때) */
function docParagraphs_(req) {
  const o = openDoc_(req.id);
  try { return { ok: true, name: o.file.getName(), paragraphs: paragraphs_(o.doc).map(function (p) { return p.getText(); }) }; }
  finally { if (o.temp) o.temp.setTrashed(true); }
}
/**
 * 표시 도우미: 이번 주 주보를 복사해 '주보틀 (표시됨)' 문서를 만들고, 고른 자리를 {{이름}}으로 바꿈
 * marks: [{ p: 문단 번호, find: 바꿀 글자, name: 표시 이름 }]
 */
function markTemplate_(req) {
  const src = DriveApp.getFileById(req.id);
  const root = root_();
  if (!root || !inside_(src, root.getId())) throw new Error('예배스튜디오 폴더 밖의 파일입니다');
  const folder = bulletinFolder_(true);
  const name = '주보틀 (표시됨) ' + Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyy-MM-dd HHmm');
  const copy = src.getMimeType() === DOC_MIME ? src.makeCopy(name, folder) : convertCopy_(src, DOC_MIME, name, folder);
  const doc = DocumentApp.openById(copy.getId());
  const ps = paragraphs_(doc);
  let done = 0;
  (req.marks || []).forEach(function (m) {
    const p = ps[m.p]; if (!p || !m.find) return;
    const text = p.editAsText(), at = text.getText().indexOf(m.find);
    if (at < 0) return;
    text.deleteText(at, at + m.find.length - 1);
    text.insertText(at, '{{' + String(m.name).replace(/[{}]/g, '').slice(0, 30) + '}}');
    done++;
  });
  const fields = fieldsOf_(doc);
  doc.saveAndClose();
  return { ok: true, id: copy.getId(), name: name, url: copy.getUrl(), marked: done, fields: fields };
}
/**
 * 주보 만들기: 틀을 복사 → {{이름}} 자리에 값 → PDF를 '주보PDF/YYYY-MM-DD 주보.pdf'로 저장
 * values: [[이름, 값], ...]
 */
function makeBulletin_(req) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(req.date || '')) throw new Error('날짜 형식이 잘못되었습니다');
  const tpl = DriveApp.getFileById(req.id);
  const root = root_();
  if (!root || !inside_(tpl, root.getId())) throw new Error('예배스튜디오 폴더 밖의 파일입니다');
  const out = sub_(root, '주보PDF', true);
  const tmpName = '(임시) ' + req.date + ' 주보';
  const copy = tpl.getMimeType() === DOC_MIME ? tpl.makeCopy(tmpName, out) : convertCopy_(tpl, DOC_MIME, tmpName, out);
  try {
    const doc = DocumentApp.openById(copy.getId());
    const sections = [doc.getBody(), doc.getHeader(), doc.getFooter()].filter(function (s) { return s; });
    (req.values || []).forEach(function (kv) {
      const re = '\\{\\{\\s*' + String(kv[0]).replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s*\\}\\}';
      const val = String(kv[1] == null ? '' : kv[1]).replace(/\r/g, '').replace(/\$/g, '$$$$');
      sections.forEach(function (s) { s.replaceText(re, val); });
    });
    sections.forEach(function (s) { s.replaceText('\\{\\{[^{}]{1,30}\\}\\}', ''); });   // 채우지 않은 표시는 비움
    // PDF로 바꾸기 전에 (이 임시 사본에서만) 한글 글꼴 고치기 · 끝 빈 줄 지우기. 실패해도 PDF는 만듦
    try { sections.forEach(fixDocFonts_); } catch (e) {}
    try { padDots_(doc.getBody()); } catch (e) {}
    try { trimTrailingEmpty_(doc.getBody()); } catch (e) {}
    let warn = '';
    try { if (doc.getTabs && doc.getTabs().length > 1) warn = '주보 틀이 탭이 여러 개인 문서입니다. 표시는 첫 탭에만 채워지고, PDF에는 모든 탭이 들어갑니다. 탭 하나짜리 문서로 만들어 주세요.'; } catch (e) {}
    doc.saveAndClose();
    const name = req.date + ' 주보.pdf';
    const pdf = copy.getAs(MimeType.PDF).setName(name);
    const old = out.getFilesByName(name); while (old.hasNext()) old.next().setTrashed(true);
    const file = out.createFile(pdf);
    const bytes = pdf.getBytes();
    return { ok: true, name: name, url: file.getUrl(), id: file.getId(), warn: warn, base64: bytes.length < 20 * 1024 * 1024 ? Utilities.base64Encode(bytes) : '' };
  } finally { copy.setTrashed(true); }
}

/* ---------- 한글(hwp·hwpx) 주보: 채우기·그리기는 화면(브라우저)이 하고, 여기서는 저장만 ---------- */
function hwpExt_(name) { return /\.pptx$/i.test(name || '') || name === 'pptx' ? '.pptx' : /\.hwpx$/i.test(name || '') ? '.hwpx' : '.hwp'; }
/** 표시 도우미가 만든 한글 틀을 '주보틀/주보틀 (표시됨) 날짜.hwp'로 저장 */
function saveHwpTemplate_(req) {
  const folder = bulletinFolder_(true);
  const name = '주보틀 (표시됨) ' + Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyy-MM-dd HHmm') + hwpExt_(req.ext);
  const file = folder.createFile(Utilities.newBlob(Utilities.base64Decode(req.base64), 'application/octet-stream', name));
  return { ok: true, id: file.getId(), name: name, url: file.getUrl() };
}
/** 화면이 만든 주보 PDF(+한글 파일)를 '주보PDF/YYYY-MM-DD 주보.pdf'(.hwp)로 저장 (같은 이름이면 새 것으로) */
function saveBulletinFiles_(req) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(req.date || '')) throw new Error('날짜 형식이 잘못되었습니다');
  const root = root_(); if (!root) throw new Error('예배스튜디오 폴더가 없습니다');
  const out = sub_(root, '주보PDF', true);
  const put = function (name, b64, mime) {
    const old = out.getFilesByName(name); while (old.hasNext()) old.next().setTrashed(true);
    return out.createFile(Utilities.newBlob(Utilities.base64Decode(b64), mime, name));
  };
  const pdf = put(req.date + ' 주보.pdf', req.pdf, MimeType.PDF);
  let hwpUrl = '';
  if (req.hwp) hwpUrl = put(req.date + ' 주보' + hwpExt_(req.ext), req.hwp, 'application/octet-stream').getUrl();
  return { ok: true, name: pdf.getName(), url: pdf.getUrl(), id: pdf.getId(), hwpUrl: hwpUrl };
}


/* ---------- 구글로 바꿔 그리는 주보 (파워포인트 → 구글 슬라이드, 워드 → 구글 문서) ----------
 * 원래 파일은 그대로 두고 '주보틀/구글변환' 폴더에 구글 사본을 만들어 씀.
 * 구글에 없는 글꼴은 가장 비슷한 구글 글꼴로 한 번 바꿔 둠 (교회가 구글 슬라이드·문서 앱에서 직접 더 고쳐도 됨).
 * 매주 고친 글은 사본의 복사본에 넣어 PDF로 내보냄 → 사본 자체는 깨끗하게 남음 */
const GFONT = [
  [/궁서|서예|청자|옛체/i, 'Song Myung'], [/붓|brush|흘림|캘리|calli/i, 'Nanum Brush Script'],
  [/펜|pen|손글씨|필기|hand|script|엽서/i, 'Nanum Pen Script'], [/둥근|둥글|round|주아|jua/i, 'Jua'],
  [/헤드라인|headline|견고딕|견출|black|heavy|굵은|태고딕|tvN|메이플|도현/i, 'Black Han Sans'],
  [/명조|myeong|myung|바탕|batang|serif|신명|순명|함초롬바탕|HCR Batang/i, 'Noto Serif KR'],
  [/장체|condensed|narrow|좁은/i, 'Nanum Gothic'],
];
function gFont_(name) {
  for (let i = 0; i < GFONT.length; i++) if (GFONT[i][0].test(name || '')) return GFONT[i][1];
  return 'Noto Sans KR';
}
function gFolder_() { return sub_(bulletinFolder_(true), '구글변환', true); }
function gSrc_(id) {
  const root = root_(), f = DriveApp.getFileById(id);
  if (!root || !inside_(f, root.getId())) throw new Error('예배스튜디오 폴더 밖의 파일입니다');
  return f;
}
/** 원래 주보 → 구글 사본 { gid, url, kind, fonts, pdf } (fresh: 새로 만들기) */
function gConvert_(req) {
  const f = gSrc_(req.id), mime = f.getMimeType();
  const slides = isPptx_(f), docLike = !slides && isDocLike_(mime);
  if (!slides && !docLike) throw new Error('파워포인트나 워드 주보만 구글로 바꿀 수 있습니다');
  const target = slides ? MimeType.GOOGLE_SLIDES : DOC_MIME;
  let g = null, fonts = [];
  if (mime === target) g = f;   // 이미 구글 슬라이드·문서
  else {
    const folder = gFolder_(), tag = 'src:' + f.getId() + ':' + f.getLastUpdated().getTime();
    const it = folder.getFiles();
    while (it.hasNext()) { const x = it.next(); if (x.getDescription() === tag && !x.isTrashed()) { if (req.fresh) x.setTrashed(true); else g = x; } }
    if (!g) {
      g = convertCopy_(f, target, '(구글) ' + f.getName().replace(/\.(pptx?|docx?|odt|odp)$/i, ''), folder);
      g.setDescription(tag);
      fonts = slides ? gSlidesFonts_(g.getId()) : gDocFonts_(g.getId());
      PropertiesService.getScriptProperties().setProperty('GF_' + g.getId(), JSON.stringify(fonts).slice(0, 8000));
    }
  }
  if (!fonts.length) { try { fonts = JSON.parse(PropertiesService.getScriptProperties().getProperty('GF_' + g.getId()) || '[]'); } catch (e) { fonts = []; } }
  const pdf = g.getAs(MimeType.PDF).getBytes();
  return { ok: true, gid: g.getId(), url: g.getUrl(), kind: slides ? 'slides' : 'doc', fonts: fonts, pdf: Utilities.base64Encode(pdf) };
}
/** 구글에 없는 글꼴 → 비슷한 구글 글꼴 (사본에 영구히). 돌려줌: [[원래, 바꾼 것], ...] */
function gSlidesFonts_(presId) {
  const seen = {};
  try {
    const p = SlidesApp.openById(presId);
    const fix = function (tr) {
      tr.getRuns().forEach(function (run) {
        if (!HANGUL.test(run.asString())) return;
        const st = run.getTextStyle(), f = st.getFontFamily();
        if (!f || KO_OK.test(f)) return;
        const to = gFont_(f); seen[f] = to; st.setFontFamily(to);
      });
    };
    const walk = function (pe) {
      const T = SlidesApp.PageElementType, t = pe.getPageElementType();
      try {
        if (t === T.SHAPE) fix(pe.asShape().getText());
        else if (t === T.GROUP) pe.asGroup().getChildren().forEach(walk);
        else if (t === T.TABLE) { const tb = pe.asTable(); for (let r = 0; r < tb.getNumRows(); r++) for (let c = 0; c < tb.getNumColumns(); c++) { try { fix(tb.getCell(r, c).getText()); } catch (e) {} } }
      } catch (e) {}
    };
    p.getSlides().forEach(function (sl) { sl.getPageElements().forEach(walk); });
    p.saveAndClose();
  } catch (e) {}
  return Object.keys(seen).map(function (k) { return [k, seen[k]]; });
}
function gDocFonts_(docId) {
  const seen = {};
  try {
    const doc = DocumentApp.openById(docId), T = DocumentApp.ElementType;
    const walk = function (el) {
      if (el.getType() === T.TEXT) {
        const tx = el.asText(), text = tx.getText(), idx = tx.getTextAttributeIndices();
        for (let i = 0; i < idx.length; i++) {
          const a = idx[i], b = (i + 1 < idx.length ? idx[i + 1] : text.length) - 1;
          if (b < a || !HANGUL.test(text.substring(a, b + 1))) continue;
          const f = tx.getFontFamily(a);
          if (!f || KO_OK.test(f)) continue;
          const to = gFont_(f); seen[f] = to; tx.setFontFamily(a, b, to);
        }
        return;
      }
      if (typeof el.getNumChildren === 'function') for (let i = 0; i < el.getNumChildren(); i++) walk(el.getChild(i));
    };
    [doc.getBody(), doc.getHeader(), doc.getFooter()].forEach(function (s) { if (s) walk(s); });
    doc.saveAndClose();
  } catch (e) {}
  return Object.keys(seen).map(function (k) { return [k, seen[k]]; });
}
/** 고친 글 찾기 틀: 글자 사이 띄어쓰기는 있어도 없어도 (PDF 글에서 띄어쓰기가 달라지므로) */
function gPattern_(t) {
  const cs = String(t || '').replace(/\s+/g, '').split('');
  return cs.map(function (c) { return c.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }).join('\\s*');
}
/** 구글 문서에 고친 글 넣기 → 못 찾은 것들 */
function gDocApply_(doc, edits) {
  const missed = [], secs = [doc.getBody(), doc.getHeader(), doc.getFooter()].filter(function (s) { return s; });
  edits.forEach(function (e) {
    if (!e.t || e.t === e.v) return;
    const pat = gPattern_(e.t), hits = [];
    secs.forEach(function (s) { let r = s.findText(pat); while (r) { hits.push(r); r = s.findText(pat, r); } });
    const h = hits[Math.min(e.n || 0, hits.length - 1)];
    if (!h) { missed.push(e.t); return; }
    const tx = h.getElement().asText(), a = h.getStartOffset(), b = h.getEndOffsetInclusive();
    const attrs = tx.getAttributes(a);
    tx.deleteText(a, b);
    if (e.v) { tx.insertText(a, e.v); try { tx.setAttributes(a, a + e.v.length - 1, attrs); } catch (er) {} }
  });
  return missed;
}
/** 구글 슬라이드에 고친 글 넣기 (같은 글이 여러 곳이면 쪽·위→아래·왼→오른 차례로 n번째) */
function gSlidesApply_(pres, edits) {
  const missed = [];
  const boxes = [];
  pres.getSlides().forEach(function (sl, si) {
    const walk = function (pe) {
      const T = SlidesApp.PageElementType, t = pe.getPageElementType();
      try {
        if (t === T.SHAPE) boxes.push({ si: si, y: pe.getTop(), x: pe.getLeft(), tr: pe.asShape().getText() });
        else if (t === T.GROUP) pe.asGroup().getChildren().forEach(walk);
        else if (t === T.TABLE) { const tb = pe.asTable(); for (let r = 0; r < tb.getNumRows(); r++) for (let c = 0; c < tb.getNumColumns(); c++) { try { boxes.push({ si: si, y: pe.getTop() + r, x: pe.getLeft() + c, tr: tb.getCell(r, c).getText() }); } catch (e) {} } }
      } catch (e) {}
    };
    sl.getPageElements().forEach(walk);
  });
  boxes.sort(function (a, b) { return a.si - b.si || a.y - b.y || a.x - b.x; });
  edits.forEach(function (e) {
    if (!e.t || e.t === e.v) return;
    const pat = gPattern_(e.t), hits = [];
    boxes.forEach(function (b) { try { b.tr.find(pat).forEach(function (r) { hits.push(r); }); } catch (er) {} });
    const r = hits[Math.min(e.n || 0, hits.length - 1)];
    if (!r) { missed.push(e.t); return; }
    const st = r.getRange(0, 1).getTextStyle();
    const keep = { f: st.getFontFamily(), s: st.getFontSize(), b: st.isBold(), i: st.isItalic(), c: null };
    try { keep.c = st.getForegroundColor() && st.getForegroundColor().asRgbColor().asHexString(); } catch (er) {}
    const nr = r.setText(e.v || '');
    if (e.v) try {
      const ns = nr.getTextStyle();
      if (keep.f) ns.setFontFamily(keep.f); if (keep.s) ns.setFontSize(keep.s); ns.setBold(!!keep.b); ns.setItalic(!!keep.i); if (keep.c) ns.setForegroundColor(keep.c);
    } catch (er) {}
  });
  return missed;
}
/** 구글 사본의 복사본에 고친 글을 넣고 PDF로 { pdf, missed, copy(남길 때) } */
function gRender_(gid, edits, keepName, keepFolder) {
  const g = gSrc_(gid), slides = g.getMimeType() === MimeType.GOOGLE_SLIDES;
  const tmp = g.makeCopy(keepName || '(임시) ' + g.getName(), keepFolder || gFolder_());
  let ok = false;
  try {
    let missed;
    if (slides) { const p = SlidesApp.openById(tmp.getId()); missed = gSlidesApply_(p, edits || []); p.saveAndClose(); }
    else { const d = DocumentApp.openById(tmp.getId()); missed = gDocApply_(d, edits || []); d.saveAndClose(); }
    const pdf = tmp.getAs(MimeType.PDF);
    ok = !!keepName;
    return { pdf: pdf, missed: missed, copy: keepName ? tmp : null };
  } finally { if (!ok) tmp.setTrashed(true); }
}
function gEdit_(req) {
  const r = gRender_(req.gid, req.edits);
  return { ok: true, pdf: Utilities.base64Encode(r.pdf.getBytes()), missed: r.missed };
}
/** 주보 만들기: PDF를 '주보PDF/날짜 주보.pdf'로, 고친 구글 사본을 '주보PDF/날짜 주보 (구글)'로 (다음 주는 이것에서 시작) */
function gMake_(req) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(req.date || '')) throw new Error('날짜 형식이 잘못되었습니다');
  const root = root_(), out = sub_(root, '주보PDF', true), gname = req.date + ' 주보 (구글)';
  const old = out.getFilesByName(gname); while (old.hasNext()) old.next().setTrashed(true);
  const r = gRender_(req.gid, req.edits, gname, out);
  const name = req.date + ' 주보.pdf';
  const o2 = out.getFilesByName(name); while (o2.hasNext()) o2.next().setTrashed(true);
  const file = out.createFile(r.pdf.setName(name)), bytes = file.getBlob().getBytes();
  return { ok: true, name: name, url: file.getUrl(), id: file.getId(), gid: r.copy.getId(), gUrl: r.copy.getUrl(), missed: r.missed,
    base64: bytes.length < 20 * 1024 * 1024 ? Utilities.base64Encode(bytes) : '' };
}

/* ---------- 주보 글꼴 (하고 싶은 교회만) ---------- */
const FONT_EXT = /\.(ttf|otf|woff2?|ttc)$/i;
function fontFolder_() { const root = root_(); if (!root) throw new Error('예배스튜디오 폴더가 없습니다'); return sub_(root, '주보글꼴', true); }
function fonts_() {
  const out = [];
  walk_(fontFolder_(), function (f) { if (FONT_EXT.test(f.getName())) out.push({ id: f.getId(), name: f.getName(), size: f.getSize(), updated: f.getLastUpdated().getTime() }); });
  return { ok: true, files: out };
}
/** 핸드폰·컴퓨터에서 고른 글꼴 파일을 '주보글꼴'에 저장 (같은 이름이면 새 것으로) */
function saveFont_(req) {
  const name = String(req.name || '').replace(/[\\/:*?"<>|]/g, '').slice(0, 120);
  if (!FONT_EXT.test(name)) throw new Error('글꼴 파일(.ttf·.otf·.woff)만 올릴 수 있습니다');
  const bytes = Utilities.base64Decode(String(req.base64 || ''));
  if (!bytes.length) throw new Error('파일 내용이 비어 있습니다');
  if (bytes.length > MAX_BYTES) throw new Error('파일이 30MB를 넘습니다');
  const folder = fontFolder_(), old = folder.getFilesByName(name);
  while (old.hasNext()) old.next().setTrashed(true);
  const f = folder.createFile(Utilities.newBlob(bytes, 'application/octet-stream', name));
  return { ok: true, id: f.getId(), name: name };
}

/* ---------- 배경 방식 주보: 공란 주보 PDF를 그대로 깔고 바뀌는 글만 얹음 ----------
 * 기입본·공란본 PDF는 '주보틀/배경' 폴더에, 틀(항목 자리·글꼴 등)은 '주보틀/이름.주보배경.json'에 (주보 목록에 'bg'로 보임) */
const BG_TPL = /\.주보배경\.json$/;
function bgPut_(req) {
  const tpl = req.kind === 'tpl';
  const name = String(req.name || '').replace(/[\\/:*?"<>|]/g, '').slice(0, 100);
  if (!name) throw new Error('이름이 없습니다');
  const bytes = Utilities.base64Decode(String(req.base64 || ''));
  if (!bytes.length) throw new Error('파일 내용이 비어 있습니다');
  if (bytes.length > MAX_BYTES) throw new Error('파일이 30MB를 넘습니다');
  const folder = tpl ? bulletinFolder_(true) : sub_(bulletinFolder_(true), '배경', true);
  const full = tpl ? name + '.주보배경.json' : (/\.pdf$/i.test(name) ? name : name + '.pdf');
  const blob = Utilities.newBlob(bytes, tpl ? 'application/json' : MimeType.PDF, full);
  const old = folder.getFilesByName(full);
  while (old.hasNext()) old.next().setTrashed(true);
  const f = folder.createFile(blob);
  return { ok: true, id: f.getId(), name: full };
}

/* ---------- 주보 설정 기억 (어느 방법으로 그릴지, 점검 결과). 데이터베이스 규칙을 바꾸지 않으려고 스크립트 속성에 ---------- */
function prefs_(req) {
  const props = PropertiesService.getScriptProperties();
  if (req.set) {
    const s = JSON.stringify(req.set);
    if (s.length > 8500) throw new Error('설정이 너무 큽니다');
    props.setProperty('BULLETIN_PREFS', s);
  }
  let v = {}; try { v = JSON.parse(props.getProperty('BULLETIN_PREFS') || '{}'); } catch (e) { v = {}; }
  return { ok: true, prefs: v };
}

/** 콘티 PDF를 '콘티PDF/YYYY-MM-DD 콘티.pdf'로 저장 (같은 이름이면 새 내용으로 바꿈) */
function saveConti_(req) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(req.date || '')) throw new Error('날짜 형식이 잘못되었습니다');
  const root = root_();
  if (!root) throw new Error('예배스튜디오 폴더가 없습니다');
  const folder = sub_(root, '콘티PDF', true);
  const name = req.date + ' 콘티.pdf';
  const blob = Utilities.newBlob(Utilities.base64Decode(req.base64), MimeType.PDF, name);
  const old = folder.getFilesByName(name);
  while (old.hasNext()) old.next().setTrashed(true);
  const file = folder.createFile(blob);
  return { ok: true, name: name, url: file.getUrl() };
}

/** 인쇄용: 주보PDF·콘티PDF 폴더의 그 날짜 PDF를 base64로 */
function pdf_(req) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(req.date || '')) throw new Error('날짜 형식이 잘못되었습니다');
  const root = root_(); if (!root) throw new Error('예배스튜디오 폴더가 없습니다');
  const kinds = { bulletin: ['주보PDF', ' 주보.pdf', '주보'], conti: ['콘티PDF', ' 콘티.pdf', '콘티'] };
  const k = kinds[req.kind]; if (!k) throw new Error('알 수 없는 종류: ' + req.kind);
  const folder = sub_(root, k[0], false);
  const it = folder ? folder.getFilesByName(req.date + k[1]) : null;
  if (!it || !it.hasNext()) throw new Error(req.date + ' ' + k[2] + ' PDF가 아직 없습니다. 먼저 ' + k[2] + ' 화면에서 만들어 주세요.');
  const f = it.next(), bytes = f.getBlob().getBytes();
  if (bytes.length > MAX_BYTES) throw new Error('PDF가 30MB를 넘습니다');
  return { ok: true, name: f.getName(), url: f.getUrl(), base64: Utilities.base64Encode(bytes) };
}

function walk_(folder, fn, dir, depth) {
  dir = dir || ''; depth = depth || 0;
  const files = folder.getFiles(); while (files.hasNext()) fn(files.next(), dir);
  if (depth >= 5) return;   // 너무 깊은 폴더는 건너뜀
  const subs = folder.getFolders();
  while (subs.hasNext()) { const s = subs.next(); walk_(s, fn, dir ? dir + '/' + s.getName() : s.getName(), depth + 1); }
}
function inside_(file, rootId) {
  const seen = {};
  const stack = [];
  const ps = file.getParents(); while (ps.hasNext()) stack.push(ps.next());
  while (stack.length) {
    const p = stack.pop(); const id = p.getId();
    if (id === rootId) return true;
    if (seen[id]) continue; seen[id] = true;
    const up = p.getParents(); while (up.hasNext()) stack.push(up.next());
  }
  return false;
}
function json_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}
