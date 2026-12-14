# 시험용 교회 주보

여러 교회 주보 모양으로 한 주 흐름(주보 설정 → 주보 만들기 → 예배 PPT '주보에서 채우기' → 발표자)을 돌려 보는 시험 자료입니다.
모든 교회 이름·사람 이름은 지어낸 것입니다.

- 다시 만들기: `python3 tools/test-churches/make.py` (reportlab, python-pptx, 한글 글꼴 필요)
- 시험: `cd tests/e2e && npm install && node churches.mjs` (폰 크기: `PHONE=1`, 일부만: `node churches.mjs 소망`)
- PR마다 GitHub Actions(`.github/workflows/e2e.yml`)가 돌리고, 실행 화면 Summary에 교회별 결과표가 나옵니다.

## 교회 하나 더하기
`tests/churches/<번호-이름>/`에 `filled.pdf`(평소 주보)·`blank.pdf`(공란 주보) 또는 `bulletin.pptx`, 그리고 `church.json`:

```json
{ "name": "○○교회", "kind": "pdf", "shape": "모양 설명", "room": "am",
  "expect": { "hymns": ["3", "191"], "prayer": "대표기도 맡은 분", "sermon": "설교 제목", "passage": "" },
  "expectFields": { "min": 9, "names": ["날짜", "찬송", "대표기도", "설교"] } }
```

실제 교회 주보(사람 이름·전화번호가 있음)는 저장소에 넣지 말고, 같은 모양의 폴더를 따로 두고 `WSL_LOCAL_CHURCHES=<그 폴더> node churches.mjs`로 돌립니다.
