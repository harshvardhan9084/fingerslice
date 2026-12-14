/**
 * DELETE /api/devices/[id] — the data-deletion path (TRD Section 8).
 *
 * A deletion request (GDPR / DPDP / CCPA) must be satisfiable: this removes
 * the canonical device record AND every visit that referenced it. Raw visits
 * without a device are untouched by design (ambiguous queue data asset).
 */

import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";


export async function DELETE(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  try {
    const visitsDeleted = await db.visit.deleteMany({ where: { deviceId: id } });
    const device = await db.device.delete({ where: { id } });
    return NextResponse.json({
      deleted: device.id,
      visitsDeleted: visitsDeleted.count,
    });
  } catch {
    return NextResponse.json({ error: "device not found" }, { status: 404 });
  }
}
