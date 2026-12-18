import prisma from "../config/prisma.js";
import { runAgent } from "../agent/agentLoop.js";
import notify from "../utils/notify.js";

const DEFAULT_TITLE = "Cuộc trò chuyện mới";
const MAX_TEXT = 4000;
const running = new Set(); // mỗi cuộc trò chuyện chỉ chạy một agent tại một thời điểm

export const listChats = async (req, res) => {
  const chats = await prisma.botChat.findMany({
    where: { userId: req.userId },
    orderBy: { updatedAt: "desc" },
    select: { id: true, title: true, updatedAt: true },
  });
  res.json({ data: chats });
};

export const createChat = async (req, res) => {
  const chat = await prisma.botChat.create({
    data: { userId: req.userId, title: DEFAULT_TITLE },
    select: { id: true, title: true, updatedAt: true },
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
        history: [...previous, { role: "user", content }],
        onThinking: (text, step) =>
          push("bot:thinking", { step, text: text.slice(0, 1000) }),
      });
    } finally {
      await push("bot:done"); // thành công hay lỗi đều đóng khung thinking
    }
    const { text, images } = result;

    // chỉ lưu khi agent chạy xong, lỗi thì không để lại tin nhắn dở dang
    const [userMessage, assistantMessage, updated] = await prisma.$transaction([
      prisma.botMessage.create({
        data: { botChatId: chat.id, role: "user", content },
      }),
      prisma.botMessage.create({
        data: {
          botChatId: chat.id,
          role: "assistant",
          content: text,
          ...(images.length ? { images } : {}),
        },
      }),
      prisma.botChat.update({
        where: { id: chat.id },
        data: {
          updatedAt: new Date(),
          ...(chat.title === DEFAULT_TITLE && { title: content.slice(0, 40) }),
        },
        select: { id: true, title: true, updatedAt: true },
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
