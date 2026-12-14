/**
 * Prisma client singleton (Prisma 7 + better-sqlite3 driver adapter).
 *
 * One instance per process; dev hot-reload keeps a copy on globalThis to
 * avoid exhausting SQLite connections during HMR.
 */

import { PrismaBetterSqlite3 } from "@prisma/adapter-better-sqlite3";
// Relative (not "@/generated/...") so plain tsx scripts (npm run prune) resolve it too.
import { PrismaClient } from "../generated/prisma/client";

const globalForPrisma = globalThis as unknown as { prisma?: InstanceType<typeof PrismaClient> };

function createClient() {
  const adapter = new PrismaBetterSqlite3({
    url: "file:" + process.cwd() + "/prisma/dev.db",
  });
  return new PrismaClient({ adapter });
}

export const db = globalForPrisma.prisma ?? createClient();

if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = db;
