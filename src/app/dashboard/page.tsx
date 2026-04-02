import { getDb } from "@/lib/mongodb";
import type { WithId, Document } from "mongodb";

export const dynamic = "force-dynamic";

interface ScanDoc extends WithId<Document> {
  value: string;
  timestamp: Date;
  deviceId: string;
  format: string;
  metadata: Record<string, unknown>;
}

async function getStats() {
  const db = await getDb();
  const collection = db.collection<ScanDoc>("scans");

  const sinceHour = new Date(Date.now() - 3_600_000);
  const sinceDay = new Date(Date.now() - 86_400_000);

  const [total, lastHour, lastDay, recentScans, deviceCounts] =
    await Promise.all([
      collection.countDocuments(),
      collection.countDocuments({ timestamp: { $gte: sinceHour } }),
      collection.countDocuments({ timestamp: { $gte: sinceDay } }),
      collection
        .find()
        .sort({ timestamp: -1 })
        .limit(20)
        .toArray(),
      collection
        .aggregate([
          { $group: { _id: "$deviceId", count: { $sum: 1 } } },
          { $sort: { count: -1 } },
        ])
        .toArray(),
    ]);

  return { total, lastHour, lastDay, recentScans, deviceCounts };
}

function fmt(date: Date | string): string {
  return new Date(date).toLocaleString("en-US", {
    month: "short",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

export default async function DashboardPage() {
  const { total, lastHour, lastDay, recentScans, deviceCounts } =
    await getStats();

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100 font-mono">
      <header className="border-b border-zinc-800 px-6 py-4">
        <h1 className="text-lg font-semibold tracking-tight">
          Barcode / Measurement Monitor
        </h1>
        <p className="text-xs text-zinc-400 mt-0.5">
          TCP/IP
        </p>
      </header>

      <main className="px-6 py-8 space-y-8 max-w-5xl mx-auto">
        {/* Stats row */}
        <div className="grid grid-cols-3 gap-4">
          <StatCard label="Total events" value={total.toLocaleString()} />
          <StatCard label="Last 24 h" value={lastDay.toLocaleString()} />
          <StatCard label="Last hour" value={lastHour.toLocaleString()} />
        </div>

        {/* Device breakdown */}
        {deviceCounts.length > 0 && (
          <section>
            <h2 className="text-xs font-semibold uppercase tracking-widest text-zinc-400 mb-3">
              Events by device
            </h2>
            <div className="grid gap-2">
              {deviceCounts.map((d) => (
                <div
                  key={String(d._id)}
                  className="flex items-center justify-between rounded bg-zinc-900 px-4 py-2"
                >
                  <span className="text-sm">{String(d._id)}</span>
                  <span className="text-sm text-zinc-300">
                    {(d.count as number).toLocaleString()}
                  </span>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Recent scans table */}
        <section>
          <h2 className="text-xs font-semibold uppercase tracking-widest text-zinc-400 mb-3">
            Recent events
          </h2>
          {recentScans.length === 0 ? (
            <p className="text-zinc-500 text-sm">No events yet.</p>
          ) : (
            <div className="overflow-x-auto rounded border border-zinc-800">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-zinc-800 text-zinc-400 text-left text-xs uppercase">
                    <th className="px-4 py-2">Timestamp</th>
                    <th className="px-4 py-2">Device</th>
                    <th className="px-4 py-2">Value</th>
                    <th className="px-4 py-2">Format</th>
                    <th className="px-4 py-2">Location</th>
                  </tr>
                </thead>
                <tbody>
                  {recentScans.map((scan) => (
                    <tr
                      key={String(scan._id)}
                      className="border-b border-zinc-800/50 hover:bg-zinc-900 transition-colors"
                    >
                      <td className="px-4 py-2 text-zinc-300 whitespace-nowrap">
                        {fmt(scan.timestamp)}
                      </td>
                      <td className="px-4 py-2">{scan.deviceId}</td>
                      <td className="px-4 py-2 font-semibold text-green-400">
                        {scan.value}
                      </td>
                      <td className="px-4 py-2 text-zinc-400">{scan.format}</td>
                      <td className="px-4 py-2 text-zinc-400">
                        {(scan.metadata?.location as string) ?? "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </main>
    </div>
  );
}

function StatCard({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded border border-zinc-800 bg-zinc-900 px-5 py-4">
      <p className="text-xs text-zinc-400 uppercase tracking-wider">{label}</p>
      <p className="text-3xl font-semibold mt-1">{value}</p>
    </div>
  );
}
