import { searchWeb } from "./searchWeb.js";
import { generateImage } from "./generateImage.js";
import {
  execCommand,
  readWorkspaceFile,
  writeWorkspaceFile,
  listWorkspace,
} from "./sandbox.js";
import { readTable, analyzeTable, readPdf } from "./dataFiles.js";

const OPS = ["=", "!=", ">", ">=", "<", "<=", "contains"];
const FNS = ["count", "sum", "avg", "min", "max", "distinct"];

const validateAnalyze = (p) => {
  if (!Number.isInteger(p?.file_id)) return "params.file_id phải là số nguyên";
  if (p.sheet !== undefined && !isText(p.sheet, 1, 100))
    return "params.sheet phải là chuỗi";
  if (
    p.filters !== undefined &&
    (!Array.isArray(p.filters) ||
      p.filters.length > 5 ||
      !p.filters.every(
        (f) =>
          isText(f?.column, 1, 100) &&
          OPS.includes(f.op) &&
          ["string", "number", "boolean"].includes(typeof f.value),
      ))
  )
    return "params.filters sai định dạng (tối đa 5 điều kiện, mỗi điều kiện có column, op, value)";
  if (
    p.group_by !== undefined &&
    (!Array.isArray(p.group_by) ||
      p.group_by.length > 3 ||
      !p.group_by.every((c) => isText(c, 1, 100)))
  ) {
    return "params.group_by phải là mảng tối đa 3 tên cột";
  }
  if (
    p.metrics !== undefined &&
    (!Array.isArray(p.metrics) ||
      p.metrics.length > 6 ||
      !p.metrics.every(
        (m) =>
          FNS.includes(m?.fn) && (m.fn === "count" || isText(m.column, 1, 100)),
      ))
  )
    return "params.metrics sai định dạng (mỗi chỉ số cần fn hợp lệ và column, trừ khi fn là count)";
  if (
    p.limit !== undefined &&
    !(Number.isInteger(p.limit) && p.limit >= 1 && p.limit <= 50)
  )
    return "params.limit từ 1 đến 50";
  return null;
};

