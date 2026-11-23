import { z } from "zod";

/** Parses "true"/"false" strictly. Anything else is a configuration error, never a silent default. */
const boolFlag = z
  .enum(["true", "false"], { message: 'must be "true" or "false"' })
  .transform((v) => v === "true");

export const envSchema = z
  .object({
    APP_MODE: z.enum(["development", "test", "production"]).default("development"),

    // --- Zero-budget controls (hard upper bounds; the database can only be stricter) ---
    BUDGET_LIMIT_INR: z.coerce.number().int().min(0).default(0),
    PAID_SERVICES_ENABLED: boolFlag.default(false),
    AUTO_SPENDING_ENABLED: boolFlag.default(false),

    // --- Providers ---
    AI_PROVIDER: z.enum(["mock", "claude"]).default("mock"),
    MEDIA_GEN_PROVIDER: z.enum(["disabled"]).default("disabled"),
    INSTAGRAM_PUBLISHING_MODE: z.enum(["mock", "live"]).default("mock"),
    META_GRAPH_VERSION: z.string().regex(/^v\d+\.\d+$/, "e.g. v25.0").optional(),
    STORAGE_DRIVER: z.enum(["local"]).default("local"),
    STORAGE_LOCAL_DIR: z.string().default(".data/storage"),

    // --- Infrastructure ---
    DATABASE_URL: z.string().url().default("postgres://icf:icf@localhost:54320/icf"),
    REDIS_URL: z.string().url().default("redis://localhost:6379"),
    API_PORT: z.coerce.number().int().min(1).max(65535).default(8787),
    WEB_ORIGIN: z.string().url().default("http://localhost:5173"),

    // --- Secrets ---
    AUTH_SECRET: z.string().min(32, "AUTH_SECRET must be at least 32 characters"),
    TOKEN_ENCRYPTION_KEY: z
      .string()
      .regex(/^[0-9a-fA-F]{64}$/, "TOKEN_ENCRYPTION_KEY must be 64 hex chars (32 bytes)")
      .optional(),
  })
  .superRefine((env, ctx) => {
    // Paid providers cannot be selected unless paid services are enabled AND a budget exists.
    const paidAllowed = env.PAID_SERVICES_ENABLED && env.BUDGET_LIMIT_INR > 0;
    if (env.AI_PROVIDER === "claude" && !paidAllowed) {
      ctx.addIssue({
        code: "custom",
        path: ["AI_PROVIDER"],
        message: "AI_PROVIDER=claude requires PAID_SERVICES_ENABLED=true and BUDGET_LIMIT_INR>0",
      });
    }
    if (env.INSTAGRAM_PUBLISHING_MODE === "live" && !env.META_GRAPH_VERSION) {
      ctx.addIssue({
        code: "custom",
        path: ["META_GRAPH_VERSION"],
        message: "INSTAGRAM_PUBLISHING_MODE=live requires META_GRAPH_VERSION",
      });
    }
    if (env.AUTO_SPENDING_ENABLED && !env.PAID_SERVICES_ENABLED) {
      ctx.addIssue({
        code: "custom",
        path: ["AUTO_SPENDING_ENABLED"],
        message: "AUTO_SPENDING_ENABLED=true is meaningless while PAID_SERVICES_ENABLED=false",
      });
    }
  });

export type Env = z.infer<typeof envSchema>;

export class ConfigError extends Error {
  constructor(public readonly issues: string[]) {
    super(`Invalid configuration:\n  - ${issues.join("\n  - ")}`);
    this.name = "ConfigError";
  }
}

/** Validates the given environment (defaults to process.env). Throws ConfigError listing every problem. */
export function loadEnv(source: Record<string, string | undefined> = process.env): Env {
  const result = envSchema.safeParse(source);
  if (!result.success) {
    throw new ConfigError(result.error.issues.map((i) => `${i.path.join(".") || "(root)"}: ${i.message}`));
  }
  return result.data;
}

/** Returns a copy of the env that is safe to log or send to the UI (no secrets). */
export function publicEnvSummary(env: Env) {
  return {
    appMode: env.APP_MODE,
    budgetLimitInr: env.BUDGET_LIMIT_INR,
    paidServicesEnabled: env.PAID_SERVICES_ENABLED,
    autoSpendingEnabled: env.AUTO_SPENDING_ENABLED,
    aiProvider: env.AI_PROVIDER,
    mediaGenProvider: env.MEDIA_GEN_PROVIDER,
    instagramPublishingMode: env.INSTAGRAM_PUBLISHING_MODE,
    storageDriver: env.STORAGE_DRIVER,
  };
}
