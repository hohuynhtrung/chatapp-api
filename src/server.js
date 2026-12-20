import path from "node:path";
import express from "express";
import cors from "cors";
import router from "./routes/index.js";
import { uploadDir } from "./middlewares/upload.js";
import cookieParser from "cookie-parser";

const app = express();
app.set("trust proxy", 1);
app.use(cors({ origin: process.env.CLIENT_URL, credentials: true }));
app.use(cookieParser());
app.use(express.json());
app.use(express.urlencoded({ extended: false }));

// file không phải ảnh luôn bị ép tải về, không cho trình duyệt mở và chạy
const imageExt = [".jpg", ".png", ".gif", ".webp"];
app.use(
  "/uploads",
  express.static(uploadDir, {
    setHeaders: (res, filePath) => {
      res.set("X-Content-Type-Options", "nosniff");
      if (!imageExt.includes(path.extname(filePath).toLowerCase())) {
        res.set("Content-Disposition", "attachment");
      }
    },
  }),
);

app.use("/api", router);

app.use((err, req, res, next) => {
  if (err.code === "LIMIT_FILE_SIZE")
    return res.status(413).json({ message: "File quá lớn" });
  if (err.code?.startsWith("LIMIT_"))
    return res.status(400).json({ message: "Tệp không hợp lệ" });
  if (err.status) return res.status(err.status).json({ message: err.message });
  console.error(err);
  res.status(500).json({ message: "Lỗi máy chủ" });
});

const port = process.env.PORT || 3000;
app.listen(port, () => console.log(`API: http://localhost:${port}`));
