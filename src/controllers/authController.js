import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import prisma from "../config/prisma.js";
import createCode from "../utils/createCode.js";

const toAuthData = ({ id, code, name, email, avatarUrl }) => ({
  user: { id, code, name, email, avatarUrl },
  token: jwt.sign({ userId: id }, process.env.JWT_SECRET, { expiresIn: "1d" }),
});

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
  res.status(201).json({ data: toAuthData(user) });
};

export const login = async (req, res) => {
  const { email, password } = req.body ?? {};
  const user = email
    ? await prisma.user.findUnique({ where: { email } })
    : null;
  if (!user || !(await bcrypt.compare(password ?? "", user.password))) {
    return res.status(401).json({ message: "Email hoặc mật khẩu không đúng" });
  }
  res.json({ data: toAuthData(user) });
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
