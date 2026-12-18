const BASE = "https://ai-gateway.vercel.sh/v1";

export async function gatewayRequest(path, body, timeoutMs = 60_000) {
  const key = process.env.AI_GATEWAY_API_KEY;
  if (!key)
    throw Object.assign(new Error("Chưa cấu hình AI_GATEWAY_API_KEY"), {
      status: 500,
    });

  const res = await fetch(`${BASE}${path}`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${key}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(timeoutMs),
  });

  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    console.error("AI Gateway:", res.status, json.error?.message ?? json);
    const message =
      res.status === 402
        ? "AI Gateway đã hết credit"
        : "Không gọi được mô hình AI";
    throw Object.assign(new Error(message), { status: 502 });
  }
  return json;
}

export async function chat(
  messages,
  { model, tools, toolChoice, maxTokens = 1500, timeoutMs = 60_000 } = {},
) {
  const json = await gatewayRequest(
    "/chat/completions",
    {
      model: model || process.env.AI_MODEL || "anthropic/claude-sonnet-5",
      messages,
      max_tokens: maxTokens,
      temperature: 0.3,
      ...(tools && { tools, tool_choice: toolChoice ?? "auto" }),
    },
    timeoutMs,
  );
  const content = json.choices?.[0]?.message?.content;
  return typeof content === "string" ? content : "";
}
