BEGIN;

ALTER TABLE onboarding_groups
    ADD COLUMN IF NOT EXISTS legacy_id TEXT,
    ADD COLUMN IF NOT EXISTS people_count INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS tone VARCHAR(24) NOT NULL DEFAULT 'mint';

ALTER TABLE onboarding_groups
    DROP CONSTRAINT IF EXISTS onboarding_groups_people_count_check,
    ADD CONSTRAINT onboarding_groups_people_count_check CHECK (people_count >= 0),
    DROP CONSTRAINT IF EXISTS onboarding_groups_tone_check,
    ADD CONSTRAINT onboarding_groups_tone_check CHECK (tone IN ('mint', 'blue', 'lavender'));

CREATE UNIQUE INDEX IF NOT EXISTS idx_onboarding_groups_legacy_id
    ON onboarding_groups (legacy_id) WHERE legacy_id IS NOT NULL;

ALTER TABLE content_items
    ADD COLUMN IF NOT EXISTS legacy_id TEXT,
    ADD COLUMN IF NOT EXISTS updated_label VARCHAR(80) NOT NULL DEFAULT 'Vừa cập nhật';

CREATE UNIQUE INDEX IF NOT EXISTS idx_content_items_legacy_id
    ON content_items (legacy_id) WHERE legacy_id IS NOT NULL;

ALTER TABLE chat_conversations
    ADD COLUMN IF NOT EXISTS is_shared BOOLEAN NOT NULL DEFAULT FALSE;

CREATE UNIQUE INDEX IF NOT EXISTS idx_chat_conversations_shared_group
    ON chat_conversations (group_id) WHERE is_shared;

ALTER TABLE chat_messages
    ADD COLUMN IF NOT EXISTS legacy_id TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS idx_chat_messages_legacy_id
    ON chat_messages (legacy_id) WHERE legacy_id IS NOT NULL;

ALTER TABLE chat_messages
    DROP CONSTRAINT IF EXISTS chat_messages_sender_type_check,
    ADD CONSTRAINT chat_messages_sender_type_check
        CHECK (sender_type IN ('admin', 'employee', 'visitor')),
    DROP CONSTRAINT IF EXISTS chat_sender_matches_type,
    ADD CONSTRAINT chat_sender_matches_type CHECK (
      (sender_type = 'admin' AND sender_admin_id IS NOT NULL AND sender_user_id IS NULL)
      OR (sender_type = 'employee' AND sender_admin_id IS NULL AND sender_user_id IS NOT NULL)
      OR (sender_type = 'visitor' AND sender_admin_id IS NULL AND sender_user_id IS NULL)
    );

COMMIT;
