import { sql } from "drizzle-orm";
import {
  bigint,
  bigserial,
  boolean,
  check,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  smallint,
  text,
  timestamp,
  uniqueIndex,
  index,
  uuid,
} from "drizzle-orm/pg-core";

const ts = (name: string) => timestamp(name, { withTimezone: true });
const createdAt = () => ts("created_at").notNull().defaultNow();
const updatedAt = () => ts("updated_at").notNull().defaultNow();

// ---------------------------------------------------------------------------
// Authentication (Better Auth core tables) + installation-wide role
// ---------------------------------------------------------------------------
export const userRole = pgEnum("user_role", ["owner", "admin", "editor", "viewer"]);

export const user = pgTable("user", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: boolean("email_verified").notNull().default(false),
  image: text("image"),
  role: userRole("role").notNull().default("viewer"),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const session = pgTable(
  "session",
  {
    id: text("id").primaryKey(),
    expiresAt: ts("expires_at").notNull(),
    token: text("token").notNull().unique(),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("session_user_idx").on(t.userId)],
);

export const account = pgTable(
  "account",
  {
    id: text("id").primaryKey(),
    accountId: text("account_id").notNull(),
    providerId: text("provider_id").notNull(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    accessToken: text("access_token"),
    refreshToken: text("refresh_token"),
    idToken: text("id_token"),
    accessTokenExpiresAt: ts("access_token_expires_at"),
    refreshTokenExpiresAt: ts("refresh_token_expires_at"),
    scope: text("scope"),
    password: text("password"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("account_user_idx").on(t.userId)],
);

export const verification = pgTable("verification", {
  id: text("id").primaryKey(),
  identifier: text("identifier").notNull(),
  value: text("value").notNull(),
  expiresAt: ts("expires_at").notNull(),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

// ---------------------------------------------------------------------------
// Brand + operating controls
// ---------------------------------------------------------------------------
export const brandProfiles = pgTable("brand_profiles", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  timezone: text("timezone").notNull().default("Asia/Kolkata"),
  createdBy: text("created_by").references(() => user.id),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const operatingMode = pgEnum("operating_mode", ["test", "live"]);

export const systemControls = pgTable("system_controls", {
  brandId: uuid("brand_id")
    .primaryKey()
    .references(() => brandProfiles.id, { onDelete: "cascade" }),
  // Safe defaults: publishing is paused and the brand is in test mode until an owner changes it.
  publishingPaused: boolean("publishing_paused").notNull().default(true),
  productionPaused: boolean("production_paused").notNull().default(false),
  mode: operatingMode("mode").notNull().default("test"),
  pausedReason: text("paused_reason"),
  updatedBy: text("updated_by").references(() => user.id),
  updatedAt: updatedAt(),
});

// ---------------------------------------------------------------------------
// Budget controller (amounts in paise; ₹1 = 100 paise)
// ---------------------------------------------------------------------------
export const budgetSettings = pgTable(
  "budget_settings",
  {
    id: smallint("id").primaryKey().default(1),
    limitPaise: bigint("limit_paise", { mode: "number" }).notNull().default(0),
    paidServicesEnabled: boolean("paid_services_enabled").notNull().default(false),
    autoSpendingEnabled: boolean("auto_spending_enabled").notNull().default(false),
    updatedBy: text("updated_by").references(() => user.id),
    updatedAt: updatedAt(),
  },
  (t) => [
    check("budget_settings_single_row", sql`${t.id} = 1`),
    check("budget_settings_limit_nonneg", sql`${t.limitPaise} >= 0`),
  ],
);

export const budgetChanges = pgTable("budget_changes", {
  id: uuid("id").primaryKey().defaultRandom(),
  changedBy: text("changed_by")
    .notNull()
    .references(() => user.id),
  before: jsonb("before").notNull(),
  after: jsonb("after").notNull(),
  reason: text("reason").notNull(),
  createdAt: createdAt(),
});

export const spendOutcome = pgEnum("spend_outcome", ["blocked", "authorized", "settled", "released"]);

export const spendEvents = pgTable(
  "spend_events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    provider: text("provider").notNull(),
    operation: text("operation").notNull(),
    isPaid: boolean("is_paid").notNull(),
    estimatedPaise: bigint("estimated_paise", { mode: "number" }).notNull().default(0),
    actualPaise: bigint("actual_paise", { mode: "number" }),
    outcome: spendOutcome("outcome").notNull(),
    reason: text("reason"),
    actor: text("actor").notNull(),
    context: jsonb("context"),
    createdAt: createdAt(),
    settledAt: ts("settled_at"),
  },
  (t) => [index("spend_events_created_idx").on(t.createdAt)],
);

// ---------------------------------------------------------------------------
// Audit log (append-only; enforced by trigger in migration 0001)
// ---------------------------------------------------------------------------
export const auditLogs = pgTable(
  "audit_logs",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    actorUserId: text("actor_user_id"),
    actorSystem: text("actor_system"),
    action: text("action").notNull(),
    entityType: text("entity_type").notNull(),
    entityId: text("entity_id"),
    before: jsonb("before"),
    after: jsonb("after"),
    ip: text("ip"),
    createdAt: createdAt(),
  },
  (t) => [
    index("audit_entity_idx").on(t.entityType, t.entityId, t.createdAt),
    check("audit_actor_present", sql`${t.actorUserId} IS NOT NULL OR ${t.actorSystem} IS NOT NULL`),
  ],
);

// ---------------------------------------------------------------------------
// Skills registry
// ---------------------------------------------------------------------------
export const skillVersionStatus = pgEnum("skill_version_status", [
  "draft",
  "candidate",
  "approved",
  "active",
  "retired",
]);
export const skillVersionSource = pgEnum("skill_version_source", ["seed", "human", "evolution"]);

export const skillDefinitions = pgTable("skill_definitions", {
  id: uuid("id").primaryKey().defaultRandom(),
  slug: text("slug").notNull().unique(),
  name: text("name").notNull(),
  stages: text("stages").array().notNull(),
  responsibility: text("responsibility").notNull(),
  activeVersionId: uuid("active_version_id"),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const skillVersions = pgTable(
  "skill_versions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    skillId: uuid("skill_id")
      .notNull()
      .references(() => skillDefinitions.id, { onDelete: "cascade" }),
    version: text("version").notNull(),
    contentHash: text("content_hash").notNull(),
    status: skillVersionStatus("status").notNull().default("draft"),
    source: skillVersionSource("source").notNull(),
    instructionsMd: text("instructions_md").notNull(),
    frontmatter: jsonb("frontmatter").notNull(),
    inputSchema: jsonb("input_schema").notNull(),
    outputSchema: jsonb("output_schema").notNull(),
    sharedFiles: jsonb("shared_files").notNull(),
    changelogMd: text("changelog_md").notNull(),
    approvedBy: text("approved_by").references(() => user.id),
    approvedAt: ts("approved_at"),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("skill_versions_hash_uq").on(t.skillId, t.contentHash),
    uniqueIndex("skill_versions_version_uq").on(t.skillId, t.version),
  ],
);

// ---------------------------------------------------------------------------
// Content Factory runs
// ---------------------------------------------------------------------------
export const factoryRunStatus = pgEnum("factory_run_status", [
  "running",
  "awaiting_approval",
  "escalated",
  "completed",
  "aborted",
  "failed",
]);

export const factoryRuns = pgTable(
  "factory_runs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    brandId: uuid("brand_id")
      .notNull()
      .references(() => brandProfiles.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    status: factoryRunStatus("status").notNull().default("running"),
    currentStage: text("current_stage").notNull(),
    mode: operatingMode("mode").notNull().default("test"),
    budgetLimitPaise: bigint("budget_limit_paise", { mode: "number" }).notNull().default(0),
    spentPaise: bigint("spent_paise", { mode: "number" }).notNull().default(0),
    escalationReason: text("escalation_reason"),
    approvedBy: text("approved_by").references(() => user.id),
    approvedAt: ts("approved_at"),
    createdBy: text("created_by").references(() => user.id),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    finishedAt: ts("finished_at"),
  },
  (t) => [index("factory_runs_brand_status_idx").on(t.brandId, t.status)],
);

export const stageRunStatus = pgEnum("stage_run_status", [
  "queued",
  "running",
  "succeeded",
  "failed",
  "interrupted",
  "skipped",
  "not_available",
]);

export const factoryStageRuns = pgTable(
  "factory_stage_runs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    runId: uuid("run_id")
      .notNull()
      .references(() => factoryRuns.id, { onDelete: "cascade" }),
    stage: text("stage").notNull(),
    attempt: integer("attempt").notNull(),
    status: stageRunStatus("status").notNull().default("queued"),
    skillVersionId: uuid("skill_version_id").references(() => skillVersions.id),
    input: jsonb("input"),
    output: jsonb("output"),
    validation: jsonb("validation"),
    decision: jsonb("decision"),
    instruction: text("instruction"),
    error: text("error"),
    startedAt: ts("started_at"),
    finishedAt: ts("finished_at"),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("stage_runs_attempt_uq").on(t.runId, t.stage, t.attempt)],
);

// ---------------------------------------------------------------------------
// AI Brain
// ---------------------------------------------------------------------------
export const noteKind = pgEnum("brain_note_kind", ["authored", "rendered", "run"]);
export const provenance = pgEnum("provenance", ["verified_fact", "observed", "ai_interpretation", "mixed"]);

export const brainNotes = pgTable(
  "brain_notes",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    brandId: uuid("brand_id")
      .notNull()
      .references(() => brandProfiles.id, { onDelete: "cascade" }),
    path: text("path").notNull(),
    kind: noteKind("kind").notNull(),
    provenance: provenance("provenance").notNull(),
    title: text("title").notNull(),
    tags: text("tags").array().notNull().default(sql`'{}'::text[]`),
    bodyMd: text("body_md").notNull(),
    version: integer("version").notNull().default(1),
    createdBy: text("created_by").notNull(),
    updatedBy: text("updated_by").notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex("brain_notes_path_uq").on(t.brandId, t.path),
    check("brain_notes_path_safe", sql`${t.path} ~ '^[a-z0-9][a-z0-9/_-]*\\.md$' AND ${t.path} !~ '\\.\\.'`),
  ],
);

export const brainNoteRevisions = pgTable("brain_note_revisions", {
  id: uuid("id").primaryKey().defaultRandom(),
  noteId: uuid("note_id")
    .notNull()
    .references(() => brainNotes.id, { onDelete: "cascade" }),
  version: integer("version").notNull(),
  title: text("title").notNull(),
  tags: text("tags").array().notNull(),
  bodyMd: text("body_md").notNull(),
  editedBy: text("edited_by").notNull(),
  createdAt: createdAt(),
});

export const aiMemory = pgTable(
  "ai_memory",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    brandId: uuid("brand_id")
      .notNull()
      .references(() => brandProfiles.id, { onDelete: "cascade" }),
    type: text("type").notNull(),
    content: text("content").notNull(),
    provenance: provenance("provenance").notNull(),
    importance: smallint("importance").notNull().default(3),
    sourceRef: jsonb("source_ref"),
    expiresAt: ts("expires_at"),
    createdAt: createdAt(),
  },
  (t) => [
    index("ai_memory_brand_type_idx").on(t.brandId, t.type),
    check("ai_memory_importance_range", sql`${t.importance} BETWEEN 1 AND 5`),
  ],
);
