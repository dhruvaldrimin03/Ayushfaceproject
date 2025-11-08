import { NextResponse } from "next/server"
import { getDb } from "@/lib/mongo"

// POST /api/log/break
// Body: { userId, breakSeconds, timestamp, day, final? }
export async function POST(req: Request) {
  try {
    const body = await req.json()
    const { userId, breakSeconds, timestamp, day, final, userName } = body || {}
    if (!userId || typeof breakSeconds !== "number" || !timestamp || !day) {
      return NextResponse.json({ error: "Invalid payload" }, { status: 400 })
    }

    const db = await getDb()
    
    // Update break seconds in the totals collection
    await db.collection("totals").updateOne(
      { userId, day },
      {
        $set: { 
          breakSeconds: breakSeconds,
          userName: userName || null
        },
      },
      { upsert: true },
    )
    
    return NextResponse.json({ ok: true, persisted: "mongo" })
  } catch {
    return NextResponse.json({ error: "Bad Request" }, { status: 400 })
  }
}