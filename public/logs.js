const logsForm = document.querySelector("#logsForm");
const adminToken = document.querySelector("#adminToken");
const logLimit = document.querySelector("#logLimit");
const logsStatus = document.querySelector("#logsStatus");
const logsList = document.querySelector("#logsList");
try {
  sessionStorage.removeItem("ecensus_logs_admin_token_v1");
} catch {
  // Storage may be disabled on shared devices.
}

logsForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const token = adminToken.value.trim();
  const limit = Math.max(1, Math.min(Number(logLimit.value || 100), 500));
  if (!token) {
    logsStatus.textContent = "관리자 토큰을 입력하세요.";
    return;
  }

  const submit = logsForm.querySelector("button");
  submit.disabled = true;
  logsStatus.textContent = "로그를 불러오는 중입니다.";
  logsList.replaceChildren();

  try {
    const response = await fetch(`/api/analytics?logs=1&limit=${limit}`, {
      headers: { Authorization: `Bearer ${token}` },
      cache: "no-store"
    });
    const data = await response.json().catch(() => null);
    if (!response.ok || !Array.isArray(data?.logs)) {
      logsStatus.textContent = data?.error || "로그를 불러오지 못했습니다. 잠시 후 다시 조회해 주세요.";
      return;
    }
    renderLogs(data);
  } catch {
    logsStatus.textContent = "로그 서버에 연결할 수 없습니다. 잠시 후 다시 조회해 주세요.";
  } finally {
    submit.disabled = false;
  }
});

function renderLogs({ logs, logStorage, partial }) {
  const storage = logsStorageLabel(logStorage);
  logsStatus.textContent = logs.length
    ? `최근 3일 로그 ${logs.length.toLocaleString("ko-KR")}건 · ${storage}`
    : `최근 3일 동안 ${storage}에 저장된 로그가 없습니다.`;
  if (partial) logsStatus.textContent += " 일부 저장소에 연결할 수 없어 조회 결과가 누락될 수 있습니다.";

  const fragment = document.createDocumentFragment();
  for (const item of logs) {
    const article = document.createElement("article");
    article.className = "log-card";

    const meta = document.createElement("div");
    meta.className = "log-meta";
    meta.textContent = [
      formatDateTime(item.createdAt),
      item.apiKeyIndex ? `${item.apiKeyIndex}번 API` : "",
      item.model || "",
      item.candidateCount ? `후보 ${item.candidateCount}개` : ""
    ].filter(Boolean).join(" · ");

    const question = createLogBlock("질문", item.activity || "");
    const answer = createLogBlock("답변", item.answer || "");

    article.append(meta, question, answer);
    fragment.append(article);
  }

  logsList.append(fragment);
}

function logsStorageLabel(value) {
  if (value === "postgres") return "Supabase Postgres DB";
  if (value === "supabase") return "Supabase DB";
  if (value === "kv") return "Upstash Redis";
  if (value === "mixed") return "Supabase 및 Upstash Redis";
  return "로그 저장소 확인 불가";
}

function createLogBlock(label, content) {
  const wrapper = document.createElement("section");
  wrapper.className = "log-block";

  const title = document.createElement("strong");
  title.textContent = label;

  const text = document.createElement("pre");
  text.textContent = content || "없음";

  wrapper.append(title, text);
  return wrapper;
}

function formatDateTime(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "시간 확인 불가";
  return date.toLocaleString("ko-KR", {
    timeZone: "Asia/Seoul",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit"
  });
}
