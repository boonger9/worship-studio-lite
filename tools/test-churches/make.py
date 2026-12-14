# 여러 교회 모양 시험 주보 만들기 (가상의 교회·사람 이름만 씀. 실제 교회 주보는 넣지 않음)
# python3 tools/test-churches/make.py  → tests/churches/<교회>/ (평소·공란 PDF 또는 pptx + church.json)
# 필요: reportlab, python-pptx, 한글 글꼴(기본 wqy-zenhei; FONT=경로 로 바꿈)
import json, os, sys
from reportlab.pdfgen import canvas
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.pdfbase import pdfmetrics
FONT = os.environ.get("FONT", "/usr/share/fonts/truetype/wqy/wqy-zenhei.ttc")
pdfmetrics.registerFont(TTFont("K", FONT, subfontIndex=0))
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "tests", "churches")
A4 = (595, 842); A4L = (842, 595); B4L = (1032, 729)

def save(cid, meta):
    d = os.path.join(ROOT, cid); os.makedirs(d, exist_ok=True)
    json.dump(meta, open(os.path.join(d, "church.json"), "w"), ensure_ascii=False, indent=1)
    return d

class Page:
    def __init__(s, c, H): s.c, s.H = c, H
    def t(s, x, y, txt, size=10, align="l"):
        s.c.setFont("K", size)
        {"l": s.c.drawString, "r": s.c.drawRightString, "c": s.c.drawCentredString}[align](x, s.H - y, txt)

def order_block(p, x, y, w, rows, filled, style, size=10, gap=24):
    """rows: (이름, 값, 단위, 맡은이). style: table(이름 | 값 단위 | 맡은이) · dots(이름 ····· 값 ····· 맡은이) · colon(이름 : 값 단위  맡은이)"""
    for lab, val, unit, who in rows:
        v = (val + (" " + unit if unit else "")) if filled else (unit or "")
        if style == "table":
            p.t(x, y, lab, size)
            if filled and val: p.t(x + w * 0.32, y, val, size)
            if unit: p.t(x + w * 0.32 + (len(val) * size * 0.62 if filled else size * 1.8) + 3, y, unit, size)
            if who and (filled or who in ("다같이", "인도자", "회중")): p.t(x + w, y, who, size, "r")
        elif style == "dots":
            p.t(x, y, lab, size); p.t(x + w * 0.24, y, "·" * 14, size)
            if filled and val: p.t(x + w * 0.5, y, val + (" " + unit if unit else ""), size, "c")
            elif unit: p.t(x + w * 0.5 + size * 1.5, y, unit, size, "c")
            p.t(x + w * 0.62, y, "·" * 10, size)
            if who and (filled or who in ("다같이", "인도자", "회중")): p.t(x + w, y, who, size, "r")
        else:  # colon
            p.t(x, y, lab, size); p.t(x + w * 0.22, y, ":", size)
            if filled and val: p.t(x + w * 0.26, y, val + (" " + unit if unit else ""), size)
            elif unit: p.t(x + w * 0.26 + size * 2.5, y, unit, size)
            if who and (filled or who in ("다같이", "인도자", "회중")): p.t(x + w, y, who, size, "r")
        y += gap
    return y

def expect_of(rows):
    hy = [r[1] for r in rows if ("찬송" in r[0].replace(" ", "") or "폐회송" in r[0].replace(" ", "")) and r[1]]
    pr = [r[3] or r[1] for r in rows if "기도" in r[0].replace(" ", "") and "봉헌" not in r[0] and (r[3] or r[1])][:1]
    se = [r[1] for r in rows if r[0].replace(" ", "") in ("설교", "말씀", "말씀선포") and r[1]][:1]
    ps = [r[1] for r in rows if r[0].replace(" ", "") in ("성경봉독", "본문", "성경") and r[1]][:1]
    return {"hymns": hy, "prayer": pr[0] if pr else "", "sermon": se[0] if se else "", "passage": ps[0] if ps else ""}

def pdf_church(cid, name, size, pages, meta):
    d = save(cid, {"name": name, "kind": "pdf", **meta})
    for filled in (True, False):
        c = canvas.Canvas(os.path.join(d, "filled.pdf" if filled else "blank.pdf"), pagesize=size)
        for draw in pages:
            p = Page(c, size[1]); draw(p, filled); c.showPage()
        c.save()

