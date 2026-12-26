BEGIN;

CREATE TABLE IF NOT EXISTS checklist_departments (
    id UUID PRIMARY KEY,
    checklist_group_id UUID NOT NULL REFERENCES checklist_groups(id) ON DELETE CASCADE,
    name VARCHAR(160) NOT NULL,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    deleted_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_checklist_departments_name
    ON checklist_departments (checklist_group_id, lower(name))
    WHERE is_active AND deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_checklist_departments_group
    ON checklist_departments (checklist_group_id, is_active);

COMMIT;
