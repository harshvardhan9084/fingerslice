/**
 * Prisma client singleton (Prisma 7 + better-sqlite3 driver adapter).
 *
 * One instance per process; dev hot-reload keeps a copy on globalThis to
 * avoid exhausting SQLite connections during HMR.
 *
 * All visitor data lives in ONE SQLite file. It defaults to
 * <cwd>/prisma/dev.db; set FINGERSLICE_DB_PATH to put it anywhere else
 * (e.g. a Docker volume: /data/fingerslice.db). prisma.config.ts and
 * `npm run db:reset` read the same variable, so the CLI, the reset script
 * and the app always operate on the same file.
 */

import { PrismaBetterSqlite3 } from "@prisma/adapter-better-sqlite3";
// Relative (not "@/generated/...") so plain tsx scripts (npm run prune) resolve it too.
import { PrismaClient } from "../generated/prisma/client";

const globalForPrisma = globalThis as unknown as { prisma?: InstanceType<typeof PrismaClient> };

/** Resolve the SQLite file: absolute paths pass through, relative resolve from cwd. */
export function resolveDbFile(): string {
  const configured = process.env.FINGERSLICE_DB_PATH;
  if (!configured) return process.cwd() + "/prisma/dev.db";
  return configured.startsWith("/") ? configured : process.cwd() + "/" + configured;
}

function createClient() {
  const adapter = new PrismaBetterSqlite3({
    url: "file:" + resolveDbFile(),
  });
  return new PrismaClient({ adapter });
}

export const db = globalForPrisma.prisma ?? createClient();

if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = db;
