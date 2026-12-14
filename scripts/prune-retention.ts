/**
 * Manual retention sweep (TRD Section 8): deletes visits, ambiguous cases,
 * and devices older than the retention window. Run with `npm run prune`;
 * override the window with FINGERSLICE_RETENTION_DAYS (30..3650).
 */

import { pruneExpiredData, retentionDays } from "../src/lib/retention";

async function main() {
  const days = retentionDays();
  const result = await pruneExpiredData(days);
  console.log(`retention window: ${days} days (cutoff ${result.cutoff.toISOString()})`);
  console.log(
    `deleted: ${result.visits} visits, ${result.ambiguous} ambiguous cases, ${result.devices} devices`,
  );
  process.exit(0);
}

main().catch((err) => {
  console.error("prune failed:", err);
  process.exit(1);
});
