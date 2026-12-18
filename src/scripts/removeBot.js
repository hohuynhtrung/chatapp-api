import prisma from "../config/prisma.js";

const bot = await prisma.user.findFirst({ where: { isBot: true } });
if (bot) {
  const rows = await prisma.member.findMany({
    where: { userId: bot.id },
    select: { conversationId: true },
  });
  const ids = rows.map((r) => r.conversationId);
  await prisma.$transaction([
    prisma.message.deleteMany({ where: { conversationId: { in: ids } } }),
    prisma.member.deleteMany({ where: { conversationId: { in: ids } } }),
    prisma.conversation.deleteMany({ where: { id: { in: ids } } }),
    prisma.user.delete({ where: { id: bot.id } }),
  ]);
  console.log("Đã xóa bot cũ");
}
await prisma.$disconnect();
