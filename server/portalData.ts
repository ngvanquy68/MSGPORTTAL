import { randomUUID } from "node:crypto";
import express, { type Express, type NextFunction, type Request, type Response } from "express";
import { Pool, type PoolClient } from "pg";
import { getCurrentAdmin, hashAdminPassword } from "./adminAuth";
import { getPostgresSslConfig } from "./postgresSsl";

type AdminSession = NonNullable<Awaited<ReturnType<typeof getCurrentAdmin>>>;
type PortalItem = {
  id: string;
  title: string;
  kind: "text" | "pdf" | "image";
  desc: string;
  body?: string;
  src?: string;
  updated: string;
};
type PortalGroup = {
  id: string;
  name: string;
  slug: string;
  people: number;
  tone: "mint" | "blue" | "lavender";
  items: PortalItem[];
};
type LegacyChatMessage = {
  id: string;
  conversationId?: string;
  group: string;
  sender: "visitor" | "admin";
  text: string;
  time: string;
};

class HttpError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
  }
}

const CONTENT_BUCKET = "onboarding-content";
const MAX_CONTENT_FILE_SIZE = 20 * 1024 * 1024;
const parseContentUploadBody = express.raw({ type: () => true, limit: "20mb" });

const contentFileFormats = {
  "application/pdf": {
    extension: "pdf",
    matches: (data: Buffer) => data.subarray(0, 5).toString("ascii") === "%PDF-",
  },
  "image/jpeg": {
    extension: "jpg",
    matches: (data: Buffer) => data[0] === 0xff && data[1] === 0xd8 && data[2] === 0xff,
  },
  "image/png": {
    extension: "png",
    matches: (data: Buffer) => data.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])),
  },
  "image/gif": {
    extension: "gif",
    matches: (data: Buffer) => ["GIF87a", "GIF89a"].includes(data.subarray(0, 6).toString("ascii")),
  },
  "image/webp": {
    extension: "webp",
    matches: (data: Buffer) =>
      data.subarray(0, 4).toString("ascii") === "RIFF" &&
      data.subarray(8, 12).toString("ascii") === "WEBP",
  },
} as const;

export function validateContentUpload(data: unknown, contentType: string | undefined) {
  if (!Buffer.isBuffer(data) || data.length === 0) {
    throw new HttpError(400, "Tệp tải lên bị trống hoặc không hợp lệ.");
  }
  if (data.length > MAX_CONTENT_FILE_SIZE) {
    throw new HttpError(413, "Kích thước tệp không được vượt quá 20 MB.");
  }

  const mimeType = contentType?.split(";")[0].trim().toLowerCase() as keyof typeof contentFileFormats | undefined;
  const format = mimeType ? contentFileFormats[mimeType] : undefined;
  if (!mimeType || !format || !format.matches(data)) {
    throw new HttpError(415, "Chỉ chấp nhận PDF hoặc ảnh JPG, PNG, GIF và WebP hợp lệ.");
  }

  return { data, mimeType, extension: format.extension };
}

function getSupabaseStorageConfig() {
  const projectUrl = process.env.SUPABASE_URL?.trim();
  const apiKey = process.env.SUPABASE_SECRET_KEY?.trim() || process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!projectUrl || !apiKey) {
    throw new HttpError(503, "Máy chủ chưa cấu hình SUPABASE_URL và khóa bí mật Supabase.");
  }

  let url: URL;
  try {
    url = new URL(projectUrl);
  } catch {
    throw new HttpError(503, "SUPABASE_URL không hợp lệ.");
  }
  if (url.protocol !== "https:") {
    throw new HttpError(503, "SUPABASE_URL phải sử dụng HTTPS.");
  }
  return { baseUrl: projectUrl.replace(/\/+$/, ""), apiKey };
}

function parseContentUploadRequest(req: Request, res: Response, next: NextFunction) {
  parseContentUploadBody(req, res, error => {
    if (!error) {
      next();
      return;
    }
    const status = typeof error === "object" && error !== null && "status" in error &&
      typeof error.status === "number" && error.status === 413 ? 413 : 400;
    res.status(status).json({
      error: status === 413
        ? "Kích thước tệp không được vượt quá 20 MB."
        : "Không thể đọc tệp tải lên.",
    });
  });
}

async function uploadContentFile(groupId: string, data: Buffer, mimeType: string, extension: string) {
  const { baseUrl, apiKey } = getSupabaseStorageConfig();
  const objectPath = `${groupId}/${randomUUID()}.${extension}`;
  const encodedPath = objectPath.split("/").map(encodeURIComponent).join("/");
  const response = await fetch(`${baseUrl}/storage/v1/object/${CONTENT_BUCKET}/${encodedPath}`, {
    method: "POST",
    headers: {
      apikey: apiKey,
      ...(apiKey.startsWith("sb_secret_") ? {} : { Authorization: `Bearer ${apiKey}` }),
      "Content-Type": mimeType,
      "Cache-Control": "3600",
    },
    body: new Blob([Uint8Array.from(data)], { type: mimeType }),
  });
  if (!response.ok) {
    console.error(`[Supabase Storage] Upload failed with status ${response.status}`);
    throw new HttpError(502, "Không thể tải tệp lên Supabase Storage. Hãy kiểm tra bucket onboarding-content.");
  }
  return `${baseUrl}/storage/v1/object/public/${CONTENT_BUCKET}/${encodedPath}`;
}

let pool: Pool | undefined;

