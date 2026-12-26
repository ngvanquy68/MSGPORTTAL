import { createHash, randomBytes, randomUUID } from "node:crypto";
import type { Express, Request, Response } from "express";
import { Pool, type PoolClient } from "pg";
import QRCode from "qrcode";
import XLSX from "xlsx";
import { getCurrentAdmin } from "./adminAuth";
import { getPostgresSslConfig } from "./postgresSsl";

type AdminSession = NonNullable<Awaited<ReturnType<typeof getCurrentAdmin>>>;
type Cycle = "day" | "week" | "month" | "quarter";

class HttpError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
  }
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

function sameOrigin(req: Request) {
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
  console.error(`[Checklist] ${operation} failed:`, error);
  res.status(500).json({ error: "Không thể xử lý dữ liệu checklist lúc này." });
}

async function requireAdmin(req: Request, res: Response) {
  const admin = await getCurrentAdmin(req);
  if (!admin) {
    res.status(401).json({ error: "Chưa đăng nhập." });
    return null;
  }
  return admin;
}

async function requireChecklistAdmin(req: Request, res: Response) {
  const admin = await requireAdmin(req, res);
  if (!admin) return null;
  if (admin.role !== "super_admin" && admin.role !== "checklist_admin") {
    throw new HttpError(403, "Bạn không được phân quyền quản trị checklist.");
  }
  return admin;
}

function validateString(value: unknown, label: string, maxLength: number) {
  if (typeof value !== "string" || !value.trim() || value.length > maxLength) {
    throw new HttpError(400, `${label} không hợp lệ.`);
  }
  return value.trim();
}

function validateCycle(value: unknown): Cycle {
  if (value !== "day" && value !== "week" && value !== "month" && value !== "quarter") {
    throw new HttpError(400, "Chu kỳ checklist không hợp lệ.");
  }
  return value;
}

async function assertCanManage(db: Pool | PoolClient, admin: AdminSession, onboardingGroupId: string) {
  if (admin.role === "super_admin") return;
  const result = await db.query(
    `SELECT 1 FROM group_permissions
     WHERE user_id = $1::uuid AND group_id = $2::uuid AND can_manage`,
    [admin.id, onboardingGroupId],
  );
  if (!result.rowCount) throw new HttpError(403, "Bạn không được phân quyền quản lý nhóm này.");
}

async function assertCanManageChecklistGroup(db: Pool | PoolClient, admin: AdminSession, checklistGroupId: string) {
  const result = await db.query<{ onboarding_group_id: string }>(
    "SELECT onboarding_group_id::text AS onboarding_group_id FROM checklist_groups WHERE id = $1::uuid AND is_active AND deleted_at IS NULL",
    [checklistGroupId],
  );
  if (!result.rows[0]) throw new HttpError(404, "Không tìm thấy nhóm checklist.");
  await assertCanManage(db, admin, result.rows[0].onboarding_group_id);
}

async function assertCanManageChecklistDepartment(db: Pool | PoolClient, admin: AdminSession, departmentId: string) {
  const result = await db.query<{ onboarding_group_id: string }>(
    `SELECT cg.onboarding_group_id::text AS onboarding_group_id
     FROM checklist_departments d JOIN checklist_groups cg ON cg.id = d.checklist_group_id
     WHERE d.id = $1::uuid AND d.is_active AND d.deleted_at IS NULL AND cg.is_active AND cg.deleted_at IS NULL`,
    [departmentId],
  );
  if (!result.rows[0]) throw new HttpError(404, "Không tìm thấy bộ phận.");
  await assertCanManage(db, admin, result.rows[0].onboarding_group_id);
}
export function partsInVietnam(date = new Date()) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Ho_Chi_Minh",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const values = Object.fromEntries(parts.filter(part => part.type !== "literal").map(part => [part.type, part.value]));
  return {
    year: Number(values.year),
    month: Number(values.month),
    day: Number(values.day),
  };
}

