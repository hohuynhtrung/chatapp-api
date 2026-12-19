import fs from "node:fs/promises";
import path from "node:path";
import ExcelJS from "exceljs";
import Papa from "papaparse";
import { extractText, getDocumentProxy } from "unpdf";
import prisma from "../config/prisma.js";
import { botFilesDir } from "../middlewares/upload.js";

const MAX_ROWS = 50_000;
const MAX_COLS = 100;
const MAX_PDF_CHARS = 8000;

// chỉ cho đọc tệp của chính người dùng, trong chính cuộc trò chuyện này
async function findFile(ctx, id, kinds) {
  const file = await prisma.botFile.findFirst({
    where: { id: Number(id), userId: ctx.userId, botChatId: ctx.chatId },
  });
  if (!file)
    throw new Error(`Không tìm thấy tệp có id=${id} trong cuộc trò chuyện này`);
  if (!kinds.includes(file.kind)) {
    throw new Error(
      `Tệp "${file.name}" là ${file.kind}, tool này chỉ đọc ${kinds.join(", ")}`,
    );
  }
  return { file, fullPath: path.join(botFilesDir, file.storedName) };
}

// ---------- Đọc bảng ----------
const plain = (v) => {
  if (v === null || v === undefined) return null;
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  if (typeof v === "object") {
    if ("result" in v) return plain(v.result); // ô công thức
    if ("richText" in v) return v.richText.map((t) => t.text).join("");
    if ("text" in v) return v.text; // liên kết
    return null;
  }
  return v;
};

const uniqueNames = (cells) => {
  const seen = new Map();
  return cells.map((c, i) => {
    const base =
      String(c ?? "")
        .trim()
        .slice(0, 60) || `Cột ${i + 1}`;
    const n = (seen.get(base) ?? 0) + 1;
    seen.set(base, n);
    return n === 1 ? base : `${base}_${n}`;
  });
};

// grid: mảng các dòng, dòng đầu là tiêu đề cột
function toTable(grid, total, extra) {
  const columns = uniqueNames((grid[0] ?? []).slice(0, MAX_COLS));
  const rows = grid
    .slice(1, MAX_ROWS + 1)
    .map((r) => Object.fromEntries(columns.map((c, i) => [c, r[i] ?? null])));
  return { ...extra, columns, rows, total, truncated: total > MAX_ROWS };
}

async function loadTable(ctx, id, sheetName) {
  const { file, fullPath } = await findFile(ctx, id, ["csv", "xlsx"]);
  const buffer = await fs.readFile(fullPath);

  if (file.kind === "csv") {
    const text = buffer.toString("utf8").replace(/^\uFEFF/, "");
    const grid = Papa.parse(text, {
      skipEmptyLines: "greedy",
      dynamicTyping: true,
    }).data;
    return toTable(grid, Math.max(0, grid.length - 1), {
      name: file.name,
      sheets: [],
      sheet: null,
    });
  }

  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buffer);
  const ws = sheetName ? wb.getWorksheet(sheetName) : wb.worksheets[0];
  if (!ws)
    throw new Error(
      `Không có sheet "${sheetName}". Các sheet: ${wb.worksheets.map((w) => w.name).join(", ")}`,
    );

  const width = Math.min(ws.columnCount, MAX_COLS);
  const grid = [];
  let count = 0;
  ws.eachRow((row) => {
    const cells = Array.from({ length: width }, (_, i) =>
      plain(row.getCell(i + 1).value),
    );
    if (cells.every((c) => c === null || c === "")) return;
    count++;
    if (grid.length <= MAX_ROWS) grid.push(cells);
  });
  return toTable(grid, Math.max(0, count - 1), {
    name: file.name,
    sheets: wb.worksheets.map((w) => w.name),
    sheet: ws.name,
  });
}

const toNum = (v) =>
  typeof v === "number"
    ? v
    : typeof v === "string" && v.trim() !== "" && Number.isFinite(Number(v))
      ? Number(v)
      : null;

const cmp = (a, b) => {
  const x = toNum(a);
  const y = toNum(b);
  if (x !== null && y !== null) return x - y;
  return String(a ?? "")
    .toLowerCase()
    .localeCompare(String(b ?? "").toLowerCase());
};

const matches = (a, op, b) => {
  if (op === "contains")
    return String(a ?? "")
      .toLowerCase()
      .includes(String(b).toLowerCase());
  const c = cmp(a, b);
  return {
    "=": c === 0,
    "!=": c !== 0,
    ">": c > 0,
    ">=": c >= 0,
    "<": c < 0,
    "<=": c <= 0,
  }[op];
};

const columnTypes = (columns, rows) =>
  Object.fromEntries(
    columns.map((c) => {
      const vals = rows
        .slice(0, 500)
        .map((r) => r[c])
        .filter((v) => v !== null && v !== "");
      const nums = vals.filter((v) => typeof v === "number").length;
      return [c, vals.length && nums / vals.length >= 0.8 ? "số" : "chữ"];
    }),
  );

