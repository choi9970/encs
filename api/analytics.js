import { getAnalyticsData, readJsonRequest, recordVisit, sendJson } from "./_shared.js";

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "private, no-store");
  const url = new URL(req.url || "/api/analytics", "https://encs.local");
  const wantsLogs = url.searchParams.get("logs") === "1";
  try {
    if (req.method === "POST") {
      const body = await readJsonRequest(req, 64 * 1024);
      return sendJson(res, 200, await recordVisit(body));
    }

    if (req.method !== "GET") return sendJson(res, 405, { error: "Method not allowed" });
    if (wantsLogs && !isValidAdminToken(req.headers.authorization)) {
      return sendJson(res, 403, { error: "관리자 토큰을 확인해 주세요." });
    }

    const data = await getAnalyticsData({
      includeLogs: wantsLogs,
      limit: Number(url.searchParams.get("limit") || 100)
    });
    return sendJson(res, 200, data);
  } catch (error) {
    console.error("analytics request failed", error.cause?.code || error.code || error.name);
    return sendJson(res, 503, {
      error: wantsLogs ? "검색·답변 로그 저장소에 연결할 수 없습니다." : "방문 통계를 불러오지 못했습니다."
    });
  }
}

function isValidAdminToken(authorization) {
  const expected = process.env.ANALYTICS_ADMIN_TOKEN || "";
  return Boolean(expected && authorization === `Bearer ${expected}`);
}
