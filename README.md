# 경제총조사 산업분류 챗봇

기업 활동을 채팅창에 입력하면 Gemini API로 활동내용을 정리하고, 산업분류표 JSON만 기준으로 산업분류를 판정하는 웹앱입니다.

## Vercel 배포

1. 이 프로젝트를 GitHub에 올립니다.
2. Vercel에서 프로젝트를 Import 합니다.
3. Vercel Project Settings > Environment Variables에 아래 값을 추가합니다.

```env
GEMINI_API_KEY=your_gemini_api_key_here
GEMINI_MODEL=gemini-2.5-flash
```

4. Deploy를 실행합니다.

산업분류표는 `public/ecensus_industry_full.json`만 사용합니다. 사용자가 화면에서 다른 JSON을 업로드하거나 API 요청으로 산업분류표를 교체할 수 없도록 구성했습니다.

## 방문 통계와 검색 로그

방문자 통계는 Upstash Redis REST 환경변수를 사용합니다.

```env
KV_REST_API_URL=your_upstash_rest_url
KV_REST_API_TOKEN=your_upstash_rest_token
```

질문·답변 로그는 Supabase Postgres에 저장합니다. 서버가 테이블을 자동 생성하지만, 수동으로 만들고 싶으면 Supabase SQL Editor에서 `supabase_chat_logs.sql`을 실행해도 됩니다. Vercel 환경변수에 아래 값을 추가합니다.

```env
SUPABASE_DATABASE_URL=postgresql://...
SUPABASE_LOG_TABLE=public.ecensus_chat_logs
ANALYTICS_ADMIN_TOKEN=your_admin_token
```

Vercel 서버리스에서는 Supabase 직접 DB 주소(`db.<project>.supabase.co:5432`)가 IPv6/DNS 문제로 실패할 수 있습니다. 이 경우 Supabase Dashboard의 Connection Pooler URI를 `SUPABASE_DATABASE_URL`에 넣거나, `SUPABASE_URL` + `SUPABASE_SERVICE_ROLE_KEY` REST 방식으로 연결합니다.

REST 방식에서는 먼저 Supabase SQL Editor에서 `supabase_chat_logs.sql`을 실행해 비공개 테이블과 권한을 설정합니다. 서버에서만 비밀키를 사용합니다. 기존 Supabase 연결이 없거나 쓰기에 실패하면 방문 통계용 Redis에 질문과 답변을 한 쌍으로 저장합니다. Redis의 각 로그는 72시간 뒤 만료됩니다. Supabase의 만료 행은 다음 저장 또는 조회 시 정리합니다.

Supabase REST 프로젝트가 중단된 경우 `SUPABASE_LOG_ENABLED=false`로 해당 연결을 중지할 수 있습니다. 프로젝트 복구 후 이 설정을 제거하고 재배포하면 Supabase REST 로그와 Redis에 남아 있는 로그가 함께 조회됩니다.

관리자 로그는 `/logs.html`에서 확인합니다. `ANALYTICS_ADMIN_TOKEN`에는 DB 비밀번호와 다른 임의의 긴 값을 설정합니다. 조회 API는 `GET /api/analytics?logs=1&limit=100`이며 인증 정보는 `Authorization: Bearer <토큰>` 헤더로만 전달합니다. 최근 72시간의 기록을 최신순으로 최대 500건까지 조회하며 저장소 일부에 장애가 있으면 그 사실을 표시합니다.

방문 통계는 한국 시간 기준으로 브라우저마다 하루 한 번 집계합니다. 30일 누적은 오늘을 포함한 30일간의 일별 방문 수 합계입니다. 저장소가 비어 있으면 이전 기록을 자동으로 복구할 수 없습니다. 테스트는 `node --test`로 실행합니다.

## 로컬 실행

1. `.env.example`을 복사해 `.env`를 만듭니다.
2. `.env`에 Gemini API 키를 입력합니다.

```env
GEMINI_API_KEY=your_gemini_api_key_here
GEMINI_MODEL=gemini-2.5-flash
PORT=3000
```

3. 서버를 실행합니다.

```bash
npm start
```

4. 브라우저에서 `http://localhost:3000`을 엽니다.

## 산업분류표 없는 경우

산업분류표가 없으면 산업분류코드, 산업분류명, 색인은 임의 생성하지 않고 `산업분류파일 필요`라고 답하도록 프롬프트를 구성했습니다.
