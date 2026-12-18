import { chat } from "./llm.js";

const SYSTEM =
  "Bạn là công cụ tìm kiếm web. Hãy tìm thông tin theo yêu cầu rồi tóm tắt các thông tin chính xác nhất, " +
  "tối đa khoảng 200 từ, ghi rõ ngày tháng nếu có và liệt kê địa chỉ (URL) nguồn. " +
  "Không bịa thông tin; nếu không tìm thấy thì nói rõ.";

export async function searchWeb(query) {
  const summary = await chat(
    [
      { role: "system", content: SYSTEM },
      { role: "user", content: `Tìm kiếm: ${query}` },
    ],
    {
      model: process.env.SEARCH_MODEL,
      // Gateway tự chạy tìm kiếm rồi đưa kết quả vào ngữ cảnh của model
      tools: [
        {
          type: "vercel:parallel_search",
          config: { objective: query, mode: "fast", max_results: 5 },
        },
      ],
      toolChoice: "required",
      maxTokens: 1000,
      timeoutMs: 45_000,
    },
  );
  return {
    query,
    summary: summary.trim().slice(0, 4000) || "Không tìm thấy kết quả.",
  };
}
