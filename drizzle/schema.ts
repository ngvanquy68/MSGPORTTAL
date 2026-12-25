import { pgTable, serial, text, timestamp, varchar, uuid, boolean, integer } from "drizzle-orm/pg-core";

/**
 * Core user table backing auth flow.
 * Extend this file with additional tables as your product grows.
 * Columns use camelCase to match both database fields and generated types.
 */
export const users = pgTable("users", {
  /**
   * Surrogate primary key. Auto-incremented numeric value managed by the database.
   * Use this for relations between tables.
   */
  id: serial("id").primaryKey(),
  /** Manus OAuth identifier (openId) returned from the OAuth callback. Unique per user. */
  openId: varchar("openId", { length: 64 }).notNull().unique(),
  name: text("name"),
  email: varchar("email", { length: 320 }),
  loginMethod: varchar("loginMethod", { length: 64 }),
  role: varchar("role", { length: 16, enum: ["user", "admin"] }).default("user").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().$onUpdate(() => new Date()).notNull(),
  lastSignedIn: timestamp("lastSignedIn").defaultNow().notNull(),
});

export type User = typeof users.$inferSelect;
export type InsertUser = typeof users.$inferInsert;

export const checklistGroups = pgTable("checklist_groups", {
  id: uuid("id").primaryKey(),
  onboardingGroupId: uuid("onboarding_group_id").notNull(),
  name: varchar("name", { length: 160 }).notNull(),
  cycle: varchar("cycle", { length: 8 }).notNull(),
  isActive: boolean("is_active").notNull().default(true),
  deletedAt: timestamp("deleted_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

export const checklists = pgTable("checklists", {
  id: uuid("id").primaryKey(),
  checklistGroupId: uuid("checklist_group_id").notNull(),
  name: varchar("name", { length: 240 }).notNull(),
  qrToken: varchar("qr_token", { length: 64 }).notNull(),
  isActive: boolean("is_active").notNull().default(true),
  deletedAt: timestamp("deleted_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

export const checklistItems = pgTable("checklist_items", {
  id: uuid("id").primaryKey(),
  checklistId: uuid("checklist_id").notNull(),
  content: text("content").notNull(),
  sortOrder: integer("sort_order").notNull(),
  isActive: boolean("is_active").notNull().default(true),
  deletedAt: timestamp("deleted_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

export const checklistSubmissions = pgTable("checklist_submissions", {
  id: uuid("id").primaryKey(),
  checklistId: uuid("checklist_id").notNull(),
  submitterName: varchar("submitter_name", { length: 160 }).notNull(),
  department: varchar("department", { length: 160 }).notNull(),
  submitterIdentityHash: varchar("submitter_identity_hash", { length: 64 }).notNull(),
  cycleKey: varchar("cycle_key", { length: 32 }).notNull(),
  submittedAt: timestamp("submitted_at", { withTimezone: true }).defaultNow().notNull(),
});

export const checklistSubmissionAnswers = pgTable("checklist_submission_answers", {
  id: uuid("id").primaryKey(),
  submissionId: uuid("submission_id").notNull(),
  checklistItemId: uuid("checklist_item_id"),
  sortOrder: integer("sort_order").notNull(),
  contentSnapshot: text("content_snapshot").notNull(),
  answer: varchar("answer", { length: 3 }).notNull(),
  reason: text("reason").notNull(),
});

export const checklistDepartments = pgTable("checklist_departments", {
  id: uuid("id").primaryKey(),
  checklistGroupId: uuid("checklist_group_id").notNull(),
  name: varchar("name", { length: 160 }).notNull(),
  isActive: boolean("is_active").notNull().default(true),
  deletedAt: timestamp("deleted_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});