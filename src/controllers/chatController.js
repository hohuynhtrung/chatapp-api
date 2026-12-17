import prisma from "../config/prisma.js";
import pusher from "../config/pusher.js";

const include = {
  members: { include: { user: { select: { id: true, name: true } } } },
  messages: { orderBy: { id: "desc" }, take: 1 },
};
const find = (id) => prisma.conversation.findUnique({ where: { id }, include });

const format = async ({ members, messages, ...c }, userId) => ({
  ...c,
  members: members.map((m) => ({
    ...m.user,
    lastReadMessageId: m.lastReadMessageId,
  })),
  lastMessage: messages[0] ?? null,
  unread: await prisma.message.count({
    where: {
      conversationId: c.id,
      senderId: { not: userId },
      id: {
        gt: members.find((m) => m.userId === userId)?.lastReadMessageId ?? 0,
      },
    },
  }),
});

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

const toIds = (value) =>
  [...new Set(Array.isArray(value) ? value.map(Number) : [])].filter(
    Number.isInteger,
  );
const usersExist = async (ids) =>
  (await prisma.user.count({ where: { id: { in: ids } } })) === ids.length;

export const getConversations = async (req, res) => {
  const rows = await prisma.conversation.findMany({
    where: { members: { some: { userId: req.userId } } },
    include,
  });
  const time = (c) => c.messages[0]?.createdAt ?? c.createdAt;
  rows.sort((a, b) => time(b) - time(a));
  res.json({ data: await Promise.all(rows.map((c) => format(c, req.userId))) });
};

export const createDirect = async (req, res) => {
  const userId = Number(req.body?.userId);
  if (
    !Number.isInteger(userId) ||
    userId === req.userId ||
    !(await usersExist([userId]))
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
  res.json({ data: await format(conversation, req.userId) });
};

export const createGroup = async (req, res) => {
  const name = String(req.body?.name ?? "").trim();
  const ids = toIds(req.body?.memberIds).filter((id) => id !== req.userId);
  if (!name || ids.length < 2 || !(await usersExist(ids))) {
    return res
      .status(400)
      .json({ message: "Nhóm cần có tên và ít nhất 2 người khác" });
  }
  const conversation = await prisma.conversation.create({
    data: {
      type: "GROUP",
      name,
      ownerId: req.userId,
      members: { create: [req.userId, ...ids].map((userId) => ({ userId })) },
    },
    include,
  });
  await notify(conversation.members, "conversation:changed", {});
  res.status(201).json({ data: await format(conversation, req.userId) });
};

export const requireMember = async (req, res, next) => {
  const id = Number(req.params.id);
  const conversation = Number.isInteger(id) ? await find(id) : null;
  if (!conversation?.members.some((m) => m.userId === req.userId)) {
    return res
      .status(403)
      .json({ message: "Bạn không thuộc cuộc trò chuyện này" });
  }
  req.conversation = conversation;
  next();
};

export const requireOwner = (req, res, next) => {
  if (
    req.conversation.type !== "GROUP" ||
    req.conversation.ownerId !== req.userId
  ) {
    return res
      .status(403)
      .json({ message: "Chỉ trưởng nhóm được làm việc này" });
  }
  next();
};

export const renameGroup = async (req, res) => {
  const name = String(req.body?.name ?? "").trim();
  if (!name) return res.status(400).json({ message: "Tên nhóm đang trống" });
  await prisma.conversation.update({
    where: { id: req.conversation.id },
    data: { name },
  });
  await notify(req.conversation.members, "conversation:changed", {});
  res.json({ data: true });
};

export const addMembers = async (req, res) => {
  const ids = toIds(req.body?.memberIds);
  if (!ids.length || !(await usersExist(ids))) {
    return res.status(400).json({ message: "Không thể thêm thành viên" });
  }
  await prisma.member.createMany({
    data: ids.map((userId) => ({
      userId,
      conversationId: req.conversation.id,
    })),
    skipDuplicates: true,
  });
  const { members } = await find(req.conversation.id);
  await notify(members, "conversation:changed", {});
  res.json({ data: true });
};

export const removeMember = async (req, res) => {
  const { id, type, ownerId, members } = req.conversation;
  const userId = Number(req.params.userId);
  if (type !== "GROUP" || !members.some((m) => m.userId === userId)) {
    return res.status(400).json({ message: "Không thể xóa thành viên" });
  }
  if (userId !== req.userId && ownerId !== req.userId) {
    return res
      .status(403)
      .json({ message: "Chỉ trưởng nhóm được xóa thành viên" });
  }
  await prisma.member.delete({
    where: { userId_conversationId: { userId, conversationId: id } },
  });
  if (userId === ownerId) {
    const nextOwner = members.find((m) => m.userId !== userId)?.userId ?? null;
    await prisma.conversation.update({
      where: { id },
      data: { ownerId: nextOwner },
    });
  }
  await notify(members, "conversation:changed", {});
  res.json({ data: true });
};

export const getMessages = async (req, res) => {
  const before = Number(req.query.before) || undefined;
  const rows = await prisma.message.findMany({
    where: {
      conversationId: req.conversation.id,
      id: before && { lt: before },
    },
    orderBy: { id: "desc" },
    take: 31,
  });
  res.json({
    data: { items: rows.slice(0, 30).reverse(), hasMore: rows.length > 30 },
  });
};

export const markRead = async (req, res) => {
  const { id, members, messages } = req.conversation;
  const messageId = messages[0]?.id ?? 0;
  const mine = members.find((m) => m.userId === req.userId);

  if (mine.lastReadMessageId !== messageId) {
    await prisma.member.update({
      where: {
        userId_conversationId: { userId: req.userId, conversationId: id },
      },
      data: { lastReadMessageId: messageId },
    });
    await notify(members, "conversation:read", {
      conversationId: id,
      userId: req.userId,
      messageId,
    });
  }
  res.json({ data: true });
};

export const sendMessage = async (req, res) => {
  const content = String(req.body?.content ?? "").trim();
  if (!content) return res.status(400).json({ message: "Tin nhắn đang trống" });
  const message = await prisma.message.create({
    data: {
      content,
      senderId: req.userId,
      conversationId: req.conversation.id,
    },
  });
  await notify(req.conversation.members, "message:new", message);
  res.status(201).json({ data: message });
};

export const sendTyping = async (req, res) => {
  const others = req.conversation.members.filter(
    (m) => m.userId !== req.userId,
  );
  await notify(others, "typing", {
    conversationId: req.conversation.id,
    userId: req.userId,
  });
  res.json({ data: true });
};
