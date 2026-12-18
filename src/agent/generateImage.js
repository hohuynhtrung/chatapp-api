import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { gatewayRequest } from "./llm.js";
import { uploadDir } from "../middlewares/upload.js";

const MAX_BYTES = 10 * 1024 * 1024;
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

// nhận dạng định dạng ảnh theo vài byte đầu file
const detectExt = (b) => {
  if (b.length > 12 && b.subarray(0, 8).equals(PNG)) return ".png";
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return ".jpg";
  if (
    b.subarray(0, 4).toString("ascii") === "RIFF" &&
    b.subarray(8, 12).toString("ascii") === "WEBP"
  )
    return ".webp";
  return null;
};

// Trả về đường dẫn ảnh đã lưu, ví dụ /uploads/abc.png
export async function generateImage(prompt) {
  const json = await gatewayRequest(
    "/images/generations",
    {
      model: process.env.IMAGE_MODEL || "recraft/recraft-v3",
      prompt,
      n: 1,
      response_format: "b64_json",
    },
    120_000,
  );

  const item = json.data?.[0];
  let buffer;
  if (item?.b64_json) {
    buffer = Buffer.from(item.b64_json.replace(/^data:[^,]+,/, ""), "base64");
  } else if (typeof item?.url === "string" && item.url.startsWith("https://")) {
    const res = await fetch(item.url, { signal: AbortSignal.timeout(30_000) });
    if (!res.ok) throw new Error("Không tải được ảnh đã tạo");
    buffer = Buffer.from(await res.arrayBuffer());
  } else {
    throw new Error("Mô hình không trả về ảnh");
  }

  if (buffer.length > MAX_BYTES) throw new Error("Ảnh tạo ra quá lớn");
  const ext = detectExt(buffer);
  if (!ext) throw new Error("Định dạng ảnh không được hỗ trợ");

  const name = `${crypto.randomUUID()}${ext}`;
  await fs.writeFile(path.join(uploadDir, name), buffer);
  return `/uploads/${name}`;
}
