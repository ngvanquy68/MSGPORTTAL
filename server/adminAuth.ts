import { createHash, randomBytes, randomUUID, scrypt, timingSafeEqual } from "node:crypto";
import type { Request, Response } from "express";
import { Pool } from "pg";
import { parse as parseCookies } from "cookie";
import { getPostgresSslConfig } from "./postgresSsl";

const SESSION_COOKIE = "moloi_admin_session";
const SESSION_TTL_MS = 12 * 60 * 60 * 1000;
const PASSWORD_KEY_LENGTH = 64;
const DUMMY_SALT = Buffer.alloc(16);
const SCRYPT_OPTIONS = { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };

export type AdminRole = "super_admin" | "group_manager" | "checklist_admin";
type AdminAccount = {
  id: string;
  email: string;
  name: string;
  role: AdminRole;
  groups: string[];
};

let pool: Pool | undefined;

function getPool() {
  if (!pool) {
    const connectionString = process.env.DATABASE_URL;
    if (!connectionString) {
      throw new Error("DATABASE_URL must point to a PostgreSQL database");
    }
    if (!/^postgres(ql)?:\/\//i.test(connectionString)) {
      throw new Error("DATABASE_URL must use the PostgreSQL protocol");
    }
    const ssl = getPostgresSslConfig();
    pool = new Pool({
      connectionString,
      max: 10,
      idleTimeoutMillis: 240_000,
      ...(ssl ? { ssl } : {}),
    });
  }
  return pool;
}

function deriveKey(password: string, salt: Buffer): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(password, salt, PASSWORD_KEY_LENGTH, SCRYPT_OPTIONS, (error, key) => {
      if (error) reject(error);
      else resolve(key as Buffer);
    });
  });
}

export async function hashAdminPassword(password: string) {
  if (password.length < 12 || password.length > 1024) {
    throw new Error("Mật khẩu phải có từ 12 đến 1024 ký tự.");
  }
  const salt = randomBytes(16);
  const derivedKey = await deriveKey(password, salt);
  return `scrypt$1$${salt.toString("base64")}$${derivedKey.toString("base64")}`;
}

export async function verifyAdminPassword(password: string, storedHash: string | null) {
  const parts = storedHash?.split("$");
  const validFormat =
    parts?.length === 4 &&
    parts[0] === "scrypt" &&
    parts[1] === "1" &&
    parts[2] &&
    parts[3];
  const salt = validFormat ? Buffer.from(parts[2], "base64") : DUMMY_SALT;
  const expected = validFormat ? Buffer.from(parts[3], "base64") : Buffer.alloc(PASSWORD_KEY_LENGTH);
  const actual = await deriveKey(password, salt);
  return Boolean(validFormat && expected.length === actual.length && timingSafeEqual(expected, actual));
}

function tokenHash(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

function getCookieToken(req: Request) {
  return parseCookies(req.headers.cookie ?? "")[SESSION_COOKIE];
}

function sessionCookieOptions() {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax" as const,
    path: "/",
    maxAge: SESSION_TTL_MS,
  };
}

function hasSameOrigin(req: Request) {
  const origin = req.get("origin");
  if (!origin) return true;
  try {
    return new URL(origin).host.toLowerCase() === req.get("host")?.toLowerCase();
  } catch {
    return false;
  }
}

async function getAccountBySessionToken(token: string): Promise<AdminAccount | null> {
  const result = await getPool().query<{
    id: string;
    email: string;
    display_name: string;
    role: AdminRole;
    groups: string[] | null;
  }>(
    `SELECT a.id, a.email, a.display_name, a.role,
       COALESCE(
         (SELECT array_agg(g.name ORDER BY g.name)
          FROM group_permissions gp
          JOIN onboarding_groups g ON g.id = gp.group_id
          WHERE gp.user_id = a.id AND gp.can_manage AND g.is_active),
         ARRAY[]::text[]
       ) AS groups
     FROM admin_sessions s
     JOIN admin_users a ON a.id = s.admin_user_id
     WHERE s.token_hash = $1 AND s.expires_at > NOW() AND a.is_active`,
    [tokenHash(token)],
  );
  const row = result.rows[0];
  if (!row) return null;
  return {
    id: row.id,
    email: row.email,
    name: row.display_name,
    role: row.role,
    groups: row.role === "super_admin" ? ["Tất cả nhóm"] : row.groups ?? [],
  };
}

