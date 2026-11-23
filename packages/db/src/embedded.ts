// Runs a real PostgreSQL 17 server from the `embedded-postgres` npm package (official binaries,
// MIT-licensed wrapper). Local development and tests only: no system install, no admin rights, no cost.
import { existsSync } from "node:fs";
import EmbeddedPostgres from "embedded-postgres";

export interface EmbeddedPgOptions {
  dataDir: string;
  port: number;
  user?: string;
  password?: string;
  database?: string;
  persistent?: boolean;
}

export interface EmbeddedPgHandle {
  url: string;
  stop(): Promise<void>;
}

export async function startEmbeddedPostgres(opts: EmbeddedPgOptions): Promise<EmbeddedPgHandle> {
  const user = opts.user ?? "icf";
  const password = opts.password ?? "icf";
  const database = opts.database ?? "icf";
  const pg = new EmbeddedPostgres({
    databaseDir: opts.dataDir,
    user,
    password,
    port: opts.port,
    persistent: opts.persistent ?? true,
    onLog: () => {},
    onError: (e: unknown) => console.error("[postgres]", e),
  });

  const fresh = !existsSync(`${opts.dataDir}/PG_VERSION`);
  if (fresh) await pg.initialise();
  await pg.start();
  if (fresh) {
    await pg.createDatabase(database);
  }
  return {
    url: `postgres://${user}:${password}@localhost:${opts.port}/${database}`,
    stop: () => pg.stop(),
  };
}