export function cycleInfo(cycle: Cycle, date = new Date()) {
  const { year, month, day } = partsInVietnam(date);
  if (cycle === "day") return { key: `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`, label: `${day}/${month}/${year}` };
  if (cycle === "month") return { key: `${year}-${String(month).padStart(2, "0")}`, label: `Tháng ${month}/${year}` };
  if (cycle === "quarter") return { key: `${year}-Q${Math.ceil(month / 3)}`, label: `Quý ${Math.ceil(month / 3)}/${year}` };

  const utcDate = new Date(Date.UTC(year, month - 1, day));
  const isoDay = utcDate.getUTCDay() || 7;
  utcDate.setUTCDate(utcDate.getUTCDate() - isoDay + 1);
  const mondayYear = utcDate.getUTCFullYear();
  const mondayMonth = utcDate.getUTCMonth() + 1;
  const mondayDay = utcDate.getUTCDate();
  const key = `${mondayYear}-${String(mondayMonth).padStart(2, "0")}-${String(mondayDay).padStart(2, "0")}`;
  return { key, label: `Tuần bắt đầu ${mondayDay}/${mondayMonth}/${mondayYear}` };
}

function publicBaseUrl(req: Request) {
  const configured = process.env.PUBLIC_APP_URL?.trim() || process.env.APP_BASE_URL?.trim();
  if (configured) {
    try {
      const url = new URL(configured);
      if (url.protocol !== "http:" && url.protocol !== "https:") throw new Error();
      return url.origin;
    } catch {
      throw new HttpError(503, "Cấu hình PUBLIC_APP_URL hoặc APP_BASE_URL không hợp lệ.");
    }
  }
  return `${req.protocol}://${req.get("host")}`;
}

export function safeExcelText(value: string) {
  const text = value.trim();
  return /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
}

async function listAdminGroups(db: Pool | PoolClient, admin: AdminSession) {
  const result = await db.query<{
    id: string;
    onboarding_group_id: string;
    onboarding_group_name: string;
    name: string;
    cycle: Cycle;
  }>(
    `SELECT cg.id::text AS id, cg.onboarding_group_id::text AS onboarding_group_id,
       og.name AS onboarding_group_name, cg.name, cg.cycle
     FROM checklist_groups cg
     JOIN onboarding_groups og ON og.id = cg.onboarding_group_id
     WHERE cg.is_active AND cg.deleted_at IS NULL
       AND ($1::boolean OR EXISTS (
         SELECT 1 FROM group_permissions gp
         WHERE gp.user_id = $2::uuid AND gp.group_id = cg.onboarding_group_id AND gp.can_manage
       ))
     ORDER BY cg.created_at, cg.name`,
    [admin.role === "super_admin", admin.id],
  );

  const groups = [];
  for (const row of result.rows) {
    const checklists = await db.query<{
      id: string;
      name: string;
      qr_token: string;
      item_id: string | null;
      content: string | null;
      sort_order: number | null;
    }>(
      `SELECT c.id::text AS id, c.name, c.qr_token,
         i.id::text AS item_id, i.content, i.sort_order
       FROM checklists c
       LEFT JOIN checklist_items i
         ON i.checklist_id = c.id AND i.is_active AND i.deleted_at IS NULL
       WHERE c.checklist_group_id = $1::uuid AND c.is_active AND c.deleted_at IS NULL
       ORDER BY c.created_at, c.name, i.sort_order, i.created_at`,
      [row.id],
    );

    const checklistMap = new Map<string, { id: string; name: string; qrToken: string; items: { id: string; content: string; sortOrder: number }[] }>();
    for (const item of checklists.rows) {
      if (!checklistMap.has(item.id)) checklistMap.set(item.id, { id: item.id, name: item.name, qrToken: item.qr_token, items: [] });
      if (item.item_id && item.content && item.sort_order) {
        checklistMap.get(item.id)?.items.push({ id: item.item_id, content: item.content, sortOrder: item.sort_order });
      }
    }
    groups.push({ ...row, checklists: [...checklistMap.values()] });
  }
  return groups;
}