# ---------- 1. 은혜교회: 가로 A4 2쪽, 3단(소식 | 표지 | 순서), '이름 | 값 단위 | 맡은이' 표 ----------
R1 = [("묵도", "", "", "다같이"), ("* 찬송", "370", "장", "다같이"), ("* 신앙고백", "사도신경", "", "다같이"), ("찬송", "191", "장", "다같이"),
      ("대표기도", "", "", "조은혜 집사"), ("성경봉독", "마가복음 4:1-9", "", "인도자"), ("설교", "씨 뿌리는 비유", "", "김은혜 목사"),
      ("찬송/봉헌", "321", "장", "다같이"), ("* 폐회찬송", "171", "장", "다같이"), ("* 축도", "", "", "김은혜 목사")]
def g1(p, f):
    p.t(40, 60, "은혜교회 소식", 12); p.t(40, 90, "■ 처음 오신 분들을 환영합니다.", 8)
    if f: p.t(40, 120, "1. 성탄 축하 발표회가 24일 저녁 7시에 있습니다.", 8); p.t(40, 134, "2. 송구영신 예배는 31일 밤 11시입니다.", 8)
    p.t(375, 130, "은혜교회", 18, "c"); p.t(375, 470, "담임목사 김은혜", 9, "c")
    p.t(600, 40, "제 33권 " + ("50" if f else "  ") + "호   2026. " + ("12. 13." if f else "  .   ."), 9)
    p.t(600, 80, "주일 오전예배  AM 11:00", 12)
    order_block(p, 600, 112, 215, R1, f, "table", 10, 26)
def g1b(p, f):
    p.t(470, 60, "다음 주 섬김", 11); p.t(470, 90, "안내", 8); p.t(540, 90, "기도", 8)
    if f: p.t(470, 110, "김안내", 8); p.t(540, 110, "박기도 집사", 8)
    p.t(40, 60, "수요예배  PM 8:00", 9)
pdf_church("01-eunhye-a4l-3col-table", "은혜교회", A4L, [g1, g1b], {"shape": "가로 A4 2쪽 · 3단 · 이름|값 표", "room": "am", "expect": expect_of(R1)})

# ---------- 2. 빛교회: 세로 A4 1쪽, 점선(이름 ····· 값 ····· 맡은이) ----------
R2 = [("예배로 부름", "", "", "인도자"), ("찬    송", "21", "장", "다같이"), ("성시교독", "23", "번", "다같이"), ("신앙고백", "사도신경", "", "다같이"),
      ("찬    송", "286", "장", "다같이"), ("기    도", "", "", "김믿음 장로"), ("성경봉독", "시편 23:1-6", "", "인도자"),
      ("말    씀", "선한 목자", "", "박목자 목사"), ("찬    송", "438", "장", "다같이"), ("봉    헌", "", "", "다같이"), ("축    도", "", "", "박목자 목사")]
def g2(p, f):
    p.t(297, 60, "빛 교 회   주 보", 20, "c"); p.t(297, 86, "2026년 12월 " + ("13" if f else "  ") + "일 · 제 " + ("812" if f else "   ") + "호", 10, "c")
    p.t(60, 130, "주일 낮 예배 (오전 11시)", 13)
    y = order_block(p, 70, 160, 455, R2, f, "dots", 11, 25)
    p.t(60, y + 20, "교회 소식", 13)
    if f: p.t(70, y + 46, "1. 다음 주일은 성탄 감사 예배로 드립니다.", 10); p.t(70, y + 64, "2. 연말 감사헌금은 사무실로 내 주세요.", 10)
pdf_church("02-bit-a4p-1page-dots", "빛교회", A4, [g2], {"shape": "세로 A4 1쪽 · 점선 줄", "room": "am", "expect": expect_of(R2)})

# ---------- 3. 소금교회: 가로 A4 2쪽 반 접기(4면), 오전·오후 두 예배, '이름 : 값' ----------
R3a = [("찬송", "9", "장", "다같이"), ("교독", "5", "번", "다같이"), ("대표기도", "", "", "이성실 권사"), ("본문", "마태복음 5:13-16", "", "인도자"),
       ("설교", "세상의 소금", "", "최소금 목사"), ("찬송", "515", "장", "다같이"), ("축도", "", "", "최소금 목사")]
