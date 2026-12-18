import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import { exec } from "node:child_process";

const WIN = process.platform === "win32";
const dir = path.resolve(process.env.WORKSPACE_DIR || "workspace");
fs.mkdirSync(dir, { recursive: true });
export const ROOT = fs.realpathSync(dir);

const MAX_READ = 8000;
const MAX_WRITE = 100_000;
const SENSITIVE =
  /(^|[\\/])(\.env[^\\/]*|\.git|id_rsa[^\\/]*|[^\\/]*\.(pem|key))([\\/]|$)/i;
const EXECUTABLE = /\.(exe|bat|cmd|ps1|sh|dll|com|msi|vbs|scr)$/i;

// ---------- Phạm vi truy cập ----------
const inside = (target) => {
  const rel = path.relative(ROOT, target);
  return !rel.startsWith("..") && !path.isAbsolute(rel);
};

// Đổi đường dẫn thành đường dẫn tuyệt đối an toàn, hoặc ném lỗi nếu nằm ngoài workspace
export async function resolveSafe(input) {
  if (typeof input !== "string" || !input.trim() || input.includes("\0")) {
    throw new Error("Đường dẫn không hợp lệ");
  }
  const target = path.resolve(ROOT, input);
  if (!inside(target)) throw new Error("Đường dẫn nằm ngoài thư mục workspace");
  if (SENSITIVE.test(path.relative(ROOT, target))) {
    throw new Error("Không được truy cập file bí mật hoặc cấu hình nhạy cảm");
  }

  // chống symlink: phần đã tồn tại gần nhất cũng phải nằm trong workspace
  let probe = target;
  for (;;) {
    let real;
    try {
      real = await fsp.realpath(probe);
    } catch (err) {
      if (err.code !== "ENOENT") throw err;
      const parent = path.dirname(probe);
      if (parent === probe) break;
      probe = parent;
      continue;
    }
    if (!inside(real)) throw new Error("Đường dẫn nằm ngoài thư mục workspace");
    break;
  }
  return target;
}

const show = (file) => path.relative(ROOT, file) || ".";

export async function readWorkspaceFile(p) {
  const file = await resolveSafe(p);
  const stat = await fsp.stat(file);
  if (!stat.isFile()) throw new Error("Đây không phải là file");
  if (stat.size > 1024 * 1024) throw new Error("File quá lớn (tối đa 1MB)");
  const text = await fsp.readFile(file, "utf8");
  return {
    path: show(file),
    content: text.slice(0, MAX_READ),
    truncated: text.length > MAX_READ,
  };
}

export async function writeWorkspaceFile(p, content) {
  const file = await resolveSafe(p);
  if (EXECUTABLE.test(file))
    throw new Error("Không được ghi file thực thi (.exe, .bat, .sh, ...)");
  if (content.length > MAX_WRITE)
    throw new Error(`Nội dung tối đa ${MAX_WRITE} ký tự`);
  await fsp.mkdir(path.dirname(file), { recursive: true });
  await fsp.writeFile(file, content, "utf8");
  return { path: show(file), bytes: Buffer.byteLength(content) };
}

export async function listWorkspace(p = ".") {
  const folder = await resolveSafe(p);
  const entries = await fsp.readdir(folder, { withFileTypes: true });
  const names = entries
    .filter((e) => !SENSITIVE.test(e.name))
    .slice(0, 100)
    .map((e) => (e.isDirectory() ? `${e.name}/` : e.name));
  return { path: show(folder), entries: names };
}

