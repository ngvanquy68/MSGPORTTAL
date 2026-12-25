BEGIN;

CREATE TABLE IF NOT EXISTS checklist_groups (
    id UUID PRIMARY KEY,
    onboarding_group_id UUID NOT NULL REFERENCES onboarding_groups(id) ON DELETE CASCADE,
    name VARCHAR(160) NOT NULL,
    cycle VARCHAR(8) NOT NULL CHECK (cycle IN ('day', 'week', 'month', 'quarter')),
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    deleted_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS checklists (
    id UUID PRIMARY KEY,
    checklist_group_id UUID NOT NULL REFERENCES checklist_groups(id) ON DELETE CASCADE,
    name VARCHAR(240) NOT NULL,
    qr_token VARCHAR(64) NOT NULL UNIQUE,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    deleted_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS checklist_items (
    id UUID PRIMARY KEY,
    checklist_id UUID NOT NULL REFERENCES checklists(id) ON DELETE CASCADE,
    content TEXT NOT NULL,
    sort_order INTEGER NOT NULL CHECK (sort_order >= 1),
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    deleted_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS checklist_submissions (
    id UUID PRIMARY KEY,
    checklist_id UUID NOT NULL REFERENCES checklists(id) ON DELETE RESTRICT,
    submitter_name VARCHAR(160) NOT NULL,
    department VARCHAR(160) NOT NULL,
    submitter_identity_hash CHAR(64) NOT NULL,
    cycle_key VARCHAR(32) NOT NULL,
    submitted_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_checklist_submission_person_cycle
    ON checklist_submissions (checklist_id, submitter_identity_hash, cycle_key);

CREATE TABLE IF NOT EXISTS checklist_submission_answers (
    id UUID PRIMARY KEY,
    submission_id UUID NOT NULL REFERENCES checklist_submissions(id) ON DELETE CASCADE,
    checklist_item_id UUID REFERENCES checklist_items(id) ON DELETE SET NULL,
    sort_order INTEGER NOT NULL,
    content_snapshot TEXT NOT NULL,
    answer VARCHAR(3) NOT NULL CHECK (answer IN ('yes', 'no')),
    reason TEXT NOT NULL DEFAULT ''
);

CREATE INDEX IF NOT EXISTS idx_checklist_groups_onboarding
    ON checklist_groups (onboarding_group_id, is_active);
CREATE INDEX IF NOT EXISTS idx_checklists_group
    ON checklists (checklist_group_id, is_active);
CREATE INDEX IF NOT EXISTS idx_checklist_items_checklist
    ON checklist_items (checklist_id, is_active, sort_order);
CREATE INDEX IF NOT EXISTS idx_checklist_submissions_checklist_cycle
    ON checklist_submissions (checklist_id, cycle_key, submitted_at);
CREATE INDEX IF NOT EXISTS idx_checklist_answers_submission
    ON checklist_submission_answers (submission_id);

COMMIT;
