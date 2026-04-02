import { NextRequest } from "next/server";
import { getDb } from "@/lib/mongodb";

// ---------------------------------------------------------------------------
// Auth
// ---------------------------------------------------------------------------

function isAuthorized(request: NextRequest): boolean {
  const configuredKey = process.env.API_KEY;
  if (!configuredKey) return true; // no key configured → open
  return request.headers.get("x-api-key") === configuredKey;
}

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

interface ScanBody {
  value: string;
  timestamp: string;
  deviceId: string;
  format?: string;
  metadata?: Record<string, unknown>;
}

function isValidScan(body: unknown): body is ScanBody {
  if (typeof body !== "object" || body === null) return false;
  const b = body as Record<string, unknown>;
  return (
    typeof b.value === "string" &&
    b.value.trim().length > 0 &&
    typeof b.timestamp === "string" &&
    !isNaN(Date.parse(b.timestamp)) &&
    typeof b.deviceId === "string" &&
    b.deviceId.trim().length > 0
  );
}

// ---------------------------------------------------------------------------
// POST /api/scans  — ingest a scan event from the receiver
// ---------------------------------------------------------------------------

export async function POST(request: NextRequest) {
  if (!isAuthorized(request)) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Invalid JSON" }, { status: 400 });
  }

  if (!isValidScan(body)) {
    return Response.json(
      { error: "Missing or invalid required fields: value, timestamp, deviceId" },
      { status: 422 }
    );
  }

  const db = await getDb();
  const result = await db.collection("scans").insertOne({
    value: body.value.trim(),
    timestamp: new Date(body.timestamp),
    deviceId: body.deviceId.trim(),
    format: typeof body.format === "string" ? body.format : "ASCII",
    metadata: body.metadata ?? {},
    receivedAt: new Date(),
  });

  return Response.json({ id: result.insertedId }, { status: 201 });
}

// ---------------------------------------------------------------------------
// GET /api/scans  — query scan history
// Supports: ?deviceId=&limit=&skip=&from=&to=
// ---------------------------------------------------------------------------

export async function GET(request: NextRequest) {
  if (!isAuthorized(request)) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  const sp = request.nextUrl.searchParams;
  const deviceId = sp.get("deviceId");
  const limit = Math.min(Math.max(parseInt(sp.get("limit") ?? "100"), 1), 1000);
  const skip = Math.max(parseInt(sp.get("skip") ?? "0"), 0);
  const from = sp.get("from");
  const to = sp.get("to");

  const filter: Record<string, unknown> = {};
  if (deviceId) filter.deviceId = deviceId;
  if (from || to) {
    const range: Record<string, Date> = {};
    if (from && !isNaN(Date.parse(from))) range.$gte = new Date(from);
    if (to && !isNaN(Date.parse(to))) range.$lte = new Date(to);
    filter.timestamp = range;
  }

  const db = await getDb();
  const [scans, total] = await Promise.all([
    db
      .collection("scans")
      .find(filter)
      .sort({ timestamp: -1 })
      .skip(skip)
      .limit(limit)
      .toArray(),
    db.collection("scans").countDocuments(filter),
  ]);

  return Response.json({ scans, total, limit, skip });
}