R3p = [("찬송", "300", "장", "다같이"), ("기도", "", "", "정기도 집사"), ("본문", "요한일서 4:7-12", "", "인도자"), ("설교", "서로 사랑하라", "", "최소금 목사"), ("찬송", "220", "장", "다같이")]
def g3a(p, f):
    p.t(40, 60, "교회 소식", 13)
    if f: p.t(40, 90, "• 김장 나눔이 토요일 오전 10시에 있습니다.", 9)
    p.t(631, 200, "소금교회", 26, "c"); p.t(631, 240, "2026. 12. " + ("13" if f else "  "), 11, "c")
def g3b(p, f):
    p.t(40, 60, "주일 오전 예배 11:00", 13); order_block(p, 50, 95, 320, R3a, f, "colon", 11, 26)
    p.t(461, 60, "주일 오후 예배 2:00", 13); order_block(p, 471, 95, 320, R3p, f, "colon", 11, 26)
pdf_church("03-sogeum-a4l-fold4-two-services", "소금교회", A4L, [g3a, g3b], {"shape": "가로 A4 2쪽 반 접기 · 오전·오후 두 예배 · 이름 : 값", "room": "am", "expect": expect_of(R3a), "expectPm": expect_of(R3p)})

# ---------- 4. 사랑교회: 가로 B4 2쪽 3단 접기(6면), 순서는 둘째 쪽 가운데 단 ----------
R4 = [("묵    상", "", "", "다같이"), ("찬    송", "64", "장", "다같이"), ("교    독", "30", "번", "인도자"), ("기    도", "", "", "한사랑 집사"),
      ("성경봉독", "고린도전서 13:1-7", "", "인도자"), ("설    교", "사랑의 길", "", "윤사랑 목사"), ("찬    송", "220", "장", "다같이"), ("축    도", "", "", "윤사랑 목사")]
def g4a(p, f):
    p.t(860, 300, "사랑교회", 24, "c"); p.t(516, 60, "섬기는 이", 12)
    if f: p.t(40, 60, "기도 제목: 성탄 행사를 위해", 10)
def g4b(p, f):
    p.t(40, 60, "교회 소식", 12)
    if f: p.t(40, 90, "1. 성탄 칸타타 연습 토요일 3시", 10)
    p.t(370, 60, "주일 낮 예배", 14); p.t(370, 80, "2026년 12월 " + ("13" if f else "  ") + "일", 10)
    order_block(p, 370, 115, 290, R4, f, "table", 11, 28)
    p.t(720, 60, "다음 주 예배 위원", 12)
pdf_church("04-sarang-b4l-fold6-mid", "사랑교회", B4L, [g4a, g4b], {"shape": "가로 B4 2쪽 3단 접기 · 순서는 안쪽 가운데", "room": "am", "expect": expect_of(R4)})

# ---------- 7. 소망교회: 공란 PDF를 덜 비운 교회 (호수·첫 찬송만 지우고 나머지 값은 그대로 남음) ----------
R7 = [("묵도", "", "", "다같이"), ("❋ 찬송", "3", "장", ""), ("❋ 신앙고백", "사도신경", "", ""), ("찬송", "191", "장", ""), ("교회소식", "", "", "인도자"),
      ("대표기도", "", "", "조기도 집사"), ("설교", "더 큰 은혜를 위하여", "", "정소망 목사"), ("찬송/봉헌", "321", "장", ""), ("❋ 폐회송", "171", "장", ""), ("❋ 축도", "", "", "정소망 목사")]
def g7(p, f):
    p.t(40, 60, "소망교회 소식 & 이야기", 12)
    p.t(40, 100, "1. 성탄축하 발표회가 12월 20일 오후 2시에 있습니다.", 8); p.t(40, 114, "2. 성례식이 12월 27일(주일)에 있습니다.", 8)
    p.t(375, 300, "소망교회", 18, "c")
    p.t(790, 34, ("33권 50호" if f else "    권    호"), 9, "r"); p.t(790, 50, "2026. 12. 13", 11, "r")
    p.t(560, 90, "주일 오전예배 AM 11:00", 11)
    rows = [(a, b if (f or a != "❋ 찬송") else "", c, d) for a, b, c, d in R7]   # 공란본: 첫 찬송 장수만 비움
    order_block(p, 560, 130, 250, rows, True, "table", 10, 30)