export async function loginAdmin(
  email: string,
  password: string,
  res: Response,
): Promise<AdminAccount | null> {
  const normalizedEmail = email.trim().toLowerCase();
  const result = await getPool().query<{
    id: string;
    email: string;
    display_name: string;
    role: AdminRole;
    password_hash: string | null;
    is_active: boolean;
  }>(
    `SELECT id, email, display_name, role, password_hash, is_active
     FROM admin_users WHERE lower(email) = $1 LIMIT 1`,
    [normalizedEmail],
  );
  const candidate = result.rows[0];
  const passwordMatches = await verifyAdminPassword(password, candidate?.password_hash ?? null);
  if (!candidate || !candidate.is_active || !passwordMatches) return null;

  const token = randomBytes(32).toString("base64url");
  await getPool().query(
    `INSERT INTO admin_sessions (token_hash, admin_user_id, expires_at)
     VALUES ($1, $2, NOW() + INTERVAL '12 hours')`,
    [tokenHash(token), candidate.id],
  );
  const account = await getAccountBySessionToken(token);
  if (!account) throw new Error("New admin session could not be loaded");
  res.cookie(SESSION_COOKIE, token, sessionCookieOptions());
  return account;
}

export async function getCurrentAdmin(req: Request) {
  const token = getCookieToken(req);
  if (!token) return null;
  return getAccountBySessionToken(token);
}

export async function logoutAdmin(req: Request, res: Response) {
  const token = getCookieToken(req);
  if (token) {
    await getPool().query("DELETE FROM admin_sessions WHERE token_hash = $1", [tokenHash(token)]);
  }
  res.clearCookie(SESSION_COOKIE, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
  });
}

export async function createAdminAccount(options: {
  email: string;
  name: string;
  password: string;
  role: AdminRole;
}) {
  const email = options.email.trim().toLowerCase();
  const name = options.name.trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 320) {
    throw new Error("ADMIN_EMAIL must be a valid email address.");
  }
  if (!name || name.length > 160) {
    throw new Error("ADMIN_NAME must contain 1 to 160 characters.");
  }
  const passwordHash = await hashAdminPassword(options.password);
  await getPool().query(
    `INSERT INTO admin_users (id, email, display_name, role, password_hash)
     VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT (email) DO UPDATE
       SET display_name = EXCLUDED.display_name,
           password_hash = EXCLUDED.password_hash,
           is_active = TRUE,
           updated_at = NOW()`,
    [randomUUID(), email, name, options.role, passwordHash],
  );
  await getPool().query(
    `DELETE FROM admin_sessions
     WHERE admin_user_id = (SELECT id FROM admin_users WHERE email = $1)`,
    [email],
  );
}

export async function closeAdminAuthPool() {
  if (pool) {
    await pool.end();
    pool = undefined;
  }
}

export function registerAdminAuthRoutes(app: import("express").Express) {
  app.post("/api/admin/auth/login", async (req, res) => {
    res.set("Cache-Control", "no-store");
    if (!hasSameOrigin(req)) {
      res.status(403).json({ error: "Yêu cầu không hợp lệ." });
      return;
    }
    const email = req.body?.email;
    const password = req.body?.password;
    if (
      typeof email !== "string" ||
      typeof password !== "string" ||
      email.length > 320 ||
      password.length > 1024
    ) {
      res.status(400).json({ error: "Vui lòng nhập email và mật khẩu hợp lệ." });
      return;
    }

    try {
      const account = await loginAdmin(email, password, res);
      if (!account) {
        res.status(401).json({ error: "Email hoặc mật khẩu không chính xác." });
        return;
      }
      res.json(account);
    } catch (error) {
      console.error("[Admin auth] Login failed:", error);
      res.status(503).json({ error: "Không thể đăng nhập lúc này. Hãy kiểm tra cấu hình PostgreSQL." });
    }
  });

  app.get("/api/admin/auth/me", async (req, res) => {
    res.set("Cache-Control", "no-store");
    try {
      const account = await getCurrentAdmin(req);
      if (!account) {
        res.status(401).json({ error: "Chưa đăng nhập." });
        return;
      }
      res.json(account);
    } catch (error) {
      console.error("[Admin auth] Session lookup failed:", error);
      res.status(503).json({ error: "Không thể kiểm tra phiên đăng nhập. Hãy kiểm tra cấu hình PostgreSQL." });
    }
  });

  app.post("/api/admin/auth/logout", async (req, res) => {
    if (!hasSameOrigin(req)) {
      res.status(403).json({ error: "Yêu cầu không hợp lệ." });
      return;
    }
    try {
      await logoutAdmin(req, res);
      res.status(204).end();
    } catch (error) {
      console.error("[Admin auth] Logout failed:", error);
      res.status(503).json({ error: "Không thể đăng xuất lúc này." });
    }
  });
}