export function registerChecklistRoutes(app: Express) {
  app.get("/api/admin/checklist/groups", async (req, res) => {
    try {
      const admin = await requireChecklistAdmin(req, res);
      if (!admin) return;
      res.set("Cache-Control", "no-store").json({ groups: await listAdminGroups(getPool(), admin) });
    } catch (error) {
      respondError(res, error, "Checklist admin list");
    }
  });

  app.post("/api/admin/checklist/groups", async (req, res) => {
    if (!sameOrigin(req)) return res.status(403).json({ error: "Yêu cầu không hợp lệ." });
    try {
      const admin = await requireChecklistAdmin(req, res);
      if (!admin) return;
      const name = validateString(req.body?.name, "Tên nhóm checklist", 160);
      const onboardingGroupId = validateString(req.body?.onboardingGroupId, "Nhóm nhân viên", 80);
      const cycle = validateCycle(req.body?.cycle);
      const groupResult = await getPool().query<{ id: string }>(
        `SELECT id::text AS id FROM onboarding_groups
         WHERE is_active AND (legacy_id = $1 OR id::text = $1)
         LIMIT 1`,
        [onboardingGroupId],
      );
      const resolvedId = groupResult.rows[0]?.id;
      if (!resolvedId) throw new HttpError(404, "Không tìm thấy nhóm nhân viên.");
      await assertCanManage(getPool(), admin, resolvedId);
      const id = randomUUID();
      await getPool().query(
        `INSERT INTO checklist_groups (id, onboarding_group_id, name, cycle)
         VALUES ($1::uuid, $2::uuid, $3, $4)`,
        [id, resolvedId, name, cycle],
      );
      res.status(201).json({ ok: true, id });
    } catch (error) {
      respondError(res, error, "Checklist group create");
    }
  });

  app.put("/api/admin/checklist/groups/:id", async (req, res) => {
    if (!sameOrigin(req)) return res.status(403).json({ error: "Yêu cầu không hợp lệ." });
    try {
      const admin = await requireChecklistAdmin(req, res);
      if (!admin) return;
      const id = validateString(req.params.id, "Mã nhóm checklist", 80);
      const name = validateString(req.body?.name, "Tên nhóm checklist", 160);
      const cycle = validateCycle(req.body?.cycle);
      const found = await getPool().query<{ onboarding_group_id: string }>(
        `SELECT onboarding_group_id::text AS onboarding_group_id FROM checklist_groups
         WHERE id = $1::uuid AND is_active AND deleted_at IS NULL`,
        [id],
      );
      if (!found.rows[0]) throw new HttpError(404, "Không tìm thấy nhóm checklist.");
      await assertCanManage(getPool(), admin, found.rows[0].onboarding_group_id);
      await getPool().query(
        `UPDATE checklist_groups SET name = $2, cycle = $3, updated_at = NOW()
         WHERE id = $1::uuid`,
        [id, name, cycle],
      );
      res.json({ ok: true });
    } catch (error) {
      respondError(res, error, "Checklist group update");
    }
  });

  app.delete("/api/admin/checklist/groups/:id", async (req, res) => {
    if (!sameOrigin(req)) return res.status(403).json({ error: "Yêu cầu không hợp lệ." });
    try {
      const admin = await requireChecklistAdmin(req, res);
      if (!admin) return;
      const id = validateString(req.params.id, "Mã nhóm checklist", 80);
      const found = await getPool().query<{ onboarding_group_id: string }>(
        `SELECT onboarding_group_id::text AS onboarding_group_id FROM checklist_groups
         WHERE id = $1::uuid AND is_active`,
        [id],
      );
      if (!found.rows[0]) throw new HttpError(404, "Không tìm thấy nhóm checklist.");
      await assertCanManage(getPool(), admin, found.rows[0].onboarding_group_id);
      await getPool().query(
        `UPDATE checklist_groups SET is_active = FALSE, deleted_at = NOW(), updated_at = NOW()
         WHERE id = $1::uuid`,
        [id],
      );
      res.json({ ok: true });
    } catch (error) {
      respondError(res, error, "Checklist group delete");
    }
  });

  app.get("/api/admin/checklist/groups/:id/departments", async (req, res) => {
    try {
      const admin = await requireChecklistAdmin(req, res);
      if (!admin) return;
      const groupId = validateString(req.params.id, "Mã nhóm checklist", 80);
      await assertCanManageChecklistGroup(getPool(), admin, groupId);
      const result = await getPool().query<{ id: string; name: string }>(
        `SELECT id::text AS id, name
         FROM checklist_departments
         WHERE checklist_group_id = $1::uuid AND is_active AND deleted_at IS NULL
         ORDER BY name`,
        [groupId],
      );
      res.set("Cache-Control", "no-store").json({ departments: result.rows });
    } catch (error) {
      respondError(res, error, "Checklist department list");
    }
  });

  app.post("/api/admin/checklist/groups/:id/departments", async (req, res) => {
    if (!sameOrigin(req)) return res.status(403).json({ error: "Yêu cầu không hợp lệ." });
    try {
      const admin = await requireChecklistAdmin(req, res);
      if (!admin) return;
      const groupId = validateString(req.params.id, "Mã nhóm checklist", 80);
      await assertCanManageChecklistGroup(getPool(), admin, groupId);
      const name = validateString(req.body?.name, "Tên bộ phận", 160);
      const found = await getPool().query<{ id: string }>(
        `SELECT id::text AS id FROM checklist_groups
         WHERE id = $1::uuid AND is_active AND deleted_at IS NULL`,
        [groupId],
      );
      if (!found.rows[0]) throw new HttpError(404, "Không tìm thấy nhóm checklist.");
      const id = randomUUID();
      await getPool().query(
        `INSERT INTO checklist_departments (id, checklist_group_id, name)
         VALUES ($1::uuid, $2::uuid, $3)`,
        [id, groupId, name],
      );
      res.status(201).json({ id, name });
    } catch (error) {
      if (typeof error === "object" && error !== null && "code" in error && error.code === "23505") {
        res.status(409).json({ error: "Tên bộ phận đã tồn tại trong nhóm checklist." });
        return;
      }
      respondError(res, error, "Checklist department create");
    }
  });

  app.put("/api/admin/checklist/departments/:id", async (req, res) => {
    if (!sameOrigin(req)) return res.status(403).json({ error: "Yêu cầu không hợp lệ." });
    try {
      const admin = await requireChecklistAdmin(req, res);
      if (!admin) return;
      const id = validateString(req.params.id, "Mã bộ phận", 80);
      await assertCanManageChecklistDepartment(getPool(), admin, id);
      const name = validateString(req.body?.name, "Tên bộ phận", 160);
      const found = await getPool().query<{ id: string }>(
        `UPDATE checklist_departments
         SET name = $2, updated_at = NOW()
         WHERE id = $1::uuid AND is_active AND deleted_at IS NULL
         RETURNING id::text AS id`,
        [id, name],
      );
      if (!found.rows[0]) throw new HttpError(404, "Không tìm thấy bộ phận.");
      res.json({ ok: true });
    } catch (error) {
      if (typeof error === "object" && error !== null && "code" in error && error.code === "23505") {
        res.status(409).json({ error: "Tên bộ phận đã tồn tại trong nhóm checklist." });
        return;
      }
      respondError(res, error, "Checklist department update");
    }
  });

  app.delete("/api/admin/checklist/departments/:id", async (req, res) => {
    if (!sameOrigin(req)) return res.status(403).json({ error: "Yêu cầu không hợp lệ." });
    try {
      const admin = await requireChecklistAdmin(req, res);
      if (!admin) return;
      const id = validateString(req.params.id, "Mã bộ phận", 80);
      await assertCanManageChecklistDepartment(getPool(), admin, id);
      const found = await getPool().query<{ id: string }>(
        `UPDATE checklist_departments
         SET is_active = FALSE, deleted_at = NOW(), updated_at = NOW()
         WHERE id = $1::uuid AND is_active AND deleted_at IS NULL
         RETURNING id::text AS id`,
        [id],
      );
      if (!found.rows[0]) throw new HttpError(404, "Không tìm thấy bộ phận.");
      res.json({ ok: true });
    } catch (error) {
      respondError(res, error, "Checklist department delete");
    }
  });

  app.post("/api/admin/checklist/groups/:id/checklists", async (req, res) => {
    if (!sameOrigin(req)) return res.status(403).json({ error: "Yêu cầu không hợp lệ." });
    const client = await getPool().connect();
    try {
      const admin = await requireChecklistAdmin(req, res);
      if (!admin) return;
      const groupId = validateString(req.params.id, "Mã nhóm checklist", 80);
      const name = validateString(req.body?.name, "Tên checklist", 240);
      if (!Array.isArray(req.body?.items) || req.body.items.length < 1 || req.body.items.length > 500) {
        throw new HttpError(400, "Checklist phải có từ 1 đến 500 mục.");
      }
      const items = req.body.items.map((value: unknown, index: number) => ({
        content: validateString(value, `Nội dung mục ${index + 1}`, 2000),
      }));
      await client.query("BEGIN");
      const group = await client.query<{ onboarding_group_id: string }>(
        `SELECT onboarding_group_id::text AS onboarding_group_id FROM checklist_groups
         WHERE id = $1::uuid AND is_active AND deleted_at IS NULL FOR UPDATE`,
        [groupId],
      );
      if (!group.rows[0]) throw new HttpError(404, "Không tìm thấy nhóm checklist.");
      await assertCanManage(client, admin, group.rows[0].onboarding_group_id);
      const checklistId = randomUUID();
      const qrToken = randomBytes(32).toString("base64url");
      await client.query(
        `INSERT INTO checklists (id, checklist_group_id, name, qr_token)
         VALUES ($1::uuid, $2::uuid, $3, $4)`,
        [checklistId, groupId, name, qrToken],
      );
      for (let index = 0; index < items.length; index += 1) {
        await client.query(
          `INSERT INTO checklist_items (id, checklist_id, content, sort_order)
           VALUES ($1::uuid, $2::uuid, $3, $4)`,
          [randomUUID(), checklistId, items[index].content, index + 1],
        );
      }
      await client.query("COMMIT");
      res.status(201).json({ ok: true, id: checklistId, qrToken });
    } catch (error) {
      await client.query("ROLLBACK").catch(() => undefined);
      respondError(res, error, "Checklist create");
    } finally {
      client.release();
    }
  });

  app.put("/api/admin/checklists/:id", async (req, res) => {
    if (!sameOrigin(req)) return res.status(403).json({ error: "Yêu cầu không hợp lệ." });
    const client = await getPool().connect();
    try {
      const admin = await requireChecklistAdmin(req, res);
      if (!admin) return;
      const id = validateString(req.params.id, "Mã checklist", 80);
      const name = validateString(req.body?.name, "Tên checklist", 240);
      if (!Array.isArray(req.body?.items) || req.body.items.length < 1 || req.body.items.length > 500) {
        throw new HttpError(400, "Checklist phải có từ 1 đến 500 mục.");
      }
      await client.query("BEGIN");
      const found = await client.query<{ onboarding_group_id: string }>(
        `SELECT cg.onboarding_group_id::text AS onboarding_group_id
         FROM checklists c JOIN checklist_groups cg ON cg.id = c.checklist_group_id
         WHERE c.id = $1::uuid AND c.is_active AND c.deleted_at IS NULL
         FOR UPDATE`,
        [id],
      );
      if (!found.rows[0]) throw new HttpError(404, "Không tìm thấy checklist.");
      await assertCanManage(client, admin, found.rows[0].onboarding_group_id);
      await client.query(
        `UPDATE checklist_items SET is_active = FALSE, deleted_at = NOW(), updated_at = NOW()
         WHERE checklist_id = $1::uuid AND is_active`,
        [id],
      );
      await client.query(`UPDATE checklists SET name = $2, updated_at = NOW() WHERE id = $1::uuid`, [id, name]);
      for (let index = 0; index < req.body.items.length; index += 1) {
        const content = validateString(req.body.items[index], `Nội dung mục ${index + 1}`, 2000);
        await client.query(
          `INSERT INTO checklist_items (id, checklist_id, content, sort_order)
           VALUES ($1::uuid, $2::uuid, $3, $4)`,
          [randomUUID(), id, content, index + 1],
        );
      }
      await client.query("COMMIT");
      res.json({ ok: true });
    } catch (error) {
      await client.query("ROLLBACK").catch(() => undefined);
      respondError(res, error, "Checklist update");
    } finally {
      client.release();
    }
  });

  app.delete("/api/admin/checklists/:id", async (req, res) => {
    if (!sameOrigin(req)) return res.status(403).json({ error: "Yêu cầu không hợp lệ." });
    try {
      const admin = await requireChecklistAdmin(req, res);
      if (!admin) return;
      const id = validateString(req.params.id, "Mã checklist", 80);
      const found = await getPool().query<{ onboarding_group_id: string }>(
        `SELECT cg.onboarding_group_id::text AS onboarding_group_id
         FROM checklists c JOIN checklist_groups cg ON cg.id = c.checklist_group_id
         WHERE c.id = $1::uuid`,
        [id],
      );
      if (!found.rows[0]) throw new HttpError(404, "Không tìm thấy checklist.");
      await assertCanManage(getPool(), admin, found.rows[0].onboarding_group_id);
      await getPool().query(
        `UPDATE checklists SET is_active = FALSE, deleted_at = NOW(), updated_at = NOW()
         WHERE id = $1::uuid`,
        [id],
      );
      res.json({ ok: true });
    } catch (error) {
      respondError(res, error, "Checklist delete");
    }
  });

  app.get("/api/admin/checklists/:id/qr", async (req, res) => {
    try {
      const admin = await requireChecklistAdmin(req, res);
      if (!admin) return;
      const id = validateString(req.params.id, "Mã checklist", 80);
      const found = await getPool().query<{ qr_token: string; onboarding_group_id: string }>(
        `SELECT c.qr_token, cg.onboarding_group_id::text AS onboarding_group_id
         FROM checklists c JOIN checklist_groups cg ON cg.id = c.checklist_group_id
         WHERE c.id = $1::uuid AND c.is_active AND c.deleted_at IS NULL`,
        [id],
      );
      if (!found.rows[0]) throw new HttpError(404, "Không tìm thấy checklist.");
      await assertCanManage(getPool(), admin, found.rows[0].onboarding_group_id);
      const url = `${publicBaseUrl(req)}/checklist/${encodeURIComponent(found.rows[0].qr_token)}`;
      const dataUrl = await QRCode.toDataURL(url, { width: 700, margin: 2 });
      res.set("Cache-Control", "no-store").json({ url, dataUrl });
    } catch (error) {
      respondError(res, error, "Checklist QR");
    }
  });

  app.get("/api/checklist/:token", async (req, res) => {
    try {
      const token = validateString(req.params.token, "Mã QR", 64);
      const checklist = await getPool().query<{
        id: string;
        name: string;
        cycle: Cycle;
        checklist_group_id: string;
      }>(
        `SELECT c.id::text AS id, c.name, cg.cycle, cg.id::text AS checklist_group_id
         FROM checklists c
         JOIN checklist_groups cg ON cg.id = c.checklist_group_id
         JOIN onboarding_groups og ON og.id = cg.onboarding_group_id
         WHERE c.qr_token = $1 AND c.is_active AND c.deleted_at IS NULL
           AND cg.is_active AND cg.deleted_at IS NULL AND og.is_active`,
        [token],
      );
      if (!checklist.rows[0]) throw new HttpError(404, "Mã checklist không hợp lệ hoặc đã ngừng hoạt động.");
      const items = await getPool().query<{ id: string; content: string; sort_order: number }>(
        `SELECT id::text AS id, content, sort_order
         FROM checklist_items
         WHERE checklist_id = $1::uuid AND is_active AND deleted_at IS NULL
         ORDER BY sort_order, created_at`,
        [checklist.rows[0].id],
      );
      const departments = await getPool().query<{ id: string; name: string }>(
        `SELECT id::text AS id, name
         FROM checklist_departments
         WHERE checklist_group_id = $1::uuid AND is_active AND deleted_at IS NULL
         ORDER BY name`,
        [checklist.rows[0].checklist_group_id],
      );
      res.set("Cache-Control", "no-store").json({
        checklist: checklist.rows[0],
        items: items.rows,
        departments: departments.rows,
        cycle: cycleInfo(checklist.rows[0].cycle),
      });
    } catch (error) {
      respondError(res, error, "Public checklist read");
    }
  });

  app.post("/api/checklist/:token/submit", async (req, res) => {
    if (!sameOrigin(req)) return res.status(403).json({ error: "Yêu cầu không hợp lệ." });
    const client = await getPool().connect();
    try {
      const token = validateString(req.params.token, "Mã QR", 64);
      const name = validateString(req.body?.name, "Họ tên", 160);
      const departmentId = validateString(req.body?.departmentId, "Bộ phận", 80);
      if (!Array.isArray(req.body?.answers) || req.body.answers.length > 500) {
        throw new HttpError(400, "Danh sách câu trả lời không hợp lệ.");
      }

      await client.query("BEGIN");
      const checklist = await client.query<{ id: string; cycle: Cycle; checklist_group_id: string }>(
        `SELECT c.id::text AS id, cg.cycle, cg.id::text AS checklist_group_id
         FROM checklists c
         JOIN checklist_groups cg ON cg.id = c.checklist_group_id
         JOIN onboarding_groups og ON og.id = cg.onboarding_group_id
         WHERE c.qr_token = $1 AND c.is_active AND c.deleted_at IS NULL
           AND cg.is_active AND cg.deleted_at IS NULL AND og.is_active
         FOR UPDATE`,
        [token],
      );
      if (!checklist.rows[0]) throw new HttpError(404, "Mã checklist không hợp lệ.");
      const departmentResult = await client.query<{ name: string }>(
        `SELECT name FROM checklist_departments
         WHERE id = $1::uuid
           AND checklist_group_id = $2::uuid
           AND is_active AND deleted_at IS NULL`,
        [departmentId, checklist.rows[0].checklist_group_id],
      );
      if (!departmentResult.rows[0]) throw new HttpError(400, "Bộ phận không hợp lệ.");
      const department = departmentResult.rows[0].name;

      const items = await client.query<{ id: string; content: string; sort_order: number }>(
        `SELECT id::text AS id, content, sort_order
         FROM checklist_items
         WHERE checklist_id = $1::uuid AND is_active AND deleted_at IS NULL
         ORDER BY sort_order, created_at FOR UPDATE`,
        [checklist.rows[0].id],
      );
      if (req.body.answers.length !== items.rows.length) {
        throw new HttpError(400, "Vui lòng hoàn thành toàn bộ checklist.");
      }

      const answerByItem = new Map<string, { answer: unknown; reason: unknown }>();
      for (const raw of req.body.answers) {
        if (!raw || typeof raw !== "object") throw new HttpError(400, "Câu trả lời không hợp lệ.");
        const value = raw as Record<string, unknown>;
        if (typeof value.itemId !== "string") throw new HttpError(400, "Thiếu mã mục checklist.");
        if (answerByItem.has(value.itemId)) throw new HttpError(400, "Có mục checklist bị gửi trùng.");
        answerByItem.set(value.itemId, { answer: value.answer, reason: value.reason });
      }

      const snapshot: { itemId: string; content: string; sortOrder: number; answer: "yes" | "no"; reason: string }[] = [];
      for (const item of items.rows) {
        const value = answerByItem.get(item.id);
        if (!value) throw new HttpError(400, "Vui lòng hoàn thành toàn bộ checklist.");
        if (value.answer !== "yes" && value.answer !== "no") throw new HttpError(400, "Mỗi mục chỉ được chọn Yes hoặc No.");
        const reason = typeof value.reason === "string" ? value.reason.trim() : "";
        if (value.answer === "no" && !reason) throw new HttpError(400, "Câu trả lời No bắt buộc nhập lý do.");
        snapshot.push({
          itemId: item.id,
          content: item.content,
          sortOrder: item.sort_order,
          answer: value.answer,
          reason,
        });
      }

      const period = cycleInfo(checklist.rows[0].cycle);
      const normalizedIdentity = `${name.normalize("NFKC").toLocaleLowerCase("vi-VN")}|${department.normalize("NFKC").toLocaleLowerCase("vi-VN")}`.replace(/\s+/g, " ").trim();
      const identityHash = createHash("sha256").update(normalizedIdentity).digest("hex");
      const submissionId = randomUUID();
      await client.query(
        `INSERT INTO checklist_submissions
           (id, checklist_id, submitter_name, department, submitter_identity_hash, cycle_key)
         VALUES ($1::uuid, $2::uuid, $3, $4, $5, $6)`,
        [submissionId, checklist.rows[0].id, name, department, identityHash, period.key],
      );
      for (const answer of snapshot) {
        await client.query(
          `INSERT INTO checklist_submission_answers
             (id, submission_id, checklist_item_id, sort_order, content_snapshot, answer, reason)
           VALUES ($1::uuid, $2::uuid, $3::uuid, $4, $5, $6, $7)`,
          [randomUUID(), submissionId, answer.itemId, answer.sortOrder, answer.content, answer.answer, answer.reason],
        );
      }
      await client.query("COMMIT");
      res.status(201).json({ ok: true, cycleKey: period.key });
    } catch (error) {
      await client.query("ROLLBACK").catch(() => undefined);
      if (typeof error === "object" && error !== null && "code" in error && error.code === "23505") {
        res.status(409).json({ error: "Bạn đã nộp checklist này trong chu kỳ hiện tại." });
        return;
      }
      respondError(res, error, "Checklist submit");
    } finally {
      client.release();
    }
  });

  app.get("/api/admin/checklists/report", async (req, res) => {
    try {
      const admin = await requireChecklistAdmin(req, res);
      if (!admin) return;
      const groupId = typeof req.query.groupId === "string" ? req.query.groupId : "";
      const checklistId = typeof req.query.checklistId === "string" ? req.query.checklistId : "";
      const from = typeof req.query.from === "string" ? req.query.from : "";
      const to = typeof req.query.to === "string" ? req.query.to : "";
      const values: unknown[] = [admin.role === "super_admin", admin.id];
      let index = 3;
      const filters = ["($1::boolean OR EXISTS (SELECT 1 FROM group_permissions gp WHERE gp.user_id = $2::uuid AND gp.group_id = cg.onboarding_group_id AND gp.can_manage))"];
      if (groupId) {
        filters.push(`cg.id = $${index++}::uuid`);
        values.push(groupId);
      }
      if (checklistId) {
        filters.push(`c.id = $${index++}::uuid`);
        values.push(checklistId);
      }
      if (from) {
        filters.push(`s.submitted_at >= $${index++}::timestamptz`);
        values.push(`${from}T00:00:00+07:00`);
      }
      if (to) {
        filters.push(`s.submitted_at < $${index++}::date + INTERVAL '1 day'`);
        values.push(to);
      }

      const result = await getPool().query<{
        submitted_at: Date;
        cycle_key: string;
        group_name: string;
        checklist_name: string;
        submitter_name: string;
        department: string;
        sort_order: number;
        content_snapshot: string;
        answer: "yes" | "no";
        reason: string;
      }>(
        `SELECT s.submitted_at, s.cycle_key, cg.name AS group_name, c.name AS checklist_name,
           s.submitter_name, s.department, a.sort_order, a.content_snapshot, a.answer, a.reason
         FROM checklist_submissions s
         JOIN checklists c ON c.id = s.checklist_id
         JOIN checklist_groups cg ON cg.id = c.checklist_group_id
         JOIN checklist_submission_answers a ON a.submission_id = s.id
         WHERE ${filters.join(" AND ")}
         ORDER BY s.submitted_at DESC, s.id, a.sort_order`,
        values,
      );

      const rows = result.rows.map(row => ({
        "Thời gian nộp": new Intl.DateTimeFormat("vi-VN", { timeZone: "Asia/Ho_Chi_Minh", dateStyle: "short", timeStyle: "medium" }).format(row.submitted_at),
        "Kỳ": safeExcelText(row.cycle_key),
        "Nhóm": safeExcelText(row.group_name),
        "Checklist": safeExcelText(row.checklist_name),
        "Họ tên": safeExcelText(row.submitter_name),
        "Bộ phận": safeExcelText(row.department),
        "STT": row.sort_order,
        "Nội dung": safeExcelText(row.content_snapshot),
        "Yes/No": row.answer === "yes" ? "Yes" : "No",
        "Lý do": safeExcelText(row.reason),
      }));
      const worksheet = XLSX.utils.json_to_sheet(rows);
      const workbook = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(workbook, worksheet, "Báo cáo checklist");
      const buffer = XLSX.write(workbook, { bookType: "xlsx", type: "buffer" });
      res.set({
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="checklist-report-${new Date().toISOString().slice(0, 10)}.xlsx"`,
        "Cache-Control": "no-store",
      }).send(buffer);
    } catch (error) {
      respondError(res, error, "Checklist report");
    }
  });
}
