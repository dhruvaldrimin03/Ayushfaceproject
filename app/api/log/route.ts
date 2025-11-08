import { NextResponse } from "next/server"
import { getDb } from "@/lib/mongo"

// POST /api/log
// Body: { userId, presentSeconds, absentSeconds, timestamp, day, final? }
export async function POST(req: Request) {
  try {
    const body = await req.json()
    const { userId, presentSeconds, absentSeconds, timestamp, day, final, userName } = body || {}
    if (!userId || typeof presentSeconds !== "number" || typeof absentSeconds !== "number" || !timestamp || !day) {
      return NextResponse.json({ error: "Invalid payload" }, { status: 400 })
    }

    const db = await getDb()
    // Raw session snapshots go to "developer" per your collection preference
    await db.collection("developer").insertOne({
      userId,
      userName: userName || null,
      presentSeconds,
      awaySeconds: absentSeconds,
      timestamp,
      day,
      final: !!final,
      kind: "session-log",
    })
    // Upsert daily totals
    await db.collection("totals").updateOne(
      { userId, day },
      {
        $inc: { presentSeconds, awaySeconds: absentSeconds },
        $setOnInsert: { breakSeconds: 0, userName: userName || null },
        $set: { userName: userName || null },
      },
      { upsert: true },
    )
    return NextResponse.json({ ok: true, persisted: "mongo" })
  } catch {
    return NextResponse.json({ error: "Bad Request" }, { status: 400 })
  }
}
