import prisma from "../config/prisma.js";

const groups = await prisma.conversation.findMany({
  where: { type: "GROUP", ownerId: null },
  include: { members: { orderBy: { userId: "asc" }, take: 1 } },
});
for (const g of groups) {
  await prisma.conversation.update({
    where: { id: g.id },
    data: { ownerId: g.members[0]?.userId },
  });
}
await prisma.$disconnect();
