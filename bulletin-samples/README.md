# 추천 주보 견본

교회 정보 없는 일반 주보 양식 4가지입니다. 처음 주보를 설정할 때 **'추천 양식으로 시작'**을 고르면 이 중 하나를 골라 바로 쓸 수 있습니다.

크기 6가지 × 색 4가지(하늘·베이지·청록·초록)입니다. 표지 그림은 이 저장소에서 직접 그린 그림이라(`tools/bulletin-samples/art.mjs`) 저작권 걱정 없이 쓸 수 있습니다.

| 견본 | 종이 | 접기 |
|---|---|---|
| `a4-1` A4 한 장 (1면) | A4 세로 1쪽 | 접지 않음 |
| `a4-2` A4 앞뒤 (2면) | A4 세로 앞뒤 | 접지 않음 (긴 쪽으로 넘김) |
| `a3-fold4` A3 반 접기 (A4 4면) | A3 가로 앞뒤 | 짧은 쪽으로 넘겨 양면 인쇄 → 반으로 접기 |
| `b4-fold4` B4 반 접기 (B5 4면) | B4 가로 앞뒤 | 짧은 쪽으로 넘겨 양면 인쇄 → 반으로 접기 |
| `a4-fold4` A4 반 접기 (A5 4면) | A4 가로 앞뒤 | 짧은 쪽으로 넘겨 양면 인쇄 → 반으로 접기 |
| `a4-fold6` A4 3단 접기 (6면) | A4 가로 앞뒤 | 짧은 쪽으로 넘겨 양면 인쇄 → 표지가 앞에 오도록 3단 접기 |

견본 폴더(`<크기>/<색>/`)마다:

- `blank.pdf` 글자 없는 공란 배경 (선·제목·표 테두리만). 이 위에 바뀌는 글만 얹습니다.
- `filled.pdf` 견본 글을 채운 모양(첫 색 `sky`에만). `fields.json` 자리대로 얹은 결과라, 앱에서 만든 주보와 같은 모양입니다.
- `fields.json` 바뀌는 칸의 자리와 모양. 단위 pt, 쪽 왼쪽 위 기준.
  - `x, y, w, h` 칸 자리 · `page` 몇째 쪽(0부터)
  - `font` 글꼴(`js/fonts.js`의 무료 글꼴 열쇠) · `size` 글자 크기(pt) · `color` · `ls` 자간(글자 크기 배수)
  - `align` left / center / right / distribute(글자를 칸 너비에 고르게 벌림: '찬　　송')
  - `lines` 최대 줄 수 · `lh` 줄 간격(글자 크기 배수) · `valign` middle(한 줄) / top(여러 줄)
  - `minSize` 넘칠 때 이 크기까지 줄임 · `often` weekly(매주) / sometimes(가끔) / yearly(1년에 한 번)
  - `label` 칸 이름(예배 준비와 같은 이름: 날짜, 호수, 설교제목, 설교자, 본문, 대표기도, 찬송1 …) · `sample` 견본 글
  - `knock` 글 뒤에 깔 바탕색(배경의 점선을 글 폭만큼 가림) · `same` 늘 다른 칸(key)과 같은 값
  - `metrics` 글꼴마다 위(asc)·아래(desc) 높이. 글자 밑선 = 줄 위 + (줄 높이 − (asc+desc)×크기)/2 + asc×크기
- `preview.jpg` 고르는 화면용 첫 쪽 그림

글꼴은 모두 앱에 들어 있는 무료 글꼴(SIL OFL: 고딕 A1, 고운바탕, 도현, 검은고딕)이라 어느 기기에서나 같은 모양으로 나옵니다.
앱에서 불러 쓰는 법은 `js/samples.js`(`listSamples`, `loadSample`, `layoutField`, `drawPage`)를 보세요.
견본을 고치려면 `tools/bulletin-samples/templates.mjs`를 고친 뒤 `node tools/bulletin-samples/gen.mjs`로 다시 만듭니다(앱 폴더에서 `python3 -m http.server 8765` 켠 채로).
