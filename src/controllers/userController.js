import bcrypt from "bcryptjs";
import prisma from "../config/prisma.js";
import notify from "../utils/notify.js";
import { removeUpload } from "../middlewares/upload.js";

const select = {
  id: true,
  code: true,
  name: true,
  email: true,
  avatarUrl: true,
};

// báo cho những người chung cuộc trò chuyện để họ cập nhật tên, ảnh
const notifyContacts = async (userId) => {
  const members = await prisma.member.findMany({
    where: { conversation: { members: { some: { userId } } } },
    select: { userId: true },
    distinct: ["userId"],
  });
  await notify(members, "conversation:changed", {});
};

export const getUserByCode = async (req, res) => {
  const code = req.params.code.toUpperCase();
  const user = await prisma.user.findUnique({
    where: { code },
    select: { id: true, code: true, name: true, avatarUrl: true },
  });
  if (!user || user.id === req.userId) {
    return res.status(404).json({ message: "Không có người dùng" });
  }
  res.json({ data: user });
};

export const updateProfile = async (req, res) => {
  const name = String(req.body?.name ?? "").trim();
  if (!name || name.length > 50) {
    return res.status(400).json({ message: "Tên cần từ 1 đến 50 ký tự" });
  }
  const user = await prisma.user.update({
    where: { id: req.userId },
    data: { name },
    select,
  });
  await notifyContacts(req.userId);
  res.json({ data: user });
};

export const changePassword = async (req, res) => {
  const currentPassword = String(req.body?.currentPassword ?? "");
  const newPassword = String(req.body?.newPassword ?? "");
  if (newPassword.length < 6) {
    return res.status(400).json({ message: "Mật khẩu mới cần từ 6 ký tự" });
  }
  const user = await prisma.user.findUnique({ where: { id: req.userId } });
  if (!(await bcrypt.compare(currentPassword, user.password))) {
    return res.status(400).json({ message: "Mật khẩu hiện tại không đúng" });
  }
  await prisma.user.update({
    where: { id: req.userId },
    data: { password: await bcrypt.hash(newPassword, 10) },
  });
  res.json({ data: true });
};

export const updateAvatar = async (req, res) => {
  if (!req.file) return res.status(400).json({ message: "Chưa chọn ảnh" });
  const old = await prisma.user.findUnique({
    where: { id: req.userId },
    select: { avatarUrl: true },
  });
  const user = await prisma.user.update({
    where: { id: req.userId },
    data: { avatarUrl: `/uploads/${req.file.filename}` },
    select,
  });
  if (old?.avatarUrl) removeUpload(old.avatarUrl);
  await notifyContacts(req.userId);
  res.json({ data: user });
};
