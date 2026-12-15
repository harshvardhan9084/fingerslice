/**
 * POST /api/identify — the public entry point of the pipeline.
 *
 * Takes a client signal vector, enriches it with server-side context
 * (UA family, salted IP-subnet hash, Phase 0 cookie), runs bucketing +
 * weighted scoring + three-way threshold, persists everything, and answers
 * with the decision plus a full per-signal breakdown.
 */

import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { parseUserAgent } from "@/lib/ua";
import { ipSubnetHash, newVisitorCookieId } from "@/lib/request-context";
import { normalizeSignalVector } from "@/lib/normalize-vector";
import { identify } from "@/lib/matching/pipeline";


const COOKIE_NAME = "fs_vid";
const COOKIE_MAX_AGE = 60 * 60 * 24 * 365; // 1 year

/**
 * CORS for the drop-in embed: other-origin sites POST here when running
 * fingerslice as the identification service for their own site (the browser
 * bundle, /fingerslice.js). Default is open ("*") so the embed works out of
 * the box; lock it down in production with e.g.
 * FINGERSLICE_CORS_ORIGINS="https://yoursite.com,https://other.com".
 */
const corsOrigins = (process.env.FINGERSLICE_CORS_ORIGINS ?? "*")
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean);

function corsHeaders(req: NextRequest): Record<string, string> {
  const origin = req.headers.get("origin");
  if (!origin) return {};
  const allow = corsOrigins.includes("*")
    ? "*"
    : corsOrigins.includes(origin)
      ? origin
      : null;
  if (!allow) return { Vary: "Origin" };
  return {
    "Access-Control-Allow-Origin": allow,
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    ...(allow === "*" ? {} : { Vary: "Origin" }),
  };
}

export async function OPTIONS(req: NextRequest) {
  return new NextResponse(null, { status: 204, headers: corsHeaders(req) });
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json().catch(() => null)) as {
      vector?: unknown;
      ignoreCookie?: boolean;
    } | null;
    if (!body) {
      return NextResponse.json({ error: "invalid JSON body" }, {
        status: 400,
        headers: corsHeaders(req),
      });
    }

    const vector = normalizeSignalVector(body.vector);
    const ua = parseUserAgent(req.headers.get("user-agent"));

    // Phase 0 baseline: a plain storage cookie. "ignoreCookie" simulates
    // cleared storage / incognito — the cookie is neither read nor set, so
    // the decision is driven purely by signals (the point of the project).
    const existingCookie = req.cookies.get(COOKIE_NAME)?.value ?? null;
    const cookieId = body.ignoreCookie ? null : (existingCookie ?? newVisitorCookieId());
    const isNewCookie = !body.ignoreCookie && !existingCookie;

    const ctx = {
      uaFamily: ua.family,
      uaFull: ua.full,
      ipSubnetHash: ipSubnetHash(
        req.headers.get("x-forwarded-for"),
        req.headers.get("x-real-ip"),
      ),
      cookieId,
    };

    const outcome = await identify(db, vector, ctx);

    const res = NextResponse.json({
      ...outcome,
      hardened: Boolean(vector.canvas?.noise || vector.audio?.noise),
      cookieId,
    });
    for (const [key, value] of Object.entries(corsHeaders(req))) {
      res.headers.set(key, value);
    }
    if (isNewCookie) {
      res.cookies.set(COOKIE_NAME, cookieId ?? "", {
        httpOnly: true,
        sameSite: "lax",
        path: "/",
        maxAge: COOKIE_MAX_AGE,
      });
    }
    return res;
  } catch (err) {
    console.error("[identify]", err);
    return NextResponse.json({ error: "identify pipeline failed" }, {
      status: 500,
      headers: corsHeaders(req),
    });
  }
}
