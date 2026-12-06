-- Mở Lối — PostgreSQL schema and demo seed data (admin + employee portal + chat)
-- Import into an empty PostgreSQL database, for example:
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f onboarding_portal_postgres.sql
-- This file creates application tables in the current schema (public by default).
-- Demo account rows intentionally have NULL password_hash. Set real credentials using
-- the application's scrypt password-hashing flow before enabling login.

BEGIN;

CREATE TABLE IF NOT EXISTS "users" (
    "id" SERIAL PRIMARY KEY,
    "openId" VARCHAR(64) NOT NULL UNIQUE,
    "name" TEXT,
    "email" VARCHAR(320),
    "loginMethod" VARCHAR(64),
    "role" VARCHAR(16) NOT NULL DEFAULT 'user',
    "createdAt" TIMESTAMP NOT NULL DEFAULT NOW(),
    "updatedAt" TIMESTAMP NOT NULL DEFAULT NOW(),
    "lastSignedIn" TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS onboarding_groups (
    id          UUID PRIMARY KEY,
    legacy_id   TEXT UNIQUE,
    name        VARCHAR(160) NOT NULL,
    slug        VARCHAR(180) NOT NULL UNIQUE,
    people_count INTEGER NOT NULL DEFAULT 0 CHECK (people_count >= 0),
    tone        VARCHAR(24) NOT NULL DEFAULT 'mint' CHECK (tone IN ('mint', 'blue', 'lavender')),
    is_active   BOOLEAN NOT NULL DEFAULT TRUE,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS admin_users (
    id            UUID PRIMARY KEY,
    email         VARCHAR(320) NOT NULL UNIQUE,
    display_name  VARCHAR(160) NOT NULL,
    role          VARCHAR(24) NOT NULL CHECK (role IN ('super_admin', 'group_manager')),
    password_hash TEXT,
    is_active     BOOLEAN NOT NULL DEFAULT TRUE,
    created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT admin_password_hash_nonempty CHECK (password_hash IS NULL OR length(password_hash) > 0)
);

CREATE TABLE IF NOT EXISTS admin_sessions (
    token_hash     CHAR(64) PRIMARY KEY,
    admin_user_id  UUID NOT NULL REFERENCES admin_users(id) ON DELETE CASCADE,
    expires_at     TIMESTAMPTZ NOT NULL,
    created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS group_permissions (
    user_id     UUID NOT NULL REFERENCES admin_users(id) ON DELETE CASCADE,
    group_id    UUID NOT NULL REFERENCES onboarding_groups(id) ON DELETE CASCADE,
    can_manage  BOOLEAN NOT NULL DEFAULT TRUE,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (user_id, group_id)
);

CREATE TABLE IF NOT EXISTS content_items (
    id             UUID PRIMARY KEY,
    legacy_id      TEXT UNIQUE,
    group_id       UUID NOT NULL REFERENCES onboarding_groups(id) ON DELETE CASCADE,
    title          VARCHAR(240) NOT NULL,
    description    VARCHAR(500) NOT NULL DEFAULT '',
    kind           VARCHAR(12) NOT NULL CHECK (kind IN ('text', 'pdf', 'image')),
    body           TEXT,
    storage_key    TEXT,
    external_url   TEXT,
    updated_label  VARCHAR(80) NOT NULL DEFAULT 'Vừa cập nhật',
    sort_order     INTEGER NOT NULL DEFAULT 0 CHECK (sort_order >= 0),
    view_count     BIGINT NOT NULL DEFAULT 0 CHECK (view_count >= 0),
    is_published   BOOLEAN NOT NULL DEFAULT TRUE,
    created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT content_payload_matches_kind CHECK (
      (kind = 'text' AND body IS NOT NULL AND storage_key IS NULL AND external_url IS NULL)
      OR (kind IN ('pdf', 'image') AND body IS NULL AND (storage_key IS NOT NULL OR external_url IS NOT NULL))
    )
);

-- Employee/user portal accounts are separate from administrator identities.
-- QR-only visitors may remain anonymous; rows here represent optional individual accounts.
CREATE TABLE IF NOT EXISTS portal_users (
    id             UUID PRIMARY KEY,
    email          VARCHAR(320) UNIQUE,
    employee_code  VARCHAR(80) UNIQUE,
    display_name   VARCHAR(160) NOT NULL,
    group_id       UUID NOT NULL REFERENCES onboarding_groups(id) ON DELETE RESTRICT,
    password_hash  TEXT,
    access_mode    VARCHAR(16) NOT NULL DEFAULT 'qr_only' CHECK (access_mode IN ('qr_only', 'account')),
    is_active      BOOLEAN NOT NULL DEFAULT TRUE,
    created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT portal_user_login_fields CHECK (
      (access_mode = 'qr_only') OR (access_mode = 'account' AND email IS NOT NULL)
    ),
    CONSTRAINT portal_user_password_hash_nonempty CHECK (password_hash IS NULL OR length(password_hash) > 0)
);

CREATE TABLE IF NOT EXISTS chat_conversations (
    id             UUID PRIMARY KEY,
    group_id       UUID NOT NULL REFERENCES onboarding_groups(id) ON DELETE CASCADE,
    portal_user_id UUID REFERENCES portal_users(id) ON DELETE SET NULL,
    visitor_name   VARCHAR(160),
    is_shared      BOOLEAN NOT NULL DEFAULT FALSE,
    status         VARCHAR(16) NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'closed')),
    created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS chat_messages (
    id                UUID PRIMARY KEY,
    legacy_id         TEXT UNIQUE,
    conversation_id   UUID NOT NULL REFERENCES chat_conversations(id) ON DELETE CASCADE,
    sender_type       VARCHAR(12) NOT NULL CHECK (sender_type IN ('admin', 'employee', 'visitor')),
    sender_admin_id   UUID REFERENCES admin_users(id) ON DELETE SET NULL,
    sender_user_id    UUID REFERENCES portal_users(id) ON DELETE SET NULL,
    message_text      TEXT NOT NULL CHECK (length(btrim(message_text)) > 0),
    read_at           TIMESTAMPTZ,
    created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT chat_sender_matches_type CHECK (
      (sender_type = 'admin' AND sender_admin_id IS NOT NULL AND sender_user_id IS NULL)
      OR (sender_type = 'employee' AND sender_user_id IS NOT NULL AND sender_admin_id IS NULL)
      OR (sender_type = 'visitor' AND sender_admin_id IS NULL AND sender_user_id IS NULL)
    )
);

CREATE INDEX IF NOT EXISTS idx_content_items_group_order
    ON content_items (group_id, is_published, sort_order, created_at);
CREATE INDEX IF NOT EXISTS idx_group_permissions_group
    ON group_permissions (group_id, user_id);
CREATE INDEX IF NOT EXISTS idx_admin_users_active_role
    ON admin_users (is_active, role);
CREATE INDEX IF NOT EXISTS idx_portal_users_group_active
    ON portal_users (group_id, is_active);
CREATE INDEX IF NOT EXISTS idx_chat_conversations_group_status
    ON chat_conversations (group_id, status, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_chat_messages_conversation_created
    ON chat_messages (conversation_id, created_at);
CREATE UNIQUE INDEX IF NOT EXISTS idx_chat_conversations_shared_group
    ON chat_conversations (group_id) WHERE is_shared;

-- Sample groups; stable IDs keep seed relations deterministic and avoid requiring extensions.
INSERT INTO onboarding_groups (id, name, slug) VALUES
 ('10000000-0000-4000-8000-000000000001', 'Khối Văn phòng', 'van-phong'),
 ('10000000-0000-4000-8000-000000000002', 'Vận hành & Kỹ thuật', 'van-hanh-ky-thuat'),
 ('10000000-0000-4000-8000-000000000003', 'Thực tập sinh', 'thuc-tap-sinh')
ON CONFLICT (slug) DO NOTHING;

-- Demo identities only. NULL password_hash means these rows cannot authenticate until
-- the trusted CLI setup flow assigns a modern scrypt password hash.
INSERT INTO admin_users (id, email, display_name, role, password_hash) VALUES
 ('20000000-0000-4000-8000-000000000001', 'admin@demo.vn', 'Nguyễn Minh Anh', 'super_admin', NULL),
 ('20000000-0000-4000-8000-000000000002', 'phutrach@demo.vn', 'Trần Quốc Bảo', 'group_manager', NULL)
ON CONFLICT (email) DO NOTHING;

-- Group manager may manage only the office and intern groups; super admin has global scope.
INSERT INTO group_permissions (user_id, group_id, can_manage) VALUES
 ('20000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000001', TRUE),
 ('20000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000003', TRUE)
ON CONFLICT (user_id, group_id) DO NOTHING;

-- Demo employee portal identities: password_hash remains NULL until a secure setup flow.
INSERT INTO portal_users (id, email, employee_code, display_name, group_id, password_hash, access_mode) VALUES
 ('40000000-0000-4000-8000-000000000001', 'nhanvien.vanphong@demo.vn', 'VP-DEMO-001', 'Lê Thanh Hà', '10000000-0000-4000-8000-000000000001', NULL, 'account'),
 ('40000000-0000-4000-8000-000000000002', 'nhanvien.vanhanh@demo.vn', 'VH-DEMO-001', 'Phạm Gia Huy', '10000000-0000-4000-8000-000000000002', NULL, 'account'),
 ('40000000-0000-4000-8000-000000000003', 'thuctap.demo@demo.vn', 'TT-DEMO-001', 'Võ Ngọc Mai', '10000000-0000-4000-8000-000000000003', NULL, 'account')
ON CONFLICT (id) DO NOTHING;

-- One example conversation and one employee message for testing the admin inbox schema.
INSERT INTO chat_conversations (id, group_id, portal_user_id, visitor_name) VALUES
 ('50000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000001', '40000000-0000-4000-8000-000000000001', 'Lê Thanh Hà')
ON CONFLICT (id) DO NOTHING;
INSERT INTO chat_messages (id, conversation_id, sender_type, sender_user_id, message_text) VALUES
 ('60000000-0000-4000-8000-000000000001', '50000000-0000-4000-8000-000000000001', 'employee', '40000000-0000-4000-8000-000000000001', 'Xin chào, tôi cần hỗ trợ trong ngày đầu tiên.')
ON CONFLICT (id) DO NOTHING;

-- Sample text and public illustration URLs from the demo. For real internal PDF/image files,
-- upload to private object storage and save its object identifier in storage_key instead;
-- do not put confidential file URLs in this table.
INSERT INTO content_items
 (id, group_id, title, description, kind, body, storage_key, external_url, sort_order, is_published)
VALUES
 ('30000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000001', 'Lời chào từ Mở Lối', 'Bắt đầu từ đây', 'text', E'Chào mừng bạn đến với Mở Lối!\n\nNgày đầu tiên có thể có nhiều điều mới. Hãy dành thời gian làm quen với mọi người và không gian làm việc. Bạn không cần nhớ tất cả ngay hôm nay — đội ngũ luôn sẵn sàng đồng hành.\n\nTrong tuần đầu, bạn sẽ gặp quản lý trực tiếp, hoàn thành các bước thiết lập tài khoản và cùng đội ngũ trao đổi về mục tiêu của mình.', NULL, NULL, 1, TRUE),
 ('30000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000001', 'Cẩm nang nhân viên', 'Quy định & chính sách', 'pdf', NULL, NULL, 'https://www.w3.org/WAI/ER/tests/xhtml/testfiles/resources/pdf/dummy.pdf', 2, TRUE),
 ('30000000-0000-4000-8000-000000000003', '10000000-0000-4000-8000-000000000001', 'Lịch trình ngày đầu', '8:45 — 17:00', 'text', E'08:45  ·  Chào đón & nhận thẻ nhân viên\n09:30  ·  Tham quan văn phòng\n10:15  ·  Thiết lập thiết bị và tài khoản\n13:30  ·  Gặp gỡ đội ngũ\n15:00  ·  Trao đổi cùng quản lý\n16:30  ·  Tổng kết ngày đầu', NULL, NULL, 3, TRUE),
 ('30000000-0000-4000-8000-000000000004', '10000000-0000-4000-8000-000000000001', 'Không gian làm việc', 'Sơ đồ văn phòng', 'image', NULL, NULL, 'https://images.unsplash.com/photo-1497366754035-f200968a6e72?auto=format&fit=crop&w=1000&q=80', 4, TRUE),
 ('30000000-0000-4000-8000-000000000005', '10000000-0000-4000-8000-000000000002', 'Chào mừng đến đội ngũ', 'Bắt đầu ca làm việc', 'text', E'Chào mừng bạn gia nhập đội ngũ Vận hành & Kỹ thuật. An toàn, phối hợp và giao tiếp rõ ràng luôn là ưu tiên hàng đầu.\n\nTrước khi bắt đầu công việc, hãy hoàn thành hướng dẫn an toàn, xác nhận trang bị bảo hộ và làm quen với người hướng dẫn ca của bạn.', NULL, NULL, 1, TRUE),
 ('30000000-0000-4000-8000-000000000006', '10000000-0000-4000-8000-000000000002', 'Quy trình an toàn', 'Hướng dẫn tại hiện trường', 'pdf', NULL, NULL, 'https://www.w3.org/WAI/ER/tests/xhtml/testfiles/resources/pdf/dummy.pdf', 2, TRUE),
 ('30000000-0000-4000-8000-000000000007', '10000000-0000-4000-8000-000000000002', 'Sơ đồ khu vực', 'Khu vực vận hành', 'image', NULL, NULL, 'https://images.unsplash.com/photo-1581091226825-a6a2a5aee158?auto=format&fit=crop&w=1000&q=80', 3, TRUE),
 ('30000000-0000-4000-8000-000000000008', '10000000-0000-4000-8000-000000000003', 'Hành trình thực tập', 'Cùng phát triển mỗi ngày', 'text', E'Chào mừng bạn đến với chương trình thực tập. Đây là cơ hội để học hỏi, thử sức và tạo ra những đóng góp có ý nghĩa.\n\nHãy chủ động đặt câu hỏi, ghi lại những điều mới và trao đổi thường xuyên với người hướng dẫn. Mọi câu hỏi đều được chào đón.', NULL, NULL, 1, TRUE),
 ('30000000-0000-4000-8000-000000000009', '10000000-0000-4000-8000-000000000003', 'Checklist tuần đầu', 'Những điều cần hoàn thành', 'pdf', NULL, NULL, 'https://www.w3.org/WAI/ER/tests/xhtml/testfiles/resources/pdf/dummy.pdf', 2, TRUE)
ON CONFLICT (id) DO NOTHING;

COMMIT;
