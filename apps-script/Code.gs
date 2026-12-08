/**
 * 예배 스튜디오 라이트 · 구글 드라이브 다리 (Apps Script, 무료)
 *
 * 하는 일: 교회 구글 드라이브의 '예배스튜디오' 폴더에서 찬송가 악보·PPT, 복음송가 악보, 성시교독을 읽어
 *          예배 스튜디오에 건네 주고, 콘티 PDF를 '콘티PDF' 폴더에 저장합니다.
 *          '주보틀'의 교회 주보 문서를 복사해 {{표시}} 자리를 채운 뒤 PDF로 '주보PDF' 폴더에 저장합니다.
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
const VERSION = '2026-12-09c';
const ROOT_NAME = '예배스튜디오';
const FOLDERS = ['찬송가악보', '찬송가PPT', '복음송가악보', '성시교독', '주보틀', '주보PDF', '콘티PDF'];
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
      bulletinFiles: bulletinFiles_, bulletinFields: bulletinFields_, docParagraphs: docParagraphs_, markTemplate: markTemplate_, makeBulletin: makeBulletin_, pdf: pdf_ };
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

/** 🩺 상태: 버전, 폴더가 있는지, 파일 수 */
function health_() {
  const root = root_();
  const out = { ok: true, version: VERSION, root: !!root, rootUrl: root ? root.getUrl() : '', folders: {} };
  if (root) FOLDERS.forEach(function (n) {
    const f = sub_(root, n, false);
    let c = 0;
    if (f) { const it = f.getFiles(); while (it.hasNext() && c < 2000) { it.next(); c++; } }
    out.folders[n] = f ? c : -1;
  });
  return out;
}

/** 폴더 틀 만들기 (이미 있는 폴더는 그대로 둠) */
function setup_() {
  const root = root_() || DriveApp.getRootFolder().createFolder(ROOT_NAME);
  FOLDERS.forEach(function (n) { sub_(root, n, true); });
  return health_();
}

/** 악보·PPT·교독문 파일 목록 (이름만). 파일 이름 규칙은 예배 스튜디오가 읽음 */
function list_() {
  const root = root_();
  if (!root) throw new Error('내 드라이브에 "' + ROOT_NAME + '" 폴더가 없습니다. 홈 → [드라이브 연결] → [폴더 틀 만들기]를 눌러 주세요.');
  const out = {};
  ['찬송가악보', '찬송가PPT', '복음송가악보', '성시교독'].forEach(function (n) {
    const f = sub_(root, n, false), files = [];
    if (f) walk_(f, function (file) { files.push({ id: file.getId(), name: file.getName(), mime: file.getMimeType() }); });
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
  if (mime === MimeType.GOOGLE_SLIDES) blob = f.getAs(MimeType.PDF);
  else if (/presentation|powerpoint/.test(mime)) blob = pptToPdf_(f);
  else blob = f.getBlob();
  const bytes = blob.getBytes();
  if (bytes.length > MAX_BYTES) throw new Error('파일이 30MB를 넘습니다: ' + f.getName());
  return { ok: true, name: f.getName(), mime: blob.getContentType(), base64: Utilities.base64Encode(bytes) };
}

/** pptx → (잠깐 구글 슬라이드로 복사) → PDF → 복사본은 휴지통으로 */
function pptToPdf_(f) {
  const tmp = convertCopy_(f, 'application/vnd.google-apps.presentation', '(임시) ' + f.getName(), null);
  try { return tmp.getAs(MimeType.PDF); }
  finally { tmp.setTrashed(true); }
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
    if (isDocLike_(f.getMimeType())) out.push({ id: f.getId(), name: f.getName(), mime: f.getMimeType(), updated: f.getLastUpdated().getTime(), url: f.getUrl() });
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
    doc.saveAndClose();
    const name = req.date + ' 주보.pdf';
    const pdf = copy.getAs(MimeType.PDF).setName(name);
    const old = out.getFilesByName(name); while (old.hasNext()) old.next().setTrashed(true);
    const file = out.createFile(pdf);
    const bytes = pdf.getBytes();
    return { ok: true, name: name, url: file.getUrl(), id: file.getId(), base64: bytes.length < 20 * 1024 * 1024 ? Utilities.base64Encode(bytes) : '' };
  } finally { copy.setTrashed(true); }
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

function walk_(folder, fn) {
  const files = folder.getFiles(); while (files.hasNext()) fn(files.next());
  const subs = folder.getFolders(); while (subs.hasNext()) walk_(subs.next(), fn);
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