function getPool() {
  if (!pool) {
    const connectionString = process.env.DATABASE_URL;
    if (!connectionString) throw new Error("DATABASE_URL is not configured");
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

export async function ensureChatVisitorSessions() {
  await getPool().query(`
    ALTER TABLE chat_conversations
      ADD COLUMN IF NOT EXISTS visitor_session_id VARCHAR(128)
  `);
  await getPool().query(`
    CREATE UNIQUE INDEX IF NOT EXISTS idx_chat_conversations_visitor_session
      ON chat_conversations (group_id, visitor_session_id)
      WHERE visitor_session_id IS NOT NULL
  `);
}

function requestIsSameOrigin(req: Request) {
  const origin = req.get("origin");
  if (!origin) return true;
  try {
    return new URL(origin).host.toLowerCase() === req.get("host")?.toLowerCase();
  } catch {
    return false;
  }
}

function respondError(res: Response, error: unknown, operation: string) {
  if (error instanceof HttpError) {
    res.status(error.status).json({ error: error.message });
    return;
  }
  console.error(`[Portal data] ${operation} failed:`, error);
  res.status(500).json({ error: "Không thể lưu hoặc tải dữ liệu từ PostgreSQL lúc này." });
}

async function requireAdmin(req: Request, res: Response): Promise<AdminSession | null> {
  const admin = await getCurrentAdmin(req);
  if (!admin) {
    res.status(401).json({ error: "Chưa đăng nhập." });
    return null;
  }
  return admin;
}

function requireSuperAdmin(admin: AdminSession) {
  if (admin.role !== "super_admin") {
    throw new HttpError(403, "Chỉ Super Admin được quản lý tài khoản quản trị.");
  }
}

function validateString(value: unknown, label: string, maxLength: number) {
  if (typeof value !== "string" || !value.trim() || value.length > maxLength) {
    throw new HttpError(400, `${label} không hợp lệ.`);
  }
  return value.trim();
}

function parseGroups(value: unknown): PortalGroup[] {
  if (!Array.isArray(value) || value.length > 200) {
    throw new HttpError(400, "Danh sách nhóm không hợp lệ.");
  }

  const groupIds = new Set<string>();
  const slugs = new Set<string>();
  const itemIds = new Set<string>();
  return value.map((rawGroup, groupIndex) => {
    if (!rawGroup || typeof rawGroup !== "object") {
      throw new HttpError(400, `Nhóm ${groupIndex + 1} không hợp lệ.`);
    }
    const group = rawGroup as Record<string, unknown>;
    const id = validateString(group.id, "Mã nhóm", 80);
    const name = validateString(group.name, "Tên nhóm", 160);
    const slug = validateString(group.slug, "Đường dẫn nhóm", 180);
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) {
      throw new HttpError(400, "Đường dẫn nhóm chỉ được gồm chữ thường, số và dấu gạch ngang.");
    }
    if (groupIds.has(id) || slugs.has(slug)) {
      throw new HttpError(400, "Danh sách có mã hoặc đường dẫn nhóm bị trùng.");
    }
    groupIds.add(id);
    slugs.add(slug);

    const people = group.people ?? 0;
    const tone = group.tone ?? "mint";
    if (!Number.isInteger(people) || (people as number) < 0 || (people as number) > 1_000_000) {
      throw new HttpError(400, "Số thành viên trong nhóm không hợp lệ.");
    }
    if (tone !== "mint" && tone !== "blue" && tone !== "lavender") {
      throw new HttpError(400, "Màu nhóm không hợp lệ.");
    }
    if (!Array.isArray(group.items) || group.items.length > 500) {
      throw new HttpError(400, "Danh sách nội dung trong nhóm không hợp lệ.");
    }

    const items = group.items.map((rawItem, itemIndex): PortalItem => {
      if (!rawItem || typeof rawItem !== "object") {
        throw new HttpError(400, `Nội dung ${itemIndex + 1} trong nhóm ${name} không hợp lệ.`);
      }
      const item = rawItem as Record<string, unknown>;
      const itemId = validateString(item.id, "Mã nội dung", 80);
      if (itemIds.has(itemId)) throw new HttpError(400, "Mã nội dung bị trùng.");
      itemIds.add(itemId);

      const kind = item.kind;
      if (kind !== "text" && kind !== "pdf" && kind !== "image") {
        throw new HttpError(400, "Loại nội dung không hợp lệ.");
      }
      const title = validateString(item.title, "Tiêu đề", 240);
      const desc = typeof item.desc === "string" ? item.desc.trim().slice(0, 500) : "";
      const updated = typeof item.updated === "string" ? item.updated.trim().slice(0, 80) : "Vừa cập nhật";
      const body = typeof item.body === "string" ? item.body : undefined;
      const src = typeof item.src === "string" ? item.src.trim() : undefined;

      if (kind === "text" && (!body || body.length > 200_000)) {
        throw new HttpError(400, "Nội dung văn bản bị trống hoặc vượt quá giới hạn.");
      }
      if (kind !== "text") {
        let url: URL;
        try {
          url = new URL(src || "");
        } catch {
          throw new HttpError(400, "Tài liệu PDF hoặc hình ảnh cần có URL HTTPS hợp lệ.");
        }
        if (url.protocol !== "https:") {
          throw new HttpError(400, "Chỉ chấp nhận URL HTTPS cho PDF và hình ảnh.");
        }
      }

      return { id: itemId, title, kind, desc, updated, ...(body ? { body } : {}), ...(src ? { src } : {}) };
    });

    return { id, name, slug, people: people as number, tone, items };
  });
}

function parseLegacyChat(value: unknown): LegacyChatMessage[] {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.length > 10_000) {
    throw new HttpError(400, "Danh sách tin nhắn cũ không hợp lệ.");
  }
  const ids = new Set<string>();
  return value.map((raw, index) => {
    if (!raw || typeof raw !== "object") throw new HttpError(400, `Tin nhắn ${index + 1} không hợp lệ.`);
    const row = raw as Record<string, unknown>;
    const id = validateString(row.id, "Mã tin nhắn", 80);
    const group = validateString(row.group, "Nhóm tin nhắn", 160);
    const text = validateString(row.text, "Nội dung tin nhắn", 2_000);
    if (ids.has(id)) throw new HttpError(400, "Mã tin nhắn bị trùng.");
    ids.add(id);
    if (row.sender !== "visitor" && row.sender !== "admin") {
      throw new HttpError(400, "Người gửi tin nhắn không hợp lệ.");
    }
    return { id, group, sender: row.sender, text, time: typeof row.time === "string" ? row.time : "" };
  });
}

