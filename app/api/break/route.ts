import { NextResponse } from "next/server"
import { getDb } from "@/lib/mongo"

export async function POST(req: Request) {
  const { action, code, name } = await req.json().catch(() => ({}))
  if (!code || !name) return NextResponse.json({ error: "code and name required" }, { status: 400 })
  if (action !== "start" && action !== "end") return NextResponse.json({ error: "invalid action" }, { status: 400 })

  const db = await getDb()
  const emp = await db.collection("employees").findOne<{ allowedBreakSeconds: number }>({ code })
  if (!emp) return NextResponse.json({ error: "invalid code" }, { status: 404 })

  const now = Date.now()
  const day = new Date(now).toISOString().slice(0, 10)

  if (action === "start") {
    await db.collection("breaks").insertOne({ userId: code, userName: name, day, start: now, end: null })
  } else {
    // find the last open break and close it
    const open = await db.collection("breaks").findOne({ userId: code, day, end: null })
    if (!open) {
      return NextResponse.json({ error: "no active break" }, { status: 400 })
    }
    const durationSec = Math.max(0, Math.floor((now - (open.start as number)) / 1000))
    await db.collection("breaks").updateOne({ _id: open._id }, { $set: { end: now, durationSec } })
    // increment totals.breakSeconds
    await db
      .collection("totals")
      .updateOne(
        { userId: code, day },
        { $inc: { breakSeconds: durationSec }, $setOnInsert: { presentSeconds: 0, awaySeconds: 0, userName: name } },
        { upsert: true },
      )
  }

  const totals = (await db
    .collection("totals")
    .findOne<{ presentSeconds: number; awaySeconds: number; breakSeconds?: number }>({
      userId: code,
      day,
    })) || { presentSeconds: 0, awaySeconds: 0, breakSeconds: 0 }
  const allowed = emp.allowedBreakSeconds ?? 0

  const paidSeconds = Math.max(
    0,
    totals.presentSeconds +
      Math.min(totals.breakSeconds ?? 0, allowed) -
      Math.max(0, (totals.breakSeconds ?? 0) - allowed),
  )
  return NextResponse.json({
    ok: true,
    session: { isOnBreak: action === "start" ? true : false },
    totals: {
      presentSeconds: totals.presentSeconds,
      awaySeconds: totals.awaySeconds,
      breakSeconds: totals.breakSeconds ?? 0,
      allowedBreakSeconds: allowed,
      paidSeconds,
    },
  })
}
