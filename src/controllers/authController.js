import crypto from "node:crypto";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import prisma from "../config/prisma.js";
import createCode from "../utils/createCode.js";

const ACCESS_TTL = "15m";
const REFRESH_MS = 7 * 24 * 60 * 60 * 1000;
const COOKIE = "refreshToken";
const cookieOptions = {
  httpOnly: true,
  sameSite: "lax",
  secure: process.env.NODE_ENV === "production",
  path: "/api/auth",
};

const hash = (token) => crypto.createHash("sha256").update(token).digest("hex");
const publicUser = ({ id, code, name, email, avatarUrl }) => ({
  id,
  code,
  name,
  email,
  avatarUrl,
});

// tạo cặp token mới: refresh token vào cookie, access token trả về JSON
async function startSession(res, user) {
  const refreshToken = crypto.randomBytes(48).toString("hex");
  await prisma.refreshToken.deleteMany({
    where: { userId: user.id, expiresAt: { lt: new Date() } },
  });
  await prisma.refreshToken.create({
    data: {
      tokenHash: hash(refreshToken),
      userId: user.id,
      expiresAt: new Date(Date.now() + REFRESH_MS),
    },
  });
  res.cookie(COOKIE, refreshToken, { ...cookieOptions, maxAge: REFRESH_MS });
  return {
    user: publicUser(user),
    token: jwt.sign({ userId: user.id }, process.env.JWT_SECRET, {
      expiresIn: ACCESS_TTL,
    }),
  };
}

export const register = async (req, res) => {
  const { name, email, password } = req.body ?? {};
  if (!name?.trim() || !email?.trim() || !password || password.length < 6) {
    return res
      .status(400)
      .json({ message: "Nhập đủ họ tên, email và mật khẩu từ 6 ký tự" });
  }
  if (await prisma.user.findUnique({ where: { email } })) {
    return res.status(409).json({ message: "Email đã được sử dụng" });
  }
  const user = await prisma.user.create({
    data: {
      code: createCode(),
      name: name.trim(),
      email,
      password: await bcrypt.hash(password, 10),
    },
  });
  res.status(201).json({ data: await startSession(res, user) });
};

export const login = async (req, res) => {
  const { email, password } = req.body ?? {};
  const user = email
    ? await prisma.user.findUnique({ where: { email } })
    : null;
  if (!user || !(await bcrypt.compare(password ?? "", user.password))) {
    return res.status(401).json({ message: "Email hoặc mật khẩu không đúng" });
  }
  res.json({ data: await startSession(res, user) });
};

export const refresh = async (req, res) => {
  const raw = req.cookies?.[COOKIE];
  const stored = raw
    ? await prisma.refreshToken.findUnique({
        where: { tokenHash: hash(raw) },
        include: { user: true },
      })
    : null;

  // deleteMany để chỉ một request thắng khi có nhiều request cùng làm mới
  const claimed =
    stored && stored.expiresAt > new Date()
      ? (await prisma.refreshToken.deleteMany({ where: { id: stored.id } }))
          .count
      : 0;

  if (!claimed) {
    if (stored)
      await prisma.refreshToken.deleteMany({ where: { id: stored.id } });
    res.clearCookie(COOKIE, cookieOptions);
    return res.status(401).json({ message: "Phiên đăng nhập đã hết hạn" });
  }
  res.json({ data: await startSession(res, stored.user) });
};

export const logout = async (req, res) => {
  const raw = req.cookies?.[COOKIE];
  if (raw)
    await prisma.refreshToken.deleteMany({ where: { tokenHash: hash(raw) } });
  res.clearCookie(COOKIE, cookieOptions);
  res.json({ data: true });
};

export const getMe = async (req, res) => {
  const user = await prisma.user.findUnique({
    where: { id: req.userId },
    select: { id: true, code: true, name: true, email: true, avatarUrl: true },
  });
  if (!user)
    return res.status(401).json({ message: "Tài khoản không tồn tại" });
  res.json({ data: user });
};