export async function readTable(ctx, { file_id, sheet }) {
  const t = await loadTable(ctx, file_id, sheet);
  const cut = (v) =>
    typeof v === "string" && v.length > 100 ? `${v.slice(0, 100)}…` : v;
  return {
    file: t.name,
    sheets: t.sheets,
    sheet: t.sheet,
    columns: t.columns,
    column_types: columnTypes(t.columns, t.rows),
    total_rows: t.total,
    truncated: t.truncated,
    preview: t.rows
      .slice(0, 15)
      .map((r) =>
        Object.fromEntries(Object.entries(r).map(([k, v]) => [k, cut(v)])),
      ),
  };
}

export async function analyzeTable(ctx, p) {
  const t = await loadTable(ctx, p.file_id, p.sheet);
  const need = (c) => {
    if (!t.columns.includes(c))
      throw new Error(
        `Không có cột "${c}". Các cột hiện có: ${t.columns.join(", ")}`,
      );
    return c;
  };

  let rows = t.rows;
  for (const f of p.filters ?? []) {
    need(f.column);
    rows = rows.filter((r) => matches(r[f.column], f.op, f.value));
  }
  const groupBy = (p.group_by ?? []).map(need);
  const metrics = (p.metrics?.length ? p.metrics : [{ fn: "count" }]).map(
    (m) => {
      if (m.column) need(m.column);
      return { ...m, name: m.as || (m.column ? `${m.fn}_${m.column}` : m.fn) };
    },
  );

  const groups = new Map();
  for (const r of rows) {
    const key = JSON.stringify(groupBy.map((c) => r[c]));
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(r);
  }
  if (!groupBy.length && !groups.size) groups.set("[]", []);

  const compute = (list, m) => {
    if (m.fn === "count") {
      return m.column
        ? list.filter((r) => r[m.column] !== null && r[m.column] !== "").length
        : list.length;
    }
    if (m.fn === "distinct")
      return new Set(list.map((r) => r[m.column]).filter((v) => v !== null))
        .size;
    const nums = list.map((r) => toNum(r[m.column])).filter((v) => v !== null);
    if (!nums.length) return null;
    if (m.fn === "sum") return nums.reduce((a, b) => a + b, 0);
    if (m.fn === "avg") return nums.reduce((a, b) => a + b, 0) / nums.length;
    if (m.fn === "min") return nums.reduce((a, b) => Math.min(a, b));
    return nums.reduce((a, b) => Math.max(a, b));
  };
  const round = (v) => (typeof v === "number" ? Math.round(v * 1e4) / 1e4 : v);

  const out = [...groups.entries()].map(([key, list]) => {
    const row = {};
    JSON.parse(key).forEach((v, i) => (row[groupBy[i]] = v));
    for (const m of metrics) row[m.name] = round(compute(list, m));
    return row;
  });

  const sortBy = p.sort_by ?? (groupBy.length ? metrics[0].name : null);
  if (sortBy && out.length) {
    if (!(sortBy in out[0]))
      throw new Error(
        `sort_by "${sortBy}" phải là tên cột nhóm hoặc tên chỉ số`,
      );
    const dir = p.order === "asc" ? 1 : -1;
    out.sort((a, b) => dir * cmp(a[sortBy], b[sortBy]));
  }

  return {
    file: t.name,
    total_rows: t.total,
    rows_scanned: t.rows.length,
    matched_rows: rows.length,
    group_count: out.length,
    rows: out.slice(0, p.limit ?? 20),
    data_truncated: t.truncated,
  };
}

// ---------- Đọc PDF ----------
export async function readPdf(ctx, { file_id, page_from, page_to }) {
  const { file, fullPath } = await findFile(ctx, file_id, ["pdf"]);
  const pdf = await getDocumentProxy(
    new Uint8Array(await fs.readFile(fullPath)),
  );
  const { totalPages, text } = await extractText(pdf, { mergePages: false });

  const from = Math.min(Math.max(page_from ?? 1, 1), totalPages);
  const to = Math.min(Math.max(page_to ?? totalPages, from), totalPages);
  let out = "";
  let last = from - 1;
  for (let p = from; p <= to && out.length < MAX_PDF_CHARS; p++) {
    out += `--- Trang ${p} ---\n${String(text[p - 1] ?? "").trim()}\n\n`;
    last = p;
  }
  return {
    file: file.name,
    total_pages: totalPages,
    pages_returned: `${from}-${last}`,
    truncated: out.length > MAX_PDF_CHARS || last < to,
    next_page: last < totalPages ? last + 1 : null,
    text:
      out.slice(0, MAX_PDF_CHARS).trim() ||
      "(không trích được chữ, có thể PDF là ảnh quét)",
  };
}
