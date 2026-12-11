# 아름다운 세상 · 서버 함수 (웹 화면으로 만들기)

프로그램 설치 없이 브라우저만으로 만듭니다. 30분 정도 걸려요.
API 키는 이 서버에만 넣고, 앱 HTML이나 채팅에는 넣지 않습니다.

## 1. 준비물 (키 2개)

| 이름 | 어디서 | 용도 |
| --- | --- | --- |
| Gemini API 키 | [Google AI Studio](https://aistudio.google.com) → Get API key → Create API key | 사진 판별 |
| 공공데이터포털 일반 인증키 | data.go.kr → 마이페이지 → 개발계정 | 대형폐기물 수수료, 공휴일 |

공공데이터포털에서는 **전국대형폐기물수거수수료정보표준데이터**와 **한국천문연구원 특일 정보** 두 API가 모두 "활용신청 승인" 상태여야 합니다.

## 2. 서버 함수 만들기 (Cloudflare)

1. [dash.cloudflare.com](https://dash.cloudflare.com)에 가입하고 로그인합니다. 무료 요금제로 충분해요.
2. 왼쪽 메뉴 **Workers & Pages** → **Create** → Worker를 새로 만듭니다 ("Hello World" 시작 템플릿). 이름은 `areum-api`로 하고 **Deploy**를 누릅니다.
3. 만들어진 Worker에서 **Edit code**를 누릅니다.
4. 편집기의 기존 코드를 모두 지우고, 이 폴더의 `src/worker.js` 내용을 통째로 붙여 넣은 뒤 **Deploy**를 누릅니다.

## 3. 키 넣기

1. Worker 화면 → **Settings** → **Variables and Secrets** → **Add**
2. Type은 **Secret**, 이름은 `GEMINI_API_KEY`, 값은 Gemini 키 → 저장
3. 한 번 더 **Add** → Type **Secret**, 이름 `DATA_GO_KR_KEY`, 값은 공공데이터포털 일반 인증키 → 저장
4. **Deploy**를 눌러 적용합니다.

(선택) Type **Text**, 이름 `GEMINI_MODEL`로 다른 모델 ID를 넣으면 그 모델을 씁니다. 기본은 `gemini-3.5-flash-lite`입니다.

## 4. 연결 확인

Worker 화면 위쪽에 `https://areum-api.<계정이름>.workers.dev` 같은 주소가 있습니다.
브라우저 주소창에 그 주소 뒤에 `/health`를 붙여 엽니다.

```
{"ok":true,"ai":true,"data":true}
```

- `ai:false` → GEMINI_API_KEY 이름이나 값을 다시 확인
- `data:false` → DATA_GO_KR_KEY 이름이나 값을 다시 확인

추가로 `/holidays?year=2026`을 열어 공휴일 목록이 나오면 공공데이터 키도 정상입니다.

## 5. 앱에 연결

1. `index.html`을 브라우저로 엽니다.
2. **내 정보 → 서버 연결**에 workers.dev 주소를 붙여 넣고 **저장·확인**을 누릅니다.
3. "연결됨 · AI 판별 켜짐 · 공공데이터 켜짐"이 나오면 끝입니다.

이제 사진을 찍으면 AI가 품목을 제안하고, "소파"처럼 대형폐기물을 검색하면 우리 구 수수료 표가 나옵니다.
앱을 여러 사람에게 배포할 때는 `index.html`의 `const API_BASE = "";`에 같은 주소를 넣으면 됩니다. 주소는 비밀이 아니에요.

## 알아 두기

- Gemini 무료 등급은 하루 사용량 제한이 있고, 보낸 내용이 구글 제품 개선에 쓰일 수 있어요. 실제 서비스에서는 유료 등급을 검토하세요.
- 앱 주소가 정해지면 Settings → Variables에서 Text 변수 `ALLOWED_ORIGINS`에 그 주소를 넣어, 다른 사이트가 이 서버를 쓰지 못하게 막으세요.
- 키가 노출됐다고 생각되면 발급한 곳에서 키를 새로 만들고, 3단계에서 값만 바꾸면 됩니다.
