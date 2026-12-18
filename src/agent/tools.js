import { searchWeb } from "./searchWeb.js";

// Mỗi action có: description, schema (JSON Schema của params), validate, và run (trừ respond).
export const actions = {
  respond: {
    description: "Trả lời người dùng và kết thúc vòng lặp.",
    schema: {
      type: "object",
      properties: {
        message: { type: "string", description: "Nội dung trả lời người dùng" },
      },
      required: ["message"],
      additionalProperties: false,
    },
    validate: (p) =>
      typeof p?.message === "string" && p.message.trim()
        ? null
        : "params.message phải là chuỗi không rỗng",
  },

  get_current_time: {
    description: "Lấy ngày giờ hiện tại (giờ Việt Nam).",
    schema: { type: "object", properties: {}, additionalProperties: false },
    validate: () => null,
    run: async () => ({
      now: new Date().toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" }),
    }),
  },

  search_web: {
    description:
      "Tìm kiếm thông tin trên internet. Trả về bản tóm tắt kết quả kèm nguồn.",
    schema: {
      type: "object",
      properties: {
        query: {
          type: "string",
          description: "Từ khóa hoặc câu hỏi cần tìm, cụ thể và ngắn gọn",
        },
      },
      required: ["query"],
      additionalProperties: false,
    },
    validate: (p) =>
      typeof p?.query === "string" &&
      p.query.trim().length >= 2 &&
      p.query.length <= 300
        ? null
        : "params.query phải là chuỗi từ 2 đến 300 ký tự",
    run: ({ query }) => searchWeb(query.trim()),
  },
};
