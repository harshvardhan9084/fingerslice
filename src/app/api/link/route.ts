/**
 * POST /api/link — TRD Section 9 Method 2 (login-correlated validation).
 *
 * Call this at login time with the authenticated user id. The current
 * visitor's device record (resolved from the Phase 0 cookie, or passed
 * explicitly by API clients) is linked to the user, producing one row of
 * login ground truth. Repeated logins from the same user — a new browser,
 * cleared storage — should resolve to the same device record; /api/accuracy
 * measures the share that do, over a rolling window.
 */

import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";

const COOKIE_NAME = "fs_vid";

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json().catch(() => null)) as {
      userId?: unknown;
      deviceId?: unknown;
      visitId?: unknown;
    } | null;

    const userId = typeof body?.userId === "string" ? body.userId.trim() : "";
    if (!userId || userId.length > 128) {
      return NextResponse.json(
        { error: "userId is required (string, 1-128 chars)" },
        { status: 400 },
      );
    }

    let deviceId = typeof body?.deviceId === "string" && body.deviceId ? body.deviceId : null;
    const visitId =
      typeof body?.visitId === "string" && body.visitId ? body.visitId : null;

    if (deviceId) {
      const device = await db.device.findUnique({ where: { id: deviceId } });
      if (!device) {
        return NextResponse.json({ error: "deviceId not found" }, { status: 404 });
      }
    } else {
      // Resolve the current visitor's device from the Phase 0 cookie.
      const cookieId = req.cookies.get(COOKIE_NAME)?.value ?? null;
      if (!cookieId) {
        return NextResponse.json(
          {
            error:
              "no device attribution available: pass deviceId, or send the fs_vid cookie (call /api/identify first)",
          },
          { status: 400 },
        );
      }
      const device = await db.device.findFirst({
        where: { cookieIds: { contains: `"${cookieId}"` } },
        orderBy: { lastSeen: "desc" },
      });
      if (!device) {
        return NextResponse.json(
          { error: "cookie does not map to a known device — identify first" },
          { status: 400 },
        );
      }
      deviceId = device.id;
    }

    // Idempotent per (user, device, visit): replaying the exact same link is
    // a no-op, but a genuinely new login event on the same device (a repeat
    // visit) is recorded — it is a "correct" sample for /api/accuracy, not
    // noise. Rows without a visitId dedupe against each other per device.
    const existing = await db.userLink.findFirst({
      where: { userId, deviceId, visitId },
    });
    if (existing) {
      return NextResponse.json({ link: existing, created: false });
    }

    const link = await db.userLink.create({
      data: { userId, deviceId, visitId },
    });
    return NextResponse.json({ link, created: true });
  } catch (err) {
    console.error("[link]", err);
    return NextResponse.json({ error: "link failed" }, { status: 500 });
  }
}