async function readGroups(
  db: Pool | PoolClient,
  admin?: AdminSession,
  slug?: string,
): Promise<PortalGroup[]> {
  const includeUnpublished = Boolean(admin);
  const scopeAll = !admin || admin.role === "super_admin";
  const result = await db.query<{
    group_id: string;
    group_legacy_id: string | null;
    group_name: string;
    group_slug: string;
    people_count: number;
    tone: PortalGroup["tone"];
    item_id: string | null;
    item_legacy_id: string | null;
    title: string | null;
    kind: PortalItem["kind"] | null;
    description: string | null;
    body: string | null;
    external_url: string | null;
    updated_label: string | null;
  }>(
    `SELECT g.id::text AS group_id, g.legacy_id AS group_legacy_id,
       g.name AS group_name, g.slug AS group_slug, g.people_count, g.tone,
       i.id::text AS item_id, i.legacy_id AS item_legacy_id, i.title, i.kind,
       i.description, i.body, i.external_url, i.updated_label
     FROM onboarding_groups g
     LEFT JOIN content_items i
       ON i.group_id = g.id AND ($1::boolean OR i.is_published = TRUE)
     WHERE g.is_active
       AND ($2::text IS NULL OR g.slug = $2)
       AND ($3::boolean OR EXISTS (
         SELECT 1 FROM group_permissions gp
         WHERE gp.user_id = $4 AND gp.group_id = g.id AND gp.can_manage
       ))
     ORDER BY g.created_at, g.name, i.sort_order, i.created_at`,
    [includeUnpublished, slug ?? null, scopeAll, admin?.id ?? null],
  );

  const groups = new Map<string, PortalGroup>();
  for (const row of result.rows) {
    let group = groups.get(row.group_id);
    if (!group) {
      group = {
        id: row.group_legacy_id ?? row.group_id,
        name: row.group_name,
        slug: row.group_slug,
        people: row.people_count,
        tone: row.tone,
        items: [],
      };
      groups.set(row.group_id, group);
    }
    if (!row.item_id || !row.title || !row.kind) continue;
    group.items.push({
      id: row.item_legacy_id ?? row.item_id,
      title: row.title,
      kind: row.kind,
      desc: row.description ?? "",
      updated: row.updated_label ?? "Vừa cập nhật",
      ...(row.body ? { body: row.body } : {}),
      ...(row.external_url ? { src: row.external_url } : {}),
    });
  }
  return [...groups.values()];
}

async function findGroupId(db: Pool | PoolClient, id: string, slug?: string) {
  const result = await db.query<{ id: string }>(
    `SELECT id::text AS id FROM onboarding_groups
     WHERE legacy_id = $1 OR id::text = $1 OR ($2::text IS NOT NULL AND slug = $2)
     ORDER BY CASE WHEN legacy_id = $1 THEN 0 WHEN id::text = $1 THEN 1 ELSE 2 END
     LIMIT 1`,
    [id, slug ?? null],
  );
  return result.rows[0]?.id ?? null;
}

async function assertCanManageGroup(db: Pool | PoolClient, admin: AdminSession, groupId: string) {
  if (admin.role === "super_admin") return;
  const result = await db.query(
    `SELECT 1 FROM group_permissions
     WHERE user_id = $1 AND group_id = $2::uuid AND can_manage`,
    [admin.id, groupId],
  );
  if (!result.rowCount) throw new HttpError(403, "Bạn không được phân quyền quản lý nhóm này.");
}

