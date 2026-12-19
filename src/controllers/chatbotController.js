import fs from "node:fs/promises";
import path from "node:path";
import prisma from "../config/prisma.js";
import { runAgent } from "../agent/agentLoop.js";
import notify from "../utils/notify.js";
import { botFilesDir, removeUpload } from "../middlewares/upload.js";

const chatSelect = { id: true, title: true, pinned: true, updatedAt: true };
const DEFAULT_TITLE = "Cuộc trò chuyện mới";
const MAX_TEXT = 4000;
const running = new Set(); // mỗi cuộc trò chuyện chỉ chạy một agent tại một thời điểm
const KIND = { ".csv": "csv", ".xlsx": "xlsx", ".pdf": "pdf" };
const decodeName = (f) =>
  Buffer.from(f.originalname, "latin1").toString("utf8").slice(0, 200);

const hasValidSignature = async (file, kind) => {
  if (kind === "csv") return true;
  const handle = await fs.open(file.path, "r");
  try {
    const head = Buffer.alloc(4);
    await handle.read(head, 0, 4, 0);
    return kind === "pdf"
      ? head.toString("latin1") === "%PDF"
      : head[0] === 0x50 && head[1] === 0x4b;
  } finally {
    await handle.close();
  }
};

export const listChats = async (req, res) => {
  const chats = await prisma.botChat.findMany({
    where: { userId: req.userId },
    orderBy: [{ pinned: "desc" }, { updatedAt: "desc" }],
    select: chatSelect,
  });
  res.json({ data: chats });
};

export const createChat = async (req, res) => {
  const chat = await prisma.botChat.create({
    data: { userId: req.userId, title: DEFAULT_TITLE },
    select: chatSelect,
  });
  res.status(201).json({ data: chat });
};

export const requireChat = async (req, res, next) => {
  const id = Number(req.params.id);
  const chat = Number.isInteger(id)
    ? await prisma.botChat.findFirst({ where: { id, userId: req.userId } })
    : null;
  if (!chat)
    return res.status(404).json({ message: "Không tìm thấy cuộc trò chuyện" });
  req.chat = chat;
  next();
};

export const getMessages = async (req, res) => {
  const rows = await prisma.botMessage.findMany({
    where: { botChatId: req.chat.id },
    orderBy: { id: "desc" },
    take: 100,
  });
  res.json({ data: rows.reverse() });
};

export const sendMessage = async (req, res) => {
  const content = String(req.body?.content ?? "").trim();
  if (!content || content.length > MAX_TEXT) {
    return res
      .status(400)
      .json({ message: `Tin nhắn cần từ 1 đến ${MAX_TEXT} ký tự` });
  }
  const chat = req.chat;
  if (running.has(chat.id)) {
    return res
      .status(409)
      .json({ message: "Trợ lý đang trả lời, hãy chờ một chút" });
  }

  running.add(chat.id);
  try {
    const fileIds = Array.isArray(req.body?.fileIds)
      ? [...new Set(req.body.fileIds.map(Number))]
          .filter(Number.isInteger)
          .slice(0, 3)
      : [];
    const attachments = fileIds.length
      ? await prisma.botFile.findMany({
          where: {
            id: { in: fileIds },
            userId: req.userId,
            botChatId: chat.id,
          },
          select: { id: true, name: true, size: true, kind: true },
        })
      : [];

    const previous = (
      await prisma.botMessage.findMany({
        where: { botChatId: chat.id },
        orderBy: { id: "desc" },
        take: 20,
      })
    ).reverse();

    const push = (event, data = {}) =>
      notify([{ userId: req.userId }], event, { chatId: chat.id, ...data });

    let result;
    try {
      result = await runAgent({
        history: [...previous, { role: "user", content, attachments }],
        userId: req.userId,
        chatId: chat.id,
        onThinking: (text, step) =>
          push("bot:thinking", { step, text: text.slice(0, 1000) }),
      });
    } finally {
      await push("bot:done");
    }
    const { text, images, charts } = result;

    const [userMessage, assistantMessage, updated] = await prisma.$transaction([
      prisma.botMessage.create({
        data: {
          botChatId: chat.id,
          role: "user",
          content,
          ...(attachments.length ? { attachments } : {}),
        },
      }),
      prisma.botMessage.create({
        data: {
          botChatId: chat.id,
          role: "assistant",
          content: text,
          ...(images.length ? { images } : {}),
          ...(charts.length ? { charts } : {}),
        },
      }),
      prisma.botChat.update({
        where: { id: chat.id },
        data: {
          updatedAt: new Date(),
          ...(chat.title === DEFAULT_TITLE && { title: content.slice(0, 40) }),
        },
        select: chatSelect,
      }),
    ]);
    res
      .status(201)
      .json({ data: { chat: updated, userMessage, assistantMessage } });
  } catch (err) {
    res
      .status(err.status || 500)
      .json({ message: err.status ? err.message : "Lỗi máy chủ" });
    if (!err.status) console.error(err);
  } finally {
    running.delete(chat.id);
  }
};

