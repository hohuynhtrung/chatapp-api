import prisma from "../config/prisma.js";
import createCode from "../utils/createCode.js";

const users = await prisma.user.findMany({ where: { code: null } });
for (const user of users) {
  await prisma.user.update({
    where: { id: user.id },
    data: { code: createCode() },
  });
}
console.log(`Đã cấp ID cho ${users.length} tài khoản`);
await prisma.$disconnect();
