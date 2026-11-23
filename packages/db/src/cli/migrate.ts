import { createDb, runMigrations } from "../index";

const url = process.env.DATABASE_URL ?? "postgres://icf:icf@localhost:54320/icf";
const handle = createDb(url, { max: 1 });
try {
  await runMigrations(handle);
  console.log("✓ migrations applied");
} finally {
  await handle.close();
}
