# 추천 주보 견본

교회 정보 없는 일반 주보 양식 4가지입니다. 처음 주보를 설정할 때 **'추천 양식으로 시작'**을 고르면 이 중 하나를 골라 바로 쓸 수 있습니다.

| 견본 | 종이 | 접기 |
|---|---|---|
| `a4-1` A4 한 장 (1면) | A4 세로 1쪽 | 접지 않음 |
| `a4-2` A4 앞뒤 (2면) | A4 세로 앞뒤 | 접지 않음 (긴 쪽으로 넘김) |
| `a4-fold4` A4 반 접기 (4면) | A4 가로 앞뒤 | 짧은 쪽으로 넘겨 양면 인쇄 → 반으로 접기 |
| `a4-fold6` A4 3단 접기 (6면) | A4 가로 앞뒤 | 짧은 쪽으로 넘겨 양면 인쇄 → 표지가 앞에 오도록 3단 접기 |

견본 폴더마다:

- `blank.pdf` 글자 없는 공란 배경 (선·제목·표 테두리만). 이 위에 바뀌는 글만 얹습니다.
- `filled.pdf` 견본 글을 채운 모양. `fields.json` 자리대로 얹은 결과라, 앱에서 만든 주보와 같은 모양입니다.
- `fields.json` 바뀌는 칸의 자리와 모양. 단위 pt, 쪽 왼쪽 위 기준.
  - `x, y, w, h` 칸 자리 · `page` 몇째 쪽(0부터)
  - `font` 글꼴(`js/fonts.js`의 무료 글꼴 열쇠) · `size` 글자 크기(pt) · `color` · `ls` 자간(글자 크기 배수)
  - `align` left / center / right / distribute(글자를 칸 너비에 고르게 벌림: '찬　　송')
  - `lines` 최대 줄 수 · `lh` 줄 간격(글자 크기 배수) · `valign` middle(한 줄) / top(여러 줄)
  - `minSize` 넘칠 때 이 크기까지 줄임 · `often` weekly(매주) / sometimes(가끔) / yearly(1년에 한 번)
  - `label` 칸 이름(예배 준비와 같은 이름: 날짜, 호수, 설교제목, 설교자, 본문, 대표기도, 찬송1 …) · `sample` 견본 글
  - `metrics` 글꼴마다 위(asc)·아래(desc) 높이. 글자 밑선 = 줄 위 + (줄 높이 − (asc+desc)×크기)/2 + asc×크기
- `preview.png` 고르는 화면용 첫 쪽 그림

글꼴은 모두 앱에 들어 있는 무료 글꼴(SIL OFL: 고딕 A1, 나눔명조)이라 어느 기기에서나 같은 모양으로 나옵니다.
앱에서 불러 쓰는 법은 `js/samples.js`(`listSamples`, `loadSample`, `layoutField`, `drawPage`)를 보세요.
견본을 고치려면 `tools/bulletin-samples/templates.mjs`를 고친 뒤 `node tools/bulletin-samples/gen.mjs`로 다시 만듭니다.
