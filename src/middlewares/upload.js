import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import multer from "multer";

export const uploadDir = path.resolve("uploads");
fs.mkdirSync(uploadDir, { recursive: true });

const IMAGE_EXT = {
  "image/jpeg": ".jpg",
  "image/png": ".png",
  "image/gif": ".gif",
  "image/webp": ".webp",
};
export const IMAGE_TYPES = Object.keys(IMAGE_EXT);

const storage = multer.diskStorage({
  destination: uploadDir,
  filename: (req, file, cb) => {
    const ext =
      IMAGE_EXT[file.mimetype] ??
      path
        .extname(file.originalname)
        .toLowerCase()
        .replace(/[^.a-z0-9]/g, "")
        .slice(0, 10);
    cb(null, `${crypto.randomUUID()}${ext}`);
  },
});

export const uploadFile = multer({
  storage,
  limits: { fileSize: 10 * 1024 * 1024 },
}).single("file");

export const uploadAvatar = multer({
  storage,
  limits: { fileSize: 2 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    if (IMAGE_TYPES.includes(file.mimetype)) return cb(null, true);
    cb(
      Object.assign(new Error("Chỉ nhận ảnh JPG, PNG, GIF hoặc WebP"), {
        status: 400,
      }),
    );
  },
}).single("avatar");

// nhận tên file hoặc đường dẫn /uploads/...
export const removeUpload = (nameOrUrl) =>
  fs.promises
    .unlink(path.join(uploadDir, path.basename(nameOrUrl)))
    .catch(() => {});

export const botFilesDir = path.resolve("bot-files");
fs.mkdirSync(botFilesDir, { recursive: true });

export const uploadBotFiles = multer({
  storage: multer.diskStorage({
    destination: botFilesDir,
    filename: (req, file, cb) =>
      cb(
        null,
        `${crypto.randomUUID()}${path.extname(file.originalname).toLowerCase()}`,
      ),
  }),
  limits: { fileSize: 8 * 1024 * 1024, files: 3 },
  fileFilter: (req, file, cb) =>
    /\.(csv|xlsx|pdf)$/i.test(file.originalname)
      ? cb(null, true)
      : cb(
          Object.assign(new Error("Chỉ nhận tệp CSV, Excel (.xlsx) và PDF"), {
            status: 400,
          }),
        ),
}).array("files", 3);
