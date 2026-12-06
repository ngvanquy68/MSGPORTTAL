BEGIN;

ALTER TABLE content_items
    ADD COLUMN IF NOT EXISTS view_count BIGINT NOT NULL DEFAULT 0;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint
        WHERE conname = 'content_items_view_count_check'
          AND conrelid = 'content_items'::regclass
    ) THEN
        ALTER TABLE content_items
            ADD CONSTRAINT content_items_view_count_check CHECK (view_count >= 0);
    END IF;
END $$;

COMMIT;