pdf_church("07-somang-leftover-blank", "소망교회", A4L, [g7], {"shape": "가로 A4 · 공란 PDF에 값이 거의 그대로 남음", "room": "am", "expect": expect_of(R7),
  "expectFields": {"min": 9, "names": ["날짜", "찬송", "대표기도", "설교"]}})

# ---------- 5·6. 파워포인트 주보 ----------
from pptx import Presentation
from pptx.util import Pt, Emu
def pptx_church(cid, name, size, slides, meta):
    d = save(cid, {"name": name, "kind": "pptx", **meta})
    pr = Presentation(); pr.slide_width, pr.slide_height = Emu(int(size[0] * 12700)), Emu(int(size[1] * 12700))
    for build in slides:
        s = pr.slides.add_slide(pr.slide_layouts[6]); build(s)
    pr.save(os.path.join(d, "bulletin.pptx"))
def box(s, x, y, w, h, lines, size=12):
    tb = s.shapes.add_textbox(Emu(int(x * 12700)), Emu(int(y * 12700)), Emu(int(w * 12700)), Emu(int(h * 12700))); tf = tb.text_frame; tf.word_wrap = True
    for i, l in enumerate(lines):
        para = tf.paragraphs[0] if i == 0 else tf.add_paragraph(); r = para.add_run(); r.text = l; r.font.size = Pt(size); r.font.name = "맑은 고딕"
R5 = [("찬송", "40", "장", "다같이"), ("기도", "", "", "오기도 장로"), ("본문", "로마서 8:28-30", "", "인도자"), ("설교", "합력하여 선을", "", "강선함 목사"), ("찬송", "384", "장", "다같이"), ("축도", "", "", "강선함 목사")]
line5 = lambda r: f"{r[0]}  ·········  {r[1]}{r[2]}  ·········  {r[3]}".replace("  ·········    ·········", "  ·········")
pptx_church("05-sinmang-pptx-a4l-2col", "신망교회", A4L,
    [lambda s: (box(s, 40, 40, 360, 500, ["주일 낮 예배 (오전 11시)", ""] + [line5(r) for r in R5], 13), box(s, 440, 40, 360, 500, ["신망교회", "2026년 12월 13일", "", "교회 소식", "1. 연말 감사 예배가 있습니다."], 13))],
    {"shape": "파워포인트 · 가로 A4 1장 · 두 글상자", "room": "am", "expect": expect_of(R5)})
R6 = [("예배의 부름", "", "", "인도자"), ("찬송", "94", "장", "다같이"), ("성시교독", "75", "번", "다같이"), ("대표기도", "", "", "서믿음 장로"),
      ("성경봉독", "빌립보서 4:4-7", "", "인도자"), ("설교", "항상 기뻐하라", "", "문기쁨 목사"), ("찬송", "425", "장", "다같이"), ("축도", "", "", "문기쁨 목사")]
def p6b(s):
    box(s, 30, 30, 360, 40, ["주일 오전 예배"], 16)
    rows, cols = len(R6), 3
    tbl = s.shapes.add_table(rows, cols, Emu(30 * 12700), Emu(80 * 12700), Emu(360 * 12700), Emu(rows * 30 * 12700)).table
    for i, r in enumerate(R6):
        for j, v in enumerate([r[0], r[1] + r[2], r[3]]):
            cell = tbl.cell(i, j); cell.text = v
            if v: cell.text_frame.paragraphs[0].runs[0].font.size = Pt(11)
pptx_church("06-gippeum-pptx-a5p-2slide-table", "기쁨교회", (420, 595),
    [lambda s: box(s, 30, 200, 360, 200, ["기쁨교회", "2026. 12. 13.", "제 1203호"], 22), p6b],
    {"shape": "파워포인트 · 세로 A5 2장 · 순서를 표로", "room": "am", "expect": expect_of(R6)})
print("만듦:", sorted(os.listdir(ROOT)))
