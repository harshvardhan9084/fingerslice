import { defineConfig } from "prisma/config";

// Same variable the runtime client reads (src/lib/db.ts) so `prisma db push`,
// `npm run db:reset` and the app always operate on the same SQLite file.
const dbFile = process.env.FINGERSLICE_DB_PATH ?? "./prisma/dev.db";

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
  },
  datasource: {
    url: "file:" + dbFile,
  },
});
