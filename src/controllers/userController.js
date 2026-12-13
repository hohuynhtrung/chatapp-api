import prisma from "../config/prisma.js";

export const getUserByCode = async (req, res) => {
  const code = req.params.code.toUpperCase();
  const user = await prisma.user.findUnique({
    where: { code },
    select: { id: true, code: true, name: true },
  });
  if (!user || user.id === req.userId) {
    return res.status(404).json({ message: "Không có người dùng" });
  }
  res.json({ data: user });
};