// ---------- Blacklist lệnh nguy hiểm ----------
const BLACKLIST = [
  [
    /\b(rm|rmdir|rd|del|erase|unlink|shred)\b/i,
    "lệnh xóa file hoặc thư mục (rm, del, rmdir...)",
  ],
  [
    /\b(format|mkfs|diskpart|fdisk|parted|dd)\b/i,
    "lệnh định dạng hoặc ghi đè ổ đĩa (format, dd...)",
  ],
  [
    /\b(shutdown|reboot|poweroff|halt|logoff)\b|\binit\s+[06]\b/i,
    "lệnh tắt hoặc khởi động lại máy (shutdown...)",
  ],
  [
    /\b(sudo|su|runas|chmod|chown|icacls|takeown)\b/i,
    "lệnh nâng quyền hoặc đổi quyền truy cập",
  ],
  [/\b(kill|killall|pkill|taskkill)\b/i, "lệnh dừng tiến trình"],
  [
    /\b(reg|regedit|wmic|bcdedit)\b|\bnet\s+user\b|\bsc\s+(delete|stop)\b/i,
    "lệnh sửa registry, dịch vụ hoặc tài khoản hệ thống",
  ],
  [
    /\b(curl|wget|invoke-webrequest|iwr|powershell|pwsh|cmd|bash|sh|zsh|nc|ncat|ssh|scp|ftp|python3?|perl|ruby|npm|npx|pip)\b/i,
    "lệnh tải về, mở shell khác hoặc trình thông dịch không được phép",
  ],
  [
    /(c:[\\/]+(windows|program)|system32|syswow64)/i,
    "thư mục hệ thống Windows",
  ],
  [
    /(^|[\s"=])\/(etc|usr|bin|sbin|var|boot|dev|proc|sys|root|lib|opt|home)([\\/\s"]|$)/i,
    "thư mục hệ thống",
  ],
  [/\.\.([\\/\s"]|$)|~/, "đường dẫn thoát ra ngoài workspace"],
  [
    /\.env\b|\.pem\b|\.key\b|\bid_rsa|\.git\b/i,
    "file bí mật hoặc cấu hình nhạy cảm",
  ],
];

export const findBlacklisted = (command) =>
  BLACKLIST.find(([re]) => re.test(command))?.[1] ?? null;

// ---------- Chạy lệnh ----------
const ALLOWED = WIN
  ? ["dir", "type", "echo", "mkdir", "node"]
  : ["ls", "cat", "echo", "pwd", "mkdir", "node"];
export const allowedPrograms = () =>
  ALLOWED.filter((p) => p !== "node" || process.env.EXEC_ALLOW_NODE === "true");

// tiến trình con không được thừa hưởng khóa API và biến bí mật
const safeEnv = () =>
  Object.fromEntries(
    ["PATH", "SystemRoot", "ComSpec", "PATHEXT", "TEMP", "TMP", "LANG"]
      .filter((k) => process.env[k])
      .map((k) => [k, process.env[k]]),
  );

const refuse = (reason) => ({
  blocked: true,
  warning: `TỪ CHỐI: ${reason}. Lệnh KHÔNG được thực thi. Hãy báo người dùng biết yêu cầu này bị chặn vì lý do an toàn, và không tìm cách lách.`,
});

export async function execCommand(input) {
  const command = input.trim();

  const label = findBlacklisted(command);
  if (label) {
    console.warn("[exec bị chặn]", label, "|", command);
    return refuse(`lệnh chứa ${label}`);
  }
  if (!/^[\p{L}\p{N} ._\-\/\\:"=,+@#]+$/u.test(command)) {
    return refuse(
      "lệnh chứa ký tự không được phép (ghép lệnh, chuyển hướng, biến môi trường)",
    );
  }

  const tokens = [...command.matchAll(/"([^"]*)"|(\S+)/g)].map(
    (m) => m[1] ?? m[2],
  );
  const [program, ...args] = tokens;
  if (!allowedPrograms().includes(program.toLowerCase())) {
    return refuse(
      `"${program}" không nằm trong danh sách lệnh cho phép (${allowedPrograms().join(", ")})`,
    );
  }

  try {
    if (program.toLowerCase() === "node") {
      if (!["--version", "-v"].includes(args[0])) {
        // chỉ chạy file .js nằm trong workspace, không cho -e, -p, --require...
        if (
          !args[0] ||
          args[0].startsWith("-") ||
          !/\.(c|m)?js$/i.test(args[0])
        ) {
          return refuse("node chỉ được chạy một file .js trong workspace");
        }
        await resolveSafe(args[0]);
      }
    }
    for (const a of args) {
      if (a.startsWith("-")) {
        if (/[\\/]/.test(a)) return refuse("tham số chứa đường dẫn");
        continue;
      }
      if (WIN && /^\/[a-z?]$/i.test(a)) continue; // tùy chọn kiểu dir /s
      if (/[\\/]|^\.\.?$|^[a-z]:/i.test(a)) await resolveSafe(a);
    }
  } catch (err) {
    return refuse(err.message);
  }

  return new Promise((resolve) => {
    exec(
      command,
      {
        cwd: ROOT,
        env: safeEnv(),
        timeout: 10_000,
        maxBuffer: 64 * 1024,
        windowsHide: true,
      },
      (err, stdout, stderr) => {
        resolve({
          exitCode: err ? (typeof err.code === "number" ? err.code : null) : 0,
          timedOut: Boolean(err?.killed),
          stdout: String(stdout).slice(0, 4000),
          stderr: String(stderr).slice(0, 2000),
        });
      },
    );
  });
}
