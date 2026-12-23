import test from "node:test";
import assert from "node:assert/strict";
import handler from "../api/analytics.js";
import { getAnalyticsData, recordSearchLog, recordVisit } from "../api/_shared.js";

const now = Date.parse("2026-12-23T00:00:00+09:00");
const adminHeaders = { authorization: "Bearer test-admin" };
const logPath = "/api/analytics?logs=1";

test.beforeEach((t) => {
  t.mock.method(Date, "now", () => now);
  const original = process.env;
  t.after(() => { process.env = original; });
  process.env = {
    ANALYTICS_ADMIN_TOKEN: "test-admin",
    KV_REST_API_URL: "https://redis.invalid",
    KV_REST_API_TOKEN: "test",
    SUPABASE_URL: "https://project.invalid/rest/v1/",
    SUPABASE_LOG_TABLE: "public.ecensus_chat_logs",
    SUPABASE_SERVICE_ROLE_KEY: "sb_secret_test"
  };
});

async function request(url, headers = {}) {
  const res = {
    headers: {},
    setHeader(key, value) { this.headers[key] = value; },
    end(content) { this.data = JSON.parse(content); }
  };
  await handler({ method: "GET", url, headers }, res);
  assert.match(res.headers["Cache-Control"], /no-store/);
  return res;
}

test("admin token must be in header, unauthorized calls never access storage", async (t) => {
  const fetch = t.mock.method(globalThis, "fetch", async () => { throw new Error(); });
  for (const url of [logPath, logPath + "&token=test-admin"]) {
    assert.equal((await request(url)).statusCode, 403);
  }
  assert.equal(fetch.mock.callCount(), 0);
});

test("a failing Redis does not block Supabase logs or appear as zero visitors", async (t) => {
  t.mock.method(globalThis, "fetch", async (url, options) => {
    if (url.includes("redis.invalid")) throw new TypeError("offline");
    assert.equal(new URL(url).pathname, "/rest/v1/ecensus_chat_logs");
    assert.equal(options.headers.Authorization, undefined);
    if (options.method === "DELETE") return new Response(null, { status: 204 });
    return Response.json([{ diagnostic_id: "diag_1", created_at: new Date(now).toISOString(),
      question: "가게", answer: "판정" }]);
  });
  const logs = await request(logPath, adminHeaders);
  assert.equal(logs.statusCode, 200);
  assert.equal(logs.data.logs[0].answer, "판정");
  assert.equal(logs.data.partial, true);
  const visitors = await request("/api/analytics");
  assert.equal(visitors.statusCode, 503);
  assert.equal(visitors.data.todayVisitors, undefined);
});

test("Redis fallback saves each pair with TTL, reads old rows and excludes expired rows", async (t) => {
  let payload;
  const older = JSON.stringify({ id: "diag_old", createdAt: new Date(now - 60000).toISOString() });
  const expired = JSON.stringify({ id: "diag_expired", createdAt: new Date(now - 72 * 3600000).toISOString() });
  t.mock.method(globalThis, "fetch", async (url, options) => {
    if (url.includes("project.invalid")) return Response.json({ code: "PGRST205" }, { status: 404 });
    assert.equal(url, "https://redis.invalid/multi-exec");
    return Response.json(JSON.parse(options.body).map((command) => {
      switch (command[0]) {
        case "SET":
          assert.deepEqual(command.slice(3), ["PX", 259200000]);
          payload = command[2];
          return { result: "OK" };
        case "ZREVRANGE": return { result: ["diag_new", older, expired] };
        case "MGET": return { result: [payload] };
        default: return { result: 1 };
      }
    }));
  });
  await recordSearchLog({ diagnosticId: "diag_new", activity: "카페", answer: "분류 결과" });
  const { data } = await request(logPath, adminHeaders);
  assert.equal(data.logStorage, "kv");
  assert.deepEqual(data.logs.map((item) => item.id), ["diag_new", "diag_old"]);
  assert.equal(data.logs[0].answer, "분류 결과");
});

test("failure of all configured log stores returns a JSON error, not an empty result", async (t) => {
  t.mock.method(globalThis, "fetch", async () => new Response("offline", { status: 503 }));
  const result = await request(logPath, adminHeaders);
  assert.equal(result.statusCode, 503);
  assert.equal(result.data.logs, undefined);
  assert.ok(result.data.error);
});

test("Seoul midnight, last 30 calendar days and seven daily counts share a snapshot", async (t) => {
  t.mock.method(globalThis, "fetch", async (_, options) => {
    const commands = JSON.parse(options.body);
    const counts = commands.filter(([name]) => name === "ZCOUNT");
    assert.equal(counts[0][2], now - 29 * 86400000);
    assert.equal(counts.at(-2)[3], now - 1);
    assert.equal(counts.at(-1)[2], now);
    assert.equal(counts.at(-1)[3], now);
    if (commands[0][0] === "ZADD") {
      assert.deepEqual(commands[0].slice(2), ["NX", now, "2026-12-23:browser"]);
    }
    return Response.json(commands.map(() => ({ result: 1 })));
  });
  const result = await recordVisit({ visitorId: "browser" });
  assert.equal(result.dailyVisitors.length, 7);
  assert.equal(result.dailyVisitors.at(-1).date, "2026-12-23");
  assert.equal(result.todayVisitors, result.dailyVisitors.at(-1).count);
  assert.equal((await getAnalyticsData()).logs, undefined);
});
