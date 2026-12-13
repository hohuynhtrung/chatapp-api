import { randomInt } from "node:crypto";

const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";

export default function createCode() {
  let code;
  do {
    code = Array.from(
      { length: 10 },
      () => chars[randomInt(chars.length)],
    ).join("");
  } while (!/[A-Z]/.test(code) || !/\d/.test(code));
  return code;
}
