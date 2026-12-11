/**
 * 아름다운 세상 · 서버 함수 (Cloudflare Workers)
 *
 * 앱(브라우저)은 이 함수만 부르고, API 키는 여기 환경변수(secret)에만 둡니다.
 *   POST /classify      사진 → 품목·분류 (Google Gemini API)  필요: GEMINI_API_KEY
 *   GET  /bulky-fees    시도·시군구별 대형폐기물 수수료       필요: DATA_GO_KR_KEY
 *   GET  /holidays      연도별 공휴일 (한국천문연구원 특일 정보) 필요: DATA_GO_KR_KEY
 *   GET  /health        연결 확인
 *
 * 키 등록: Cloudflare 대시보드 → 이 Worker → Settings → Variables and Secrets → Add → Type: Secret
 *          이름 GEMINI_API_KEY, DATA_GO_KR_KEY
 */

const CATS = ["vinyl", "pet", "plastic", "paper", "carton", "can", "general", "styro", "food", "special", "bulky"];
const DEFAULT_MODEL = "gemini-3.5-flash-lite"; // 바꾸려면 GEMINI_MODEL 변수에 모델 ID를 넣으세요
const MAX_IMAGE_BYTES = 1_500_000;         // base64 기준 약 1.1MB 이미지

export default {
  async fetch(req, env, ctx) {
    const cors = corsHeaders(req, env);
    if (req.method === "OPTIONS") return new Response(null, { headers: cors });
    const url = new URL(req.url);
    try {
      if (url.pathname === "/health") return json({ ok: true, ai: !!env.GEMINI_API_KEY, data: !!env.DATA_GO_KR_KEY }, cors);
      if (url.pathname === "/classify" && req.method === "POST") return json(await classify(req, env), cors);
      if (url.pathname === "/bulky-fees") return cached(req, ctx, 86400, () => bulkyFees(url, env), cors);
      if (url.pathname === "/holidays") return cached(req, ctx, 86400, () => holidays(url, env), cors);
      return json({ error: "not_found" }, cors, 404);
    } catch (e) {
      return json({ error: String(e.message || e).slice(0, 200) }, cors, e.status || 500);
    }
  },
};

/* ---------- 사진 판별 (Google Gemini API) ---------- */
async function classify(req, env) {
  if (!env.GEMINI_API_KEY) throw httpError(503, "GEMINI_API_KEY가 등록되지 않았어요");
  const { image, mediaType = "image/jpeg" } = await req.json();
  if (typeof image !== "string" || !image) throw httpError(400, "image(base64)가 필요해요");
  if (image.length > MAX_IMAGE_BYTES) throw httpError(413, "사진이 너무 커요. 앱에서 줄여서 보내 주세요");
  if (!["image/jpeg", "image/png", "image/webp"].includes(mediaType)) throw httpError(400, "지원하지 않는 이미지 형식");
  return askGemini(env, env.GEMINI_MODEL || DEFAULT_MODEL, image, mediaType);
}

