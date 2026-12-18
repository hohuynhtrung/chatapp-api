import { chat } from "./llm.js";
import { actions } from "./tools.js";
import { buildSystemPrompt } from "./systemPrompt.js";

const MAX_STEPS = 6;

const parseReply = (raw) => {
  const text = raw
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/, "");
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start < 0 || end < start) throw new Error("không tìm thấy JSON");
  return JSON.parse(text.slice(start, end + 1));
};

// tin nhắn cũ của bot được bọc lại đúng định dạng JSON để model giữ nhịp trả lời
const toModelMessage = (m) => {
  if (m.role !== "assistant") return { role: "user", content: m.content };
  const note = m.images?.length
    ? `\n[Đã tạo ${m.images.length} ảnh theo yêu cầu]`
    : "";
  return {
    role: "assistant",
    content: JSON.stringify({
      thinking: "",
      action: "respond",
      params: { message: m.content + note },
    }),
  };
};

// history: [{ role, content, images? }]
// onThinking(text, step): được gọi sau mỗi lượt có thinking
// Trả về { text, images }
export async function runAgent({ history, onThinking }) {
  const messages = [
    { role: "system", content: buildSystemPrompt() },
    ...history.map(toModelMessage),
  ];
  const ctx = { images: [] }; // các tool ghi kết quả "ngoài lời" vào đây, ví dụ ảnh đã tạo

  for (let step = 1; step <= MAX_STEPS; step++) {
    const raw = await chat(messages);
    let reply;
    let problem = "";

    try {
      reply = parseReply(raw);
      const action = actions[reply.action];
      problem = action
        ? (action.validate(reply.params) ?? "")
        : `action "${reply.action}" không tồn tại`;
    } catch (err) {
      problem = `phản hồi không phải JSON hợp lệ (${err.message})`;
    }

    messages.push({ role: "assistant", content: raw });
    if (problem) {
      messages.push({
        role: "user",
        content: `Lỗi: ${problem}. Hãy trả lại đúng một đối tượng JSON theo định dạng đã nêu.`,
      });
      continue;
    }

    if (reply.thinking) await onThinking?.(String(reply.thinking), step);
    if (reply.action === "respond")
      return { text: reply.params.message.trim(), images: ctx.images };

    let result;
    try {
      result = await actions[reply.action].run(reply.params, ctx);
    } catch (err) {
      result = { error: err.message };
    }
    messages.push({
      role: "user",
      content: `Kết quả của "${reply.action}": ${JSON.stringify(result)}`,
    });
  }

  return {
    text: "Mình chưa xử lý xong yêu cầu này. Bạn thử diễn đạt lại giúp mình nhé.",
    images: ctx.images,
  };
}
