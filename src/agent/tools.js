import { searchWeb } from "./searchWeb.js";
import { generateImage } from "./generateImage.js";
import {
  execCommand,
  readWorkspaceFile,
  writeWorkspaceFile,
  listWorkspace,
} from "./sandbox.js";

const isText = (v, min, max) =>
  typeof v === "string" && v.length >= min && v.length <= max;

const MAX_IMAGES = 2;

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

  generate_image: {
    description:
      "Tạo ảnh bằng AI từ mô tả. Ảnh tự hiển thị trong khung chat cho người dùng.",
    schema: {
      type: "object",
      properties: {
        prompt: {
          type: "string",
          description:
            "Mô tả chi tiết ảnh cần tạo: chủ thể, bối cảnh, phong cách, ánh sáng, bố cục",
        },
      },
      required: ["prompt"],
      additionalProperties: false,
    },
    validate: (p) =>
      typeof p?.prompt === "string" &&
      p.prompt.trim().length >= 3 &&
      p.prompt.length <= 1000
        ? null
        : "params.prompt phải là chuỗi từ 3 đến 1000 ký tự",
    run: async ({ prompt }, ctx) => {
      if (ctx.images.length >= MAX_IMAGES) {
        throw new Error(
          `Chỉ được tạo tối đa ${MAX_IMAGES} ảnh cho mỗi yêu cầu`,
        );
      }
      ctx.images.push(await generateImage(prompt.trim()));
      return {
        ok: true,
        note: "Ảnh đã được tạo và sẽ tự hiển thị cho người dùng. Hãy dùng respond để thông báo ngắn gọn.",
      };
    },
  },
  exec: {
    description:
      "Chạy MỘT lệnh đơn giản trong thư mục workspace. Chỉ các lệnh được cho phép, không ghép lệnh, không chuyển hướng. Lệnh nguy hiểm bị từ chối.",
    schema: {
      type: "object",
      properties: {
        command: {
          type: "string",
          description: "Một lệnh duy nhất, ví dụ: dir hoặc ls",
        },
      },
      required: ["command"],
      additionalProperties: false,
    },
    validate: (p) =>
      isText(p?.command, 1, 300)
        ? null
        : "params.command phải là chuỗi từ 1 đến 300 ký tự",
    run: ({ command }) => execCommand(command),
  },

  read_file: {
    description: "Đọc nội dung một file văn bản trong workspace.",
    schema: {
      type: "object",
      properties: {
        path: {
          type: "string",
          description: "Đường dẫn tương đối trong workspace",
        },
      },
      required: ["path"],
      additionalProperties: false,
    },
    validate: (p) =>
      isText(p?.path, 1, 200)
        ? null
        : "params.path phải là chuỗi từ 1 đến 200 ký tự",
    run: ({ path }) => readWorkspaceFile(path),
  },

  write_file: {
    description: "Tạo hoặc ghi đè một file văn bản trong workspace.",
    schema: {
      type: "object",
      properties: {
        path: {
          type: "string",
          description: "Đường dẫn tương đối trong workspace",
        },
        content: { type: "string", description: "Nội dung file" },
      },
      required: ["path", "content"],
      additionalProperties: false,
    },
    validate: (p) =>
      isText(p?.path, 1, 200) && typeof p?.content === "string"
        ? null
        : "cần params.path và params.content là chuỗi",
    run: ({ path, content }) => writeWorkspaceFile(path, content),
  },

  list_files: {
    description: "Liệt kê file và thư mục trong workspace.",
    schema: {
      type: "object",
      properties: {
        path: {
          type: "string",
          description: "Thư mục cần liệt kê, mặc định là gốc workspace",
        },
      },
      additionalProperties: false,
    },
    validate: (p) =>
      p?.path === undefined || isText(p.path, 1, 200)
        ? null
        : "params.path phải là chuỗi",
    run: ({ path } = {}) => listWorkspace(path || "."),
  },
};