const validateChart = (p) => {
  if (!["bar", "line", "pie"].includes(p?.type))
    return "params.type phải là bar, line hoặc pie";
  if (!isText(p.title, 1, 100))
    return "params.title phải là chuỗi từ 1 đến 100 ký tự";
  if (
    !Array.isArray(p.labels) ||
    !p.labels.length ||
    p.labels.length > 30 ||
    !p.labels.every((l) => ["string", "number"].includes(typeof l))
  ) {
    return "params.labels phải là mảng từ 1 đến 30 phần tử";
  }
  if (!Array.isArray(p.series) || !p.series.length || p.series.length > 4)
    return "params.series phải có từ 1 đến 4 chuỗi";
  for (const s of p.series) {
    if (
      !isText(s?.name, 1, 50) ||
      !Array.isArray(s.values) ||
      s.values.length !== p.labels.length ||
      !s.values.every(Number.isFinite)
    ) {
      return "mỗi series cần name và values là mảng số có cùng độ dài với labels";
    }
  }
  if (
    p.type === "pie" &&
    (p.series.length !== 1 ||
      p.series[0].values.some((v) => v < 0) ||
      p.series[0].values.every((v) => v === 0))
  ) {
    return "biểu đồ tròn chỉ nhận 1 series, giá trị không âm và không toàn bằng 0";
  }
  return null;
};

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
  read_table: {
    description:
      "Xem cấu trúc một tệp CSV hoặc Excel đính kèm: danh sách sheet, tên cột, kiểu dữ liệu, tổng số dòng và 15 dòng đầu.",
    schema: {
      type: "object",
      properties: {
        file_id: {
          type: "integer",
          description: "id của tệp trong mục [Tệp đính kèm]",
        },
        sheet: {
          type: "string",
          description: "Tên sheet (Excel), mặc định là sheet đầu tiên",
        },
      },
      required: ["file_id"],
      additionalProperties: false,
    },
    validate: (p) =>
      !Number.isInteger(p?.file_id)
        ? "params.file_id phải là số nguyên"
        : p.sheet !== undefined && !isText(p.sheet, 1, 100)
          ? "params.sheet phải là chuỗi"
          : null,
    run: (p, ctx) => readTable(ctx, p),
  },

  analyze_table: {
    description:
      "Phân tích TOÀN BỘ dữ liệu của tệp CSV hoặc Excel: lọc, nhóm, tính tổng, trung bình, đếm, nhỏ nhất, lớn nhất, sắp xếp. Dùng để lấy số liệu chính xác.",
    schema: {
      type: "object",
      properties: {
        file_id: { type: "integer" },
        sheet: { type: "string" },
        filters: {
          type: "array",
          description: "Điều kiện lọc, tối đa 5",
          items: {
            type: "object",
            properties: {
              column: { type: "string" },
              op: { type: "string", enum: OPS },
              value: { type: ["string", "number", "boolean"] },
            },
            required: ["column", "op", "value"],
          },
        },
        group_by: {
          type: "array",
          items: { type: "string" },
          description: "Các cột để nhóm, tối đa 3",
        },
        metrics: {
          type: "array",
          description: "Các chỉ số cần tính. Bỏ trống thì đếm số dòng",
          items: {
            type: "object",
            properties: {
              column: {
                type: "string",
                description: "Bỏ trống nếu fn là count",
              },
              fn: { type: "string", enum: FNS },
              as: { type: "string", description: "Tên chỉ số trong kết quả" },
            },
            required: ["fn"],
          },
        },
        sort_by: {
          type: "string",
          description: "Tên cột nhóm hoặc tên chỉ số",
        },
        order: {
          type: "string",
          enum: ["asc", "desc"],
          description: "Mặc định desc",
        },
        limit: {
          type: "integer",
          description: "Số dòng kết quả, từ 1 đến 50, mặc định 20",
        },
      },
      required: ["file_id"],
      additionalProperties: false,
    },
    validate: validateAnalyze,
    run: (p, ctx) => analyzeTable(ctx, p),
  },

  read_pdf: {
    description: "Đọc văn bản trong tệp PDF đính kèm, theo trang.",
    schema: {
      type: "object",
      properties: {
        file_id: { type: "integer" },
        page_from: {
          type: "integer",
          description: "Trang bắt đầu, mặc định 1",
        },
        page_to: {
          type: "integer",
          description: "Trang kết thúc, mặc định hết tệp",
        },
      },
      required: ["file_id"],
      additionalProperties: false,
    },
    validate: (p) =>
      !Number.isInteger(p?.file_id)
        ? "params.file_id phải là số nguyên"
        : [p.page_from, p.page_to].some(
              (v) => v !== undefined && !(Number.isInteger(v) && v >= 1),
            )
          ? "số trang phải là số nguyên từ 1"
          : null,
    run: (p, ctx) => readPdf(ctx, p),
  },

  create_chart: {
    description:
      "Vẽ biểu đồ (cột, đường hoặc tròn) từ số liệu đã có. Biểu đồ tự hiển thị trong khung chat.",
    schema: {
      type: "object",
      properties: {
        type: { type: "string", enum: ["bar", "line", "pie"] },
        title: { type: "string" },
        labels: {
          type: "array",
          items: { type: ["string", "number"] },
          description: "Nhãn trục ngang, tối đa 30",
        },
        series: {
          type: "array",
          description: "Tối đa 4 chuỗi số liệu; biểu đồ tròn chỉ dùng 1 chuỗi",
          items: {
            type: "object",
            properties: {
              name: { type: "string" },
              values: { type: "array", items: { type: "number" } },
            },
            required: ["name", "values"],
          },
        },
      },
      required: ["type", "title", "labels", "series"],
      additionalProperties: false,
    },
    validate: validateChart,
    run: async (p, ctx) => {
      if (ctx.charts.length >= 2)
        throw new Error("Chỉ được tạo tối đa 2 biểu đồ cho mỗi yêu cầu");
      ctx.charts.push({
        type: p.type,
        title: p.title,
        labels: p.labels.map(String),
        series: p.series.map((s) => ({
          name: s.name,
          values: s.values.map((v) => Math.round(v * 1e4) / 1e4),
        })),
      });
      return {
        ok: true,
        note: "Biểu đồ đã được tạo và sẽ tự hiển thị. Hãy dùng respond để nhận xét ngắn gọn.",
      };
    },
  },
};