// 답에서 JSON 값을 모두 꺼냄: 코드 블록, 앞뒤 설명, 객체 여러 개가 이어진 경우도 읽음
function jsonValues(text) {
  const t = String(text || "").replace(/```(?:json)?/gi, "");
  try { return [JSON.parse(t)]; } catch {}
  const out = [];
  let depth = 0, start = -1, inStr = false, esc = false;
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (inStr) { if (esc) esc = false; else if (c === "\\") esc = true; else if (c === '"') inStr = false; continue; }
    if (c === '"') { if (depth > 0) inStr = true; continue; }
    if (c === "{" || c === "[") { if (depth === 0) start = i; depth++; }
    else if ((c === "}" || c === "]") && depth > 0) {
      depth--;
      if (depth === 0) { try { out.push(JSON.parse(t.slice(start, i + 1))); } catch {} }
    }
  }
  return out;
}

async function askGemini(env, model, image, mediaType) {
  const prompt =
    "사진 속에서 버려야 할 물건을 모두 찾아 한국 분리배출 기준으로 각각 판별해 줘. 재질이 달라 따로 버려야 하는 물건은 각각 따로 적고, 최대 6개까지. JSON 한 개만 답해.\n" +
    '{"items":[{"item":"짧은 한국어 품목명","cat":"' + CATS.join("|") + '","confidence":0~1,' +
    '"ask":["분류가 바뀔 수 있으면 사용자에게 물을 확인 질문, 없으면 빈 배열"],"box_2d":[ymin,xmin,ymax,xmax]}]}\n' +
    "box_2d는 그 물건을 감싸는 상자로, 사진 크기를 0~1000으로 맞춘 좌표야.\n" +
    "cat 뜻: vinyl 비닐류, pet 무색 투명 페트병, plastic 플라스틱류, paper 종이류, carton 종이팩, can 캔·유리병, " +
    "general 종량제(일반쓰레기), styro 스티로폼, food 음식물, special 전용수거함(건전지·형광등·의약품 등), bulky 대형폐기물.\n" +
    "오염 여부처럼 사진으로 확정할 수 없으면 confidence를 낮추고 ask에 질문을 넣어.";
  const call = (config) => fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
    method: "POST",
    headers: { "x-goog-api-key": env.GEMINI_API_KEY, "content-type": "application/json" },
    body: JSON.stringify({
      contents: [{ role: "user", parts: [
        { inline_data: { mime_type: mediaType, data: image } },
        { text: prompt },
      ] }],
      ...(config ? { generationConfig: config } : {}),
    }),
  });
  const schema = {
    type: "OBJECT",
    properties: { items: { type: "ARRAY", items: { type: "OBJECT", properties: {
      item: { type: "STRING" }, cat: { type: "STRING", enum: CATS }, confidence: { type: "NUMBER" },
      ask: { type: "ARRAY", items: { type: "STRING" } }, box_2d: { type: "ARRAY", items: { type: "INTEGER" } },
    }, required: ["item", "cat", "confidence"] } } },
    required: ["items"],
  };
  let r = await call({ responseMimeType: "application/json", responseSchema: schema, maxOutputTokens: 2048 });
  if (r.status === 400) r = await call({ responseMimeType: "application/json", maxOutputTokens: 2048 });
  if (r.status === 400) r = await call(null);   // 설정을 받지 않는 모델이면 기본 형식으로 한 번 더
  // Gemini가 붐빌 때(503·429·500)는 잠깐 쉬었다가 최대 두 번 더 시도
  for (let k = 0; k < 2 && [429, 500, 503].includes(r.status); k++) {
    await new Promise(res => setTimeout(res, 700 * (k + 1)));
    r = await call({ responseMimeType: "application/json", responseSchema: schema, maxOutputTokens: 2048 });
  }
  if (!r.ok) {
    let detail = "";
    try { const e = await r.json(); detail = e?.error?.message || e?.error?.status || ""; } catch {}
    throw httpError(502, `Gemini API 오류 ${r.status}${detail ? ": " + String(detail).slice(0, 200) : ""}`);
  }
  const data = await r.json();
  const text = (data.candidates?.[0]?.content?.parts || []).map(p => p.text || "").join("");
  const found = jsonValues(text).flatMap(v => Array.isArray(v) ? v : Array.isArray(v?.items) ? v.items : [v]);
  if (!found.length) throw httpError(502, "판별 결과를 읽지 못했어요");
  const list = found.filter(x => x && typeof x === "object").slice(0, 6).map(x => {
    const b = Array.isArray(x.box_2d) && x.box_2d.length === 4 ? x.box_2d.map(v => Math.max(0, Math.min(1000, Number(v) || 0))) : null;
    return {
      item: String(x.item || "").slice(0, 30),
      cat: CATS.includes(x.cat) ? x.cat : "general",
      confidence: Math.max(0, Math.min(1, Number(x.confidence) || 0)),
      ask: Array.isArray(x.ask) ? x.ask.slice(0, 3).map(q => String(q).slice(0, 80)) : [],
      box: b && b[2] > b[0] && b[3] > b[1] ? b : null,   // [ymin, xmin, ymax, xmax], 0~1000
    };
  }).filter(x => x.item);
  if (!list.length) throw httpError(502, "사진에서 물건을 찾지 못했어요");
  // 예전 앱과도 맞도록 첫 물건은 맨 위에도 둠
  return { ...list[0], items: list, model };
}

/* ---------- 대형폐기물 수수료 (전국대형폐기물수거수수료정보표준데이터) ---------- */
async function bulkyFees(url, env) {
  if (!env.DATA_GO_KR_KEY) throw httpError(503, "DATA_GO_KR_KEY가 등록되지 않았어요");
  const sido = url.searchParams.get("sido") || "", sgg = url.searchParams.get("sgg") || "";
  if (!sido || !sgg) throw httpError(400, "sido와 sgg가 필요해요");
  const rows = [];
  for (let page = 1; page <= 5; page++) {
    const q = new URLSearchParams({ serviceKey: env.DATA_GO_KR_KEY, pageNo: page, numOfRows: 1000, type: "json", ctpvNm: sido, sggNm: sgg });
    const r = await fetch(`https://api.data.go.kr/openapi/tn_pubr_public_lar_was_fee_api?${q}`);
    if (!r.ok) throw httpError(502, `공공데이터포털 오류 ${r.status}`);
    const raw = await r.text();
    let parsed;
    try { parsed = JSON.parse(raw); } catch { throw httpError(502, "공공데이터포털 응답을 읽지 못했어요: " + publicDataError(raw)); }
    // 응답 모양이 { response: { header, body } } 또는 { header, body } 둘 다 올 수 있어 모두 받음
    const root = parsed?.response ?? parsed ?? {}, header = root.header || {}, body = root.body;
    const code = header.resultCode ?? root.resultCode ?? parsed?.resultCode, msg = header.resultMsg ?? root.resultMsg ?? parsed?.resultMsg;
    if (url.searchParams.get("debug") === "1") return { sido, sgg, debug: { httpStatus: r.status, topKeys: Object.keys(parsed || {}), resultCode: code, resultMsg: msg, totalCount: body?.totalCount, bodyKeys: Object.keys(body || {}), firstItem: toArray(body?.items?.item ?? body?.items)[0] || null, raw: raw.slice(0, 400).replace(/serviceKey=[^&\s"]+/gi, "serviceKey=***") } };
    if (code && code !== "00" && code !== "0") throw httpError(502, `공공데이터포털 오류 ${code} ${msg || ""}`.trim());
    const items = toArray(body?.items?.item ?? body?.items);
    rows.push(...items.map(i => ({ name: i.larWasNm, kind: i.larWasSeNm, spec: i.larWasSpcfct, paid: i.paidFreeYn, fee: Number(i.fee) || 0, date: i.crtrYmd })));
    if (rows.length >= Number(body?.totalCount || 0) || items.length < 1000) break;
  }
  return { sido, sgg, rows };
}

/* ---------- 공휴일 (한국천문연구원 특일 정보) ---------- */
async function holidays(url, env) {
  if (!env.DATA_GO_KR_KEY) throw httpError(503, "DATA_GO_KR_KEY가 등록되지 않았어요");
  const year = /^\d{4}$/.test(url.searchParams.get("year") || "") ? url.searchParams.get("year") : String(new Date().getFullYear());
  const q = new URLSearchParams({ serviceKey: env.DATA_GO_KR_KEY, solYear: year, numOfRows: 100, _type: "json" });
  const r = await fetch(`https://apis.data.go.kr/B090041/openapi/service/SpcdeInfoService/getRestDeInfo?${q}`);
  if (!r.ok) throw httpError(502, `공공데이터포털 오류 ${r.status}`);
  const items = toArray((await r.json())?.response?.body?.items?.item);
  const days = {};
  for (const i of items) {
    if (i.isHoliday !== "Y") continue;
    const d = String(i.locdate);
    days[`${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6, 8)}`] = i.dateName;
  }
  return { year, days };
}

/* ---------- 공통 ---------- */
function corsHeaders(req, env) {
  const allowed = (env.ALLOWED_ORIGINS || "*").split(",").map(s => s.trim());
  const origin = req.headers.get("Origin") || "";
  const allow = allowed.includes("*") ? "*" : allowed.includes(origin) ? origin : allowed[0];
  return { "Access-Control-Allow-Origin": allow, "Access-Control-Allow-Methods": "GET,POST,OPTIONS", "Access-Control-Allow-Headers": "content-type", "Vary": "Origin" };
}
function json(obj, cors, status = 200) {
  return new Response(JSON.stringify(obj), { status, headers: { ...cors, "content-type": "application/json; charset=utf-8" } });
}
async function cached(req, ctx, seconds, make, cors) {
  const cache = caches.default, key = new Request(req.url, { method: "GET" });
  const hit = await cache.match(key);
  if (hit) return new Response(hit.body, { headers: { ...Object.fromEntries(hit.headers), ...cors } });
  const out = await make(), res = json(out, cors);
  const empty = out && Array.isArray(out.rows) && !out.rows.length;
  res.headers.set("Cache-Control", new URL(req.url).searchParams.has("debug") || empty ? "no-store" : `public, max-age=${seconds}`);
  if (empty || new URL(req.url).searchParams.has("debug")) return res;
  ctx.waitUntil(cache.put(key, res.clone()));
  return res;
}
/* 공공데이터포털은 오류를 XML로 돌려줄 때가 있어 코드만 뽑아 보여 줌 (키는 포함되지 않음) */
function publicDataError(text) {
  const m = text.match(/<returnAuthMsg>([^<]+)<\/returnAuthMsg>|<resultMsg>([^<]+)<\/resultMsg>|<errMsg>([^<]+)<\/errMsg>/);
  return m ? (m[1] || m[2] || m[3]) : text.slice(0, 120).replace(/serviceKey=[^&\s"]+/gi, "serviceKey=***");
}
function toArray(x) { return Array.isArray(x) ? x : x ? [x] : []; }
function httpError(status, message) { const e = new Error(message); e.status = status; return e; }
