# 아름다운 세상 · 우리 동네 분리배출 가이드

"이 쓰레기, 지금, 우리 동네에서 어떻게 버리지?"에 답하는 모바일 웹앱입니다.
쓰레기통 캐릭터가 등장하는 픽셀 RPG 스타일이고, 파일 하나(`index.html`)로 동작합니다.

![앱 흐름](docs/screenshots/app-flow.png)

## 주요 기능

- **지금 버릴 수 있나요?** 전국 223개 시·군·구의 배출 요일·시간을 신호등으로 안내합니다. 관리구역과 미수거일까지 반영합니다.
- **품목 판별:** 품목명을 검색하거나 사진을 찍으면 맞는 통으로 날아가는 연출과 함께 배출 방법을 알려 줍니다.
  - 사진은 기기 안에서 16×16 픽셀 아이템으로 바뀝니다.
  - 서버를 연결하면 Google Gemini가 품목과 분류를 제안합니다.
- **분해도:** 페트병, 배달 용기, 택배상자는 부품별로 나뉘어 각자 맞는 통으로 갑니다.
- **우리 동네:** OpenStreetMap 데이터로 만든 3D 도트 지도입니다. 배출 기록이 쌓이면 길 위 쓰레기가 사라지고 공원에 나무가 자랍니다.
- **대형폐기물 수수료, 공휴일 안내:** 서버 연결 시 공공데이터포털 API로 제공합니다.
- **게임 요소:** 경험치와 레벨, 분리배출 퀴즈, 떨어지는 쓰레기 분류 게임이 있습니다.

## 바로 실행하기

`index.html`을 브라우저로 열면 됩니다. 설치할 것은 없습니다.
3D 지도와 글꼴은 인터넷에서 불러오므로 온라인 상태가 필요합니다. 오프라인이면 2D 골목으로 대신 보여 줍니다.

GitHub Pages로 공개하려면 저장소 **Settings → Pages**에서 브랜치를 `main`, 폴더를 `/ (root)`로 지정하세요.

## 폴더 구조

```
index.html                 앱 전체 (전국 배출정보 데이터 포함)
server/                    서버 함수 (Cloudflare Workers) — API 키는 여기에만
  src/worker.js            /classify(사진 판별) /bulky-fees /holidays /health
  README.md                웹 화면으로 배포하고 키 넣는 방법
tools/build_rules.py       배출정보 CSV → 앱용 압축 데이터 변환
data/household_waste_rules.csv   전국생활쓰레기배출정보표준데이터 원본 (CP949)
docs/screenshots/          화면 캡처
```

## 서버 연결 (선택)

AI 사진 판별, 대형폐기물 수수료, 공휴일 안내는 서버 함수가 있어야 켜집니다.
[server/README.md](server/README.md)를 따라 Cloudflare에 배포하고, 앱의 **내 정보 → 서버 연결**에 주소를 넣으세요.

> **API 키는 절대 이 저장소에 올리지 마세요.** 키는 Cloudflare의 Secret에만 넣습니다.
> `.dev.vars`, `.env` 파일은 `.gitignore`로 제외되어 있습니다.

## 배출정보 데이터 갱신

공공데이터포털에서 최신 CSV를 받아 `data/`에 넣은 뒤 실행합니다.

```
python3 tools/build_rules.py data/household_waste_rules.csv rules.json
```

만들어진 `rules.json` 내용으로 `index.html`의 `<script type="application/json" id="rulesData">` 안을 바꾸면 됩니다.

## 데이터 출처

| 데이터 | 제공 | 이용 조건 |
| --- | --- | --- |
| [전국생활쓰레기배출정보표준데이터](https://www.data.go.kr/data/15025450/standard.do) | 행정안전부 · 공공데이터포털 | 이용허락범위 제한 없음 |
| [전국대형폐기물수거수수료정보표준데이터](https://www.data.go.kr/data/15114146/standard.do) | 공공데이터포털 | 서버 연결 시 API로 조회 |
| [한국천문연구원 특일 정보](https://www.data.go.kr/data/15012690/openapi.do) | 한국천문연구원 | 서버 연결 시 API로 조회 |
| 지도 (건물·도로·녹지) | © OpenStreetMap 기여자 | ODbL, 앱 화면에 출처 표기 |
| 글꼴 [Galmuri](https://github.com/quiple/galmuri) | quiple | SIL Open Font License |
| 3D 렌더링 [three.js](https://threejs.org) | three.js authors | MIT |

## 알려진 한계

- 품목 데이터는 시제품 수준(약 15개 항목)이라, 없는 품목은 "확인 보류"로 안내합니다.
- 배출정보 원본에 없는 지역(예: 서울 도봉구)은 지역 목록에 나오지 않습니다.
- 3D 지도의 중심은 시·군·구청 위치이고, 층수 정보가 없는 건물은 높이를 추정합니다.
- 기록, 경험치, 설정은 모두 이 브라우저에만 저장됩니다.
