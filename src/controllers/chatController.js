import prisma from "../config/prisma.js";
import pusher from "../config/pusher.js";

const include = {
  members: { include: { user: { select: { id: true, name: true } } } },
  messages: { orderBy: { id: "desc" }, take: 1 },
};

const format = ({ members, messages, ...conversation }) => ({
  ...conversation,
  members: members.map((m) => m.user),
  lastMessage: messages[0] ?? null,
});

export const getConversations = async (req, res) => {
  const list = await prisma.conversation.findMany({
    where: { members: { some: { userId: req.userId } } },
    include,
  });
  const time = (c) => c.lastMessage?.createdAt ?? c.createdAt;
  res.json({ data: list.map(format).sort((a, b) => time(b) - time(a)) });
};

export const createDirect = async (req, res) => {
  const userId = Number(req.body?.userId);
  if (
    !Number.isInteger(userId) ||
    userId === req.userId ||
    !(await prisma.user.findUnique({ where: { id: userId } }))
  ) {
    return res.status(400).json({ message: "Người nhận không hợp lệ" });
  }
  const found = await prisma.conversation.findFirst({
    where: {
      type: "DIRECT",
      AND: [
        { members: { some: { userId: req.userId } } },
        { members: { some: { userId } } },
      ],
    },
    include,
  });
  const conversation =
    found ??
    (await prisma.conversation.create({
      data: { members: { create: [{ userId: req.userId }, { userId }] } },
      include,
    }));
  res.json({ data: format(conversation) });
};

export const createGroup = async (req, res) => {
  const { name, memberIds } = req.body ?? {};
  const ids = [
    ...new Set(Array.isArray(memberIds) ? memberIds.map(Number) : []),
  ].filter((id) => Number.isInteger(id) && id !== req.userId);
  if (
    !name?.trim() ||
    ids.length < 2 ||
    (await prisma.user.count({ where: { id: { in: ids } } })) !== ids.length
  ) {
    return res
      .status(400)
      .json({ message: "Nhóm cần có tên và ít nhất 2 người khác" });
  }
  const conversation = await prisma.conversation.create({
    data: {
      type: "GROUP",
      name: name.trim(),
      members: { create: [req.userId, ...ids].map((userId) => ({ userId })) },
    },
    include,
  });
  await notify(conversation.members, "conversation:new", {
    id: conversation.id,
  });
  res.status(201).json({ data: format(conversation) });
};

export const requireMember = async (req, res, next) => {
  const conversationId = Number(req.params.id);
  const member =
    Number.isInteger(conversationId) &&
    (await prisma.member.findUnique({
      where: { userId_conversationId: { userId: req.userId, conversationId } },
    }));
  if (!member)
    return res
      .status(403)
      .json({ message: "Bạn không thuộc cuộc trò chuyện này" });
  req.conversationId = conversationId;
  next();
};

export const getMessages = async (req, res) => {
  const messages = await prisma.message.findMany({
    where: { conversationId: req.conversationId },
    orderBy: { id: "desc" },
    take: 50,
  });
  res.json({ data: messages.reverse() });
};

export const sendMessage = async (req, res) => {
  const content = String(req.body?.content ?? "").trim();
  if (!content) return res.status(400).json({ message: "Tin nhắn đang trống" });
  const message = await prisma.message.create({
    data: { content, senderId: req.userId, conversationId: req.conversationId },
  });
  const members = await prisma.member.findMany({
    where: { conversationId: req.conversationId },
  });
  await notify(members, "message:new", message);
  res.status(201).json({ data: message });
};

const notify = async (members, event, data) => {
  try {
    await pusher.trigger(
      members.map((m) => `private-user-${m.userId}`),
      event,
      data,
    );
  } catch (err) {
    console.error("Soketi:", err.message);
  }
};

export const addMembers = async (req, res) => {
  const { memberIds } = req.body ?? {};
  const ids = [
    ...new Set(Array.isArray(memberIds) ? memberIds.map(Number) : []),
  ].filter(Number.isInteger);

  const current = await prisma.conversation.findUnique({
    where: { id: req.conversationId },
  });
  if (
    current.type !== "GROUP" ||
    !ids.length ||
    (await prisma.user.count({ where: { id: { in: ids } } })) !== ids.length
  ) {
    return res.status(400).json({ message: "Không thể thêm thành viên" });
  }

  await prisma.member.createMany({
    data: ids.map((userId) => ({ userId, conversationId: req.conversationId })),
    skipDuplicates: true,
  });

  const conversation = await prisma.conversation.findUnique({
    where: { id: req.conversationId },
    include,
  });
  await notify(conversation.members, "conversation:new", {
    id: conversation.id,
  });
  res.json({ data: format(conversation) });
};