async function saveGroups(
  admin: AdminSession,
  groups: PortalGroup[],
  mode: "import" | "sync",
) {
  const db = getPool();
  const client = await db.connect();
  try {
    await client.query("BEGIN");
    for (const group of groups) {
      let existingId = await findGroupId(client, group.id, group.slug);
      if (existingId) {
        await assertCanManageGroup(client, admin, existingId);
        await client.query(
          `UPDATE onboarding_groups
           SET legacy_id = COALESCE(legacy_id, $2), name = $3, slug = $4,
               people_count = $5, tone = $6, updated_at = NOW()
           WHERE id = $1::uuid`,
          [existingId, group.id, group.name, group.slug, group.people, group.tone],
        );
      } else {
        if (admin.role !== "super_admin") {
          throw new HttpError(403, "Chỉ Super Admin được tạo nhóm mới.");
        }
        existingId = randomUUID();
        await client.query(
          `INSERT INTO onboarding_groups
             (id, legacy_id, name, slug, people_count, tone)
           VALUES ($1, $2, $3, $4, $5, $6)`,
          [existingId, group.id, group.name, group.slug, group.people, group.tone],
        );
      }

      const incomingItemIds: string[] = [];
      for (let index = 0; index < group.items.length; index += 1) {
        const item = group.items[index];
        incomingItemIds.push(item.id);
        const found = await client.query<{ id: string }>(
          `SELECT id::text AS id FROM content_items
           WHERE legacy_id = $1 OR id::text = $1
              OR (group_id = $2::uuid AND title = $3)
           ORDER BY CASE WHEN legacy_id = $1 THEN 0 WHEN id::text = $1 THEN 1 ELSE 2 END
           LIMIT 1 FOR UPDATE`,
          [item.id, existingId, item.title],
        );
        const itemDbId = found.rows[0]?.id ?? randomUUID();
        const body = item.kind === "text" ? item.body ?? "" : null;
        const externalUrl = item.kind === "text" ? null : item.src ?? null;
        const values = [
          itemDbId,
          item.id,
          existingId,
          item.title,
          item.desc,
          item.kind,
          body,
          externalUrl,
          item.updated,
          index,
        ];
        if (found.rows[0]) {
          await client.query(
            `UPDATE content_items
             SET legacy_id = COALESCE(legacy_id, $2), group_id = $3::uuid,
                 title = $4, description = $5,
                 kind = $6, body = $7, external_url = $8, updated_label = $9,
                 sort_order = $10, is_published = TRUE, updated_at = NOW()
             WHERE id = $1::uuid`,
            values,
          );
        } else {
          await client.query(
            `INSERT INTO content_items
               (id, legacy_id, group_id, title, description, kind, body,
                external_url, updated_label, sort_order, is_published)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, TRUE)`,
            values,
          );
        }
      }

      if (mode === "sync") {
        await client.query(
          `DELETE FROM content_items
           WHERE group_id = $1::uuid AND legacy_id IS NOT NULL
             AND NOT (legacy_id = ANY($2::text[]))`,
          [existingId, incomingItemIds],
        );
      }
    }
    await client.query("COMMIT");
    return await readGroups(db, admin);
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}

async function importChatMessages(admin: AdminSession, messages: LegacyChatMessage[]) {
  if (!messages.length) return;
  const client = await getPool().connect();
  try {
    await client.query("BEGIN");
    for (const message of messages) {
      const groupResult = await client.query<{ id: string }>(
        "SELECT id::text AS id FROM onboarding_groups WHERE name = $1 OR slug = $1 LIMIT 1",
        [message.group],
      );
      const groupId = groupResult.rows[0]?.id;
      if (!groupId) continue;
      const conversation = await client.query<{ id: string }>(
        `INSERT INTO chat_conversations (id, group_id, visitor_name, is_shared)
         VALUES ($1, $2::uuid, NULL, TRUE)
         ON CONFLICT (group_id) WHERE is_shared
         DO UPDATE SET updated_at = NOW()
         RETURNING id::text AS id`,
        [randomUUID(), groupId],
      );
      const senderAdminId = message.sender === "admin" ? admin.id : null;
      await client.query(
        `INSERT INTO chat_messages
           (id, legacy_id, conversation_id, sender_type, sender_admin_id,
            sender_user_id, message_text)
         VALUES ($1, $2, $3::uuid, $4, $5::uuid, NULL, $6)
         ON CONFLICT (legacy_id) WHERE legacy_id IS NOT NULL DO NOTHING`,
        [
          randomUUID(),
          message.id,
          conversation.rows[0].id,
          message.sender === "admin" ? "admin" : "visitor",
          senderAdminId,
          message.text,
        ],
      );
    }
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}

function toChatMessage(row: {
  id: string;
  conversation_id?: string;
  group_name: string;
  sender_type: string;
  message_text: string;
  created_at: Date;
}): LegacyChatMessage {
  return {
    id: row.id,
    conversationId: row.conversation_id,
    group: row.group_name,
    sender: row.sender_type === "admin" ? "admin" : "visitor",
    text: row.message_text,
    time: new Intl.DateTimeFormat("vi-VN", { hour: "2-digit", minute: "2-digit" }).format(row.created_at),
  };
}

async function readSharedMessages(admin?: AdminSession, groupSlug?: string, visitorSessionId?: string) {
  const scopeAll = !admin || admin.role === "super_admin";
  const result = await getPool().query<{
    id: string;
    conversation_id: string;
    group_name: string;
    sender_type: string;
    message_text: string;
    created_at: Date;
  }>(
    `SELECT m.id::text AS id, c.id::text AS conversation_id, g.name AS group_name, m.sender_type,
       m.message_text, m.created_at
     FROM chat_messages m
     JOIN chat_conversations c ON c.id = m.conversation_id
     JOIN onboarding_groups g ON g.id = c.group_id
     WHERE g.is_active
       AND (c.is_shared OR c.visitor_session_id IS NOT NULL)
       AND m.created_at > NOW() - INTERVAL '7 days'
       AND ($1::text IS NULL OR g.slug = $1)
       AND (
         $3::text IS NULL
         OR c.visitor_session_id = $3
       )
       AND ($2::boolean OR EXISTS (
         SELECT 1 FROM group_permissions gp
         WHERE gp.user_id = $4 AND gp.group_id = g.id AND gp.can_manage
       ))
     ORDER BY m.created_at`,
    [groupSlug ?? null, scopeAll, visitorSessionId ?? null, admin?.id ?? null],
  );
  return result.rows.map(toChatMessage);
}

function parseRole(value: unknown): "super_admin" | "group_manager" | "checklist_admin" {
  if (value === "super_admin" || value === "Super Admin") return "super_admin";
  if (value === "group_manager" || value === "Phụ trách nhóm") return "group_manager";
  if (value === "checklist_admin" || value === "Quản trị checklist") return "checklist_admin";
  throw new HttpError(400, "Vai trò quản trị không hợp lệ.");
}

function parseAccountInput(body: unknown) {
  if (!body || typeof body !== "object") throw new HttpError(400, "Thông tin tài khoản không hợp lệ.");
  const input = body as Record<string, unknown>;
  const name = validateString(input.name, "Họ tên", 160);
  const email = validateString(input.email, "Email", 320).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new HttpError(400, "Email không hợp lệ.");
  const role = parseRole(input.role);
  if (!Array.isArray(input.groups) || input.groups.some(group => typeof group !== "string")) {
    throw new HttpError(400, "Danh sách nhóm được phân quyền không hợp lệ.");
  }
  const groups = [...new Set((input.groups as string[]).map(group => group.trim()).filter(Boolean))];
  if (role !== "super_admin" && groups.length === 0) {
    throw new HttpError(400, "Tài khoản cần được gán ít nhất một nhóm.");
  }
  return { name, email, role, groups: role === "super_admin" ? [] : groups };
}

async function validateGroupNames(db: Pool | PoolClient, names: string[]) {
  if (!names.length) return [];
  const result = await db.query<{ id: string; name: string }>(
    "SELECT id::text AS id, name FROM onboarding_groups WHERE is_active AND name = ANY($1::text[])",
    [names],
  );
  if (result.rows.length !== names.length) throw new HttpError(400, "Một hoặc nhiều nhóm không tồn tại.");
  return result.rows;
}

async function listAdminAccounts() {
  const result = await getPool().query<{
    id: string;
    email: string;
    display_name: string;
    role: "super_admin" | "group_manager" | "checklist_admin";
    is_active: boolean;
    has_password: boolean;
    groups: string[];
  }>(
    `SELECT a.id::text AS id, a.email, a.display_name, a.role, a.is_active,
       (a.password_hash IS NOT NULL) AS has_password,
       COALESCE(array_agg(g.name ORDER BY g.name)
         FILTER (WHERE g.id IS NOT NULL), ARRAY[]::text[]) AS groups
     FROM admin_users a
     LEFT JOIN group_permissions gp ON gp.user_id = a.id AND gp.can_manage
     LEFT JOIN onboarding_groups g ON g.id = gp.group_id AND g.is_active
     GROUP BY a.id
     ORDER BY a.created_at, a.email`,
  );
  return result.rows.map(row => ({
    id: row.id,
    name: row.display_name,
    email: row.email,
    role: row.role === "super_admin" ? "Super Admin" : row.role === "checklist_admin" ? "Quản trị checklist" : "Phụ trách nhóm",
    groups: row.role === "super_admin" ? ["Tất cả nhóm"] : row.groups,
    isActive: row.is_active,
    hasPassword: row.has_password,
  }));
}

async function refreshAccountSessions(db: Pool | PoolClient, id: string) {
  await db.query("DELETE FROM admin_sessions WHERE admin_user_id = $1::uuid", [id]);
}

export function registerPortalDataRoutes(app: Express) {
  app.get("/api/portal/groups", async (_req, res) => {
    try {
      res.set("Cache-Control", "no-store").json({ groups: await readGroups(getPool()) });
    } catch (error) {
      respondError(res, error, "Public group read");
    }
  });

  app.post("/api/portal/content/view", async (req, res) => {
    if (!requestIsSameOrigin(req)) {
      res.status(403).json({ error: "Yêu cầu không hợp lệ." });
      return;
    }
    try {
      const groupSlug = validateString(req.body?.groupSlug, "Nhóm", 180);
      const itemId = validateString(req.body?.itemId, "Nội dung", 80);
      const updated = await getPool().query<{ view_count: string }>(
        `UPDATE content_items i
         SET view_count = i.view_count + 1
         FROM onboarding_groups g
         WHERE i.group_id = g.id
           AND g.slug = $1 AND g.is_active
           AND i.is_published
           AND (i.legacy_id = $2 OR i.id::text = $2)
         RETURNING i.view_count::text AS view_count`,
        [groupSlug, itemId],
      );
      if (!updated.rows[0]) throw new HttpError(404, "Không tìm thấy tài liệu đang hiển thị.");
      res.set("Cache-Control", "no-store").json({ viewCount: Number(updated.rows[0].view_count) });
    } catch (error) {
      respondError(res, error, "Content view count");
    }
  });

  app.get("/api/admin/portal/groups", async (req, res) => {
    try {
      const admin = await requireAdmin(req, res);
      if (!admin) return;
      res.set("Cache-Control", "no-store").json({ groups: await readGroups(getPool(), admin) });
    } catch (error) {
      respondError(res, error, "Admin group read");
    }
  });

  app.get("/api/admin/portal/metrics", async (req, res) => {
    try {
      const admin = await requireAdmin(req, res);
      if (!admin) return;
      const result = await getPool().query<{
        group_count: number;
        content_count: number;
        view_count: string;
      }>(
        `SELECT COUNT(DISTINCT g.id)::int AS group_count,
           COUNT(DISTINCT i.id)::int AS content_count,
           COALESCE(SUM(i.view_count), 0)::text AS view_count
         FROM onboarding_groups g
         LEFT JOIN content_items i ON i.group_id = g.id
         WHERE g.is_active
           AND ($1::boolean OR EXISTS (
             SELECT 1 FROM group_permissions gp
             WHERE gp.user_id = $2 AND gp.group_id = g.id AND gp.can_manage
           ))`,
        [admin.role === "super_admin", admin.id],
      );
      const row = result.rows[0];
      res.set("Cache-Control", "no-store").json({
        metrics: {
          groupCount: row.group_count,
          contentCount: row.content_count,
          viewCount: Number(row.view_count),
        },
      });
    } catch (error) {
      respondError(res, error, "Dashboard metrics");
    }
  });

  app.post(
    "/api/admin/portal/groups/:id/files/:kind",
    (req, res, next) => {
      if (!requestIsSameOrigin(req)) {
        res.status(403).json({ error: "Yêu cầu không hợp lệ." });
        return;
      }
      next();
    },
    async (req, res, next) => {
      try {
        const admin = await requireAdmin(req, res);
        if (!admin) return;
        res.locals.contentUploadAdmin = admin;
        next();
      } catch (error) {
        respondError(res, error, "Content upload authentication");
      }
    },
    parseContentUploadRequest,
    async (req, res) => {
      try {
        const admin: AdminSession = res.locals.contentUploadAdmin;
        const requestedGroupId = validateString(req.params.id, "Mã nhóm", 180);
        const groupResult = await getPool().query<{ id: string }>(
          `SELECT id::text AS id FROM onboarding_groups
           WHERE is_active AND (legacy_id = $1 OR id::text = $1)
           ORDER BY CASE WHEN legacy_id = $1 THEN 0 ELSE 1 END
           LIMIT 1`,
          [requestedGroupId],
        );
        const groupId = groupResult.rows[0]?.id;
        if (!groupId) throw new HttpError(404, "Không tìm thấy nhóm tài liệu.");
        await assertCanManageGroup(getPool(), admin, groupId);

        const kind = req.params.kind;
        if (kind !== "pdf" && kind !== "image") {
          throw new HttpError(400, "Loại tài liệu không hợp lệ.");
        }
        const file = validateContentUpload(req.body, req.get("content-type"));
        if ((kind === "pdf") !== (file.mimeType === "application/pdf")) {
          throw new HttpError(400, "Định dạng tệp không khớp với loại nội dung đã chọn.");
        }

        const src = await uploadContentFile(groupId, file.data, file.mimeType, file.extension);
        res.set("Cache-Control", "no-store").json({ src });
      } catch (error) {
        if (error instanceof HttpError) {
          res.status(error.status).json({ error: error.message });
          return;
        }
        console.error("[Portal data] Supabase content upload failed:", error);
        res.status(502).json({ error: "Không thể tải tệp lên Supabase Storage lúc này." });
      }
    },
  );

  app.post("/api/admin/portal/import-local", async (req, res) => {
    if (!requestIsSameOrigin(req)) {
      res.status(403).json({ error: "Yêu cầu không hợp lệ." });
      return;
    }
    try {
      const admin = await requireAdmin(req, res);
      if (!admin) return;
      requireSuperAdmin(admin);
      const groups = parseGroups(req.body?.groups);
      const messages = parseLegacyChat(req.body?.chatMessages);
      const savedGroups = await saveGroups(admin, groups, "import");
      await importChatMessages(admin, messages);
      res.json({ groups: savedGroups, chatMessages: await readSharedMessages(admin) });
    } catch (error) {
      respondError(res, error, "Legacy data import");
    }
  });

  app.put("/api/admin/portal/groups", async (req, res) => {
    if (!requestIsSameOrigin(req)) {
      res.status(403).json({ error: "Yêu cầu không hợp lệ." });
      return;
    }
    try {
      const admin = await requireAdmin(req, res);
      if (!admin) return;
      const groups = parseGroups(req.body?.groups);
      res.json({ groups: await saveGroups(admin, groups, "sync") });
    } catch (error) {
      respondError(res, error, "Group save");
    }
  });

  app.delete("/api/admin/portal/groups/:id", async (req, res) => {
    if (!requestIsSameOrigin(req)) {
      res.status(403).json({ error: "Yêu cầu không hợp lệ." });
      return;
    }

    let client: PoolClient | undefined;
    try {
      const admin = await requireAdmin(req, res);
      if (!admin) return;
      if (admin.role !== "super_admin") {
        throw new HttpError(403, "Chỉ Super Admin được xóa nhóm tài liệu.");
      }

      const requestedId = validateString(req.params.id, "Mã nhóm", 180);
      client = await getPool().connect();
      await client.query("BEGIN");

      const activeGroups = await client.query<{ id: string }>(
        "SELECT id::text AS id FROM onboarding_groups WHERE is_active FOR UPDATE",
      );
      if (activeGroups.rows.length <= 1) {
        throw new HttpError(409, "Không thể xóa nhóm tài liệu cuối cùng.");
      }

      const group = await client.query<{ id: string }>(
        `SELECT id::text AS id FROM onboarding_groups
         WHERE is_active AND (legacy_id = $1 OR id::text = $1)
         ORDER BY CASE WHEN legacy_id = $1 THEN 0 ELSE 1 END
         LIMIT 1 FOR UPDATE`,
        [requestedId],
      );
      if (!group.rows[0]) throw new HttpError(404, "Không tìm thấy nhóm tài liệu.");

      await client.query("DELETE FROM onboarding_groups WHERE id = $1::uuid", [group.rows[0].id]);
      await client.query("COMMIT");
      res.json({ ok: true });
    } catch (error) {
      if (client) await client.query("ROLLBACK").catch(() => undefined);
      if (typeof error === "object" && error !== null && "code" in error && error.code === "23503") {
        res.status(409).json({ error: "Không thể xóa nhóm vì còn tài khoản nhân viên đang liên kết." });
        return;
      }
      respondError(res, error, "Group delete");
    } finally {
      client?.release();
    }
  });

  app.get("/api/portal/chat/messages", async (req, res) => {
    const slug = typeof req.query.group === "string" ? req.query.group : undefined;
    const visitorSessionId = typeof req.query.session === "string" ? req.query.session : undefined;
    if (!slug) {
      res.status(400).json({ error: "Cần chọn nhóm chat." });
      return;
    }
    if (!visitorSessionId) {
      res.status(400).json({ error: "Phiên chat khách hàng không hợp lệ." });
      return;
    }
    try {
      res.set("Cache-Control", "no-store").json({ messages: await readSharedMessages(undefined, slug, visitorSessionId) });
    } catch (error) {
      respondError(res, error, "Public chat read");
    }
  });

  app.post("/api/portal/chat/messages", async (req, res) => {
    if (!requestIsSameOrigin(req)) {
      res.status(403).json({ error: "Yêu cầu không hợp lệ." });
      return;
    }
    try {
      const slug = validateString(req.body?.groupSlug, "Nhóm chat", 180);
      const text = validateString(req.body?.text, "Tin nhắn", 2_000);
      const visitorSessionId = validateString(req.body?.visitorSessionId, "Phiên chat", 128);
      const db = getPool();
      const group = await db.query<{ id: string }>(
        "SELECT id::text AS id FROM onboarding_groups WHERE slug = $1 AND is_active",
        [slug],
      );
      if (!group.rows[0]) throw new HttpError(404, "Không tìm thấy nhóm.");
      const conversation = await db.query<{ id: string }>(
        `INSERT INTO chat_conversations (id, group_id, visitor_session_id)
         VALUES ($1, $2::uuid, $3)
         ON CONFLICT (group_id, visitor_session_id) WHERE visitor_session_id IS NOT NULL
         DO UPDATE SET updated_at = NOW()
         RETURNING id::text AS id`,
        [randomUUID(), group.rows[0].id, visitorSessionId],
      );
      const inserted = await db.query<{
        id: string;
        conversation_id: string;
        group_name: string;
        sender_type: string;
        message_text: string;
        created_at: Date;
      }>(
        `INSERT INTO chat_messages
           (id, conversation_id, sender_type, message_text)
         VALUES ($1, $2::uuid, 'visitor', $3)
         RETURNING id::text AS id, conversation_id::text AS conversation_id,
           'visitor'::text AS sender_type,
           message_text, created_at,
           (SELECT name FROM onboarding_groups WHERE id = $4::uuid) AS group_name`,
        [randomUUID(), conversation.rows[0].id, text, group.rows[0].id],
      );
      res.status(201).json(toChatMessage(inserted.rows[0]));
    } catch (error) {
      respondError(res, error, "Public chat send");
    }
  });

  app.get("/api/admin/chat/messages", async (req, res) => {
    try {
      const admin = await requireAdmin(req, res);
      if (!admin) return;
      res.set("Cache-Control", "no-store").json({ messages: await readSharedMessages(admin) });
    } catch (error) {
      respondError(res, error, "Admin chat read");
    }
  });

  app.post("/api/admin/chat/messages", async (req, res) => {
    if (!requestIsSameOrigin(req)) {
      res.status(403).json({ error: "Yêu cầu không hợp lệ." });
      return;
    }
    try {
      const admin = await requireAdmin(req, res);
      if (!admin) return;
      const slug = validateString(req.body?.groupSlug, "Nhóm chat", 180);
      const text = validateString(req.body?.text, "Tin nhắn", 2_000);
      const conversationId = typeof req.body?.conversationId === "string" && req.body.conversationId.trim()
        ? req.body.conversationId.trim()
        : null;
      const db = getPool();
      const group = await db.query<{ id: string }>(
        "SELECT id::text AS id FROM onboarding_groups WHERE slug = $1 AND is_active",
        [slug],
      );
      if (!group.rows[0]) throw new HttpError(404, "Không tìm thấy nhóm.");
      await assertCanManageGroup(db, admin, group.rows[0].id);
      let conversationIdForMessage = conversationId;
      if (conversationIdForMessage) {
        const existing = await db.query<{ id: string }>(
          "SELECT id::text AS id FROM chat_conversations WHERE id = $1::uuid AND group_id = $2::uuid",
          [conversationIdForMessage, group.rows[0].id],
        );
        if (!existing.rows[0]) throw new HttpError(404, "Không tìm thấy đoạn hội thoại.");
      } else {
        const shared = await db.query<{ id: string }>(
          `INSERT INTO chat_conversations (id, group_id, is_shared)
           VALUES ($1, $2::uuid, TRUE)
           ON CONFLICT (group_id) WHERE is_shared
           DO UPDATE SET updated_at = NOW()
           RETURNING id::text AS id`,
          [randomUUID(), group.rows[0].id],
        );
        conversationIdForMessage = shared.rows[0].id;
      }
      const inserted = await db.query<{
        id: string;
        conversation_id: string;
        group_name: string;
        sender_type: string;
        message_text: string;
        created_at: Date;
      }>(
        `INSERT INTO chat_messages
           (id, conversation_id, sender_type, sender_admin_id, message_text)
         VALUES ($1, $2::uuid, 'admin', $3::uuid, $4)
         RETURNING id::text AS id, conversation_id::text AS conversation_id,
           'admin'::text AS sender_type,
           message_text, created_at,
           (SELECT name FROM onboarding_groups WHERE id = $5::uuid) AS group_name`,
        [randomUUID(), conversationIdForMessage, admin.id, text, group.rows[0].id],
      );
      res.status(201).json(toChatMessage(inserted.rows[0]));
    } catch (error) {
      respondError(res, error, "Admin chat send");
    }
  });

  app.get("/api/admin/accounts", async (req, res) => {
    try {
      const admin = await requireAdmin(req, res);
      if (!admin) return;
      requireSuperAdmin(admin);
      res.set("Cache-Control", "no-store").json({ accounts: await listAdminAccounts() });
    } catch (error) {
      respondError(res, error, "Admin account list");
    }
  });

  app.post("/api/admin/accounts", async (req, res) => {
    if (!requestIsSameOrigin(req)) {
      res.status(403).json({ error: "Yêu cầu không hợp lệ." });
      return;
    }
    const client = await getPool().connect();
    try {
      const admin = await requireAdmin(req, res);
      if (!admin) return;
      requireSuperAdmin(admin);
      const input = parseAccountInput(req.body);
      const groups = await validateGroupNames(client, input.groups);
      await client.query("BEGIN");
      const id = randomUUID();
      await client.query(
        `INSERT INTO admin_users (id, email, display_name, role, password_hash, is_active)
         VALUES ($1, $2, $3, $4, NULL, FALSE)`,
        [id, input.email, input.name, input.role],
      );
      for (const group of groups) {
        await client.query(
          "INSERT INTO group_permissions (user_id, group_id, can_manage) VALUES ($1, $2::uuid, TRUE)",
          [id, group.id],
        );
      }
      await client.query("COMMIT");
      res.status(201).json({ accounts: await listAdminAccounts(), passwordSetupRequired: true });
    } catch (error) {
      await client.query("ROLLBACK").catch(() => undefined);
      respondError(res, error, "Admin account create");
    } finally {
      client.release();
    }
  });

  app.put("/api/admin/accounts/:id", async (req, res) => {
    if (!requestIsSameOrigin(req)) {
      res.status(403).json({ error: "Yêu cầu không hợp lệ." });
      return;
    }
    const client = await getPool().connect();
    try {
      const admin = await requireAdmin(req, res);
      if (!admin) return;
      requireSuperAdmin(admin);
      const id = req.params.id;
      if (!/^[0-9a-f-]{36}$/i.test(id)) throw new HttpError(400, "Mã tài khoản không hợp lệ.");
      const input = parseAccountInput({ ...req.body, email: "existing@example.invalid" });
      const groups = await validateGroupNames(client, input.groups);
      await client.query("BEGIN");
      const existing = await client.query<{ role: string; is_active: boolean }>(
        "SELECT role, is_active FROM admin_users WHERE id = $1::uuid FOR UPDATE",
        [id],
      );
      if (!existing.rows[0]) throw new HttpError(404, "Không tìm thấy tài khoản.");
      if (existing.rows[0].role === "super_admin" && input.role !== "super_admin") {
        const count = await client.query<{ count: number }>(
          "SELECT COUNT(*)::int AS count FROM admin_users WHERE role = 'super_admin' AND is_active",
        );
        if (existing.rows[0].is_active && count.rows[0].count <= 1) {
          throw new HttpError(409, "Không thể hạ quyền Super Admin đang hoạt động cuối cùng.");
        }
      }
      await client.query(
        "UPDATE admin_users SET display_name = $2, role = $3, updated_at = NOW() WHERE id = $1::uuid",
        [id, input.name, input.role],
      );
      await client.query("DELETE FROM group_permissions WHERE user_id = $1::uuid", [id]);
      for (const group of groups) {
        await client.query(
          "INSERT INTO group_permissions (user_id, group_id, can_manage) VALUES ($1::uuid, $2::uuid, TRUE)",
          [id, group.id],
        );
      }
      await client.query("COMMIT");
      res.json({ accounts: await listAdminAccounts() });
    } catch (error) {
      await client.query("ROLLBACK").catch(() => undefined);
      respondError(res, error, "Admin account update");
    } finally {
      client.release();
    }
  });

  app.post("/api/admin/accounts/:id/reset-password", async (req, res) => {
    if (!requestIsSameOrigin(req)) {
      res.status(403).json({ error: "Yêu cầu không hợp lệ." });
      return;
    }

    let client: PoolClient | undefined;
    try {
      const admin = await requireAdmin(req, res);
      if (!admin) return;
      requireSuperAdmin(admin);

      const id = req.params.id;
      if (!/^[0-9a-f-]{36}$/i.test(id)) throw new HttpError(400, "Mã tài khoản không hợp lệ.");
      const password = req.body?.password;
      if (typeof password !== "string" || password.length < 12 || password.length > 1024) {
        throw new HttpError(400, "Mật khẩu phải có từ 12 đến 1024 ký tự.");
      }

      const passwordHash = await hashAdminPassword(password);
      client = await getPool().connect();
      await client.query("BEGIN");
      const updated = await client.query(
        `UPDATE admin_users
         SET password_hash = $2, is_active = TRUE, updated_at = NOW()
         WHERE id = $1::uuid`,
        [id, passwordHash],
      );
      if (!updated.rowCount) throw new HttpError(404, "Không tìm thấy tài khoản.");
      await refreshAccountSessions(client, id);
      await client.query("COMMIT");

      res.json({ success: true });
    } catch (error) {
      if (client) await client.query("ROLLBACK").catch(() => undefined);
      respondError(res, error, "Admin password reset");
    } finally {
      client?.release();
    }
  });

  app.delete("/api/admin/accounts/:id", async (req, res) => {
    if (!requestIsSameOrigin(req)) {
      res.status(403).json({ error: "Yêu cầu không hợp lệ." });
      return;
    }
    try {
      const admin = await requireAdmin(req, res);
      if (!admin) return;
      requireSuperAdmin(admin);
      const id = req.params.id;
      if (!/^[0-9a-f-]{36}$/i.test(id)) throw new HttpError(400, "Mã tài khoản không hợp lệ.");
      if (id === admin.id) throw new HttpError(409, "Không thể vô hiệu hóa tài khoản đang đăng nhập.");
      const account = await getPool().query<{ role: string }>(
        "SELECT role FROM admin_users WHERE id = $1::uuid AND is_active",
        [id],
      );
      if (!account.rows[0]) throw new HttpError(404, "Không tìm thấy tài khoản đang hoạt động.");
      if (account.rows[0].role === "super_admin") {
        const count = await getPool().query<{ count: number }>(
          "SELECT COUNT(*)::int AS count FROM admin_users WHERE role = 'super_admin' AND is_active",
        );
        if (count.rows[0].count <= 1) throw new HttpError(409, "Không thể vô hiệu hóa Super Admin đang hoạt động cuối cùng.");
      }
      await getPool().query(
        "UPDATE admin_users SET is_active = FALSE, updated_at = NOW() WHERE id = $1::uuid",
        [id],
      );
      await refreshAccountSessions(getPool(), id);
      res.json({ accounts: await listAdminAccounts() });
    } catch (error) {
      respondError(res, error, "Admin account disable");
    }
  });
}