export const updateChat = async (req, res) => {
  const { title, pinned } = req.body ?? {};
  const data = {};

  if (title !== undefined) {
    if (running.has(req.chat.id)) {
      return res
        .status(409)
        .json({ message: "Trợ lý đang trả lời, hãy thử lại sau" });
    }
    const clean = String(title).trim();
    if (!clean || clean.length > 60) {
      return res.status(400).json({ message: "Tên cần từ 1 đến 60 ký tự" });
    }
    data.title = clean;
  }
  if (pinned !== undefined) {
    if (typeof pinned !== "boolean")
      return res.status(400).json({ message: "Giá trị ghim không hợp lệ" });
    data.pinned = pinned;
  }
  if (!Object.keys(data).length)
    return res.status(400).json({ message: "Không có gì để cập nhật" });

  // giữ nguyên updatedAt để đổi tên hay ghim không làm cuộc trò chuyện nhảy vị trí
  const chat = await prisma.botChat.update({
    where: { id: req.chat.id },
    data: { ...data, updatedAt: req.chat.updatedAt },
    select: chatSelect,
  });
  res.json({ data: chat });
};

export const deleteChat = async (req, res) => {
  if (running.has(req.chat.id)) {
    return res
      .status(409)
      .json({ message: "Trợ lý đang trả lời, hãy thử lại sau" });
  }
  const [rows, files] = await Promise.all([
    prisma.botMessage.findMany({
      where: { botChatId: req.chat.id },
      select: { images: true },
    }),
    prisma.botFile.findMany({
      where: { botChatId: req.chat.id },
      select: { storedName: true },
    }),
  ]);
  await prisma.botChat.delete({ where: { id: req.chat.id } }); // tin nhắn và bản ghi tệp bị xóa theo

  const images = rows
    .flatMap((r) => (Array.isArray(r.images) ? r.images : []))
    .filter((u) => typeof u === "string");
  await Promise.all([
    ...images.map((u) => removeUpload(u)),
    ...files.map((f) =>
      fs.unlink(path.join(botFilesDir, f.storedName)).catch(() => {}),
    ),
  ]);
  res.json({ data: true });
};

export const uploadFiles = async (req, res) => {
  const files = req.files ?? [];
  const cleanup = () =>
    Promise.all(files.map((f) => fs.unlink(f.path).catch(() => {})));
  if (!files.length) return res.status(400).json({ message: "Chưa chọn tệp" });

  try {
    const items = [];
    for (const f of files) {
      const kind = KIND[path.extname(f.filename)];
      if (!(await hasValidSignature(f, kind))) {
        await cleanup();
        return res.status(400).json({
          message: `Tệp "${decodeName(f)}" không đúng định dạng ${kind}`,
        });
      }
      items.push({ f, kind });
    }
    const created = await prisma.$transaction(
      items.map(({ f, kind }) =>
        prisma.botFile.create({
          data: {
            userId: req.userId,
            botChatId: req.chat.id,
            name: decodeName(f),
            storedName: f.filename,
            kind,
            size: f.size,
          },
          select: { id: true, name: true, size: true, kind: true },
        }),
      ),
    );
    res.status(201).json({ data: created });
  } catch (err) {
    await cleanup();
    throw err;
  }
};
