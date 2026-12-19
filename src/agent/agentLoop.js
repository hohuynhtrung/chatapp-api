import { chat } from "./llm.js";
import { actions } from "./tools.js";
import { buildSystemPrompt } from "./systemPrompt.js";

const MAX_STEPS = 6;

// model đôi khi xuống dòng thật bên trong chuỗi JSON (nhất là khi trả về code), sửa lại thành \n
const escapeNewlinesInStrings = (text) => {
  let out = "";
  let inString = false;
  let escaped = false;
  for (const ch of text) {
    if (!inString) {
      if (ch === '"') inString = true;
      out += ch;
    } else if (escaped) {
      escaped = false;
      out += ch;
    } else if (ch === "\\") {
      escaped = true;
      out += ch;
    } else if (ch === '"') {
      inString = false;
      out += ch;
    } else if (ch === "\n") {
      out += "\\n";
    } else if (ch === "\t") {
      out += "\\t";
    } else if (ch !== "\r") {
      out += ch;
    }
  }
  return out;
};

const parseReply = (raw) => {
  const text = raw
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/, "");
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start < 0 || end < start) throw new Error("không tìm thấy JSON");
  const json = text.slice(start, end + 1);
  try {
    return JSON.parse(json);
  } catch {
    return JSON.parse(escapeNewlinesInStrings(json));
  }
};

// tin nhắn cũ của bot được bọc lại đúng định dạng JSON để model giữ nhịp trả lời
const describeFiles = (list) =>
  "\n\n[Tệp đính kèm]\n" +
  list
    .map(
      (a) =>
        `- id=${a.id}, tên=${JSON.stringify(String(a.name).slice(0, 80))}, loại=${a.kind}, ${Math.max(1, Math.round(a.size / 1024))} KB`,
    )
    .join("\n");

const toModelMessage = (m) => {
  if (m.role !== "assistant") {
    const files =
      Array.isArray(m.attachments) && m.attachments.length
        ? describeFiles(m.attachments)
        : "";
    return { role: "user", content: m.content + files };
  }
  const notes = [
    m.images?.length && `Đã tạo ${m.images.length} ảnh`,
    m.charts?.length && `Đã tạo ${m.charts.length} biểu đồ`,
  ].filter(Boolean);
  const note = notes.length ? `\n[${notes.join(", ")} theo yêu cầu]` : "";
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
export async function runAgent({ history, userId, chatId, onThinking }) {
  const messages = [
    { role: "system", content: buildSystemPrompt() },
    ...history.map(toModelMessage),
  ];
  const ctx = { images: [], charts: [], userId, chatId }; // các tool ghi kết quả "ngoài lời" vào đây, ví dụ ảnh đã tạo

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
      return {
        text: reply.params.message.trim(),
        images: ctx.images,
        charts: ctx.charts,
      };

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
    charts: ctx.charts,
  };
}
