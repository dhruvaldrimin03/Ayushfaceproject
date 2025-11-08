import { NextResponse } from "next/server"
import { getDb } from "@/lib/mongo"

// GET /api/report?aggregate=1&day=YYYY-MM-DD&rate=120
// or /api/report?userId=<code>&day=...&rate=...
export async function GET(req: Request) {
  const { searchParams } = new URL(req.url)
  const aggregate = searchParams.get("aggregate")
  const userId = searchParams.get("userId")
  const dayParam = searchParams.get("day")
  const rateParam = searchParams.get("rate")
  const rate = Number.isFinite(Number(rateParam)) ? Number(rateParam) : 120
  const day = dayParam && /^\d{4}-\d{2}-\d{2}$/.test(dayParam) ? dayParam : new Date().toISOString().slice(0, 10)

  const db = await getDb()

  async function computeForCode(code: string) {
    const totals = (await db
      .collection("totals")
      .findOne<{ presentSeconds: number; awaySeconds: number; breakSeconds?: number; userName?: string }>({
        userId: code,
        day,
      })) || { presentSeconds: 0, awaySeconds: 0, breakSeconds: 0, userName: "" }

    const emp =
      (await db.collection("employees").findOne<{ name: string; code: string; allowedBreakSeconds?: number }>({
        code,
      })) || null
    const allowed = emp?.allowedBreakSeconds ?? 0

    const breakSeconds = totals.breakSeconds ?? 0
    const paidSeconds = Math.max(
      0,
      totals.presentSeconds + Math.min(breakSeconds, allowed) - Math.max(0, breakSeconds - allowed),
    )
    const hoursWorked = paidSeconds / 3600
    const wage = Math.round(hoursWorked * rate * 100) / 100

    return {
      userId: code,
      userName: totals.userName || emp?.name || "",
      totalPresentSeconds: totals.presentSeconds,
      totalAbsentSeconds: totals.awaySeconds,
      breakSeconds,
      allowedBreakSeconds: allowed,
      paidSeconds,
      hoursWorked,
      wage,
      date: day,
    }
  }

  async function getAllCodesForDay(): Promise<string[]> {
    const codes = await db.collection("totals").distinct<string>("userId", { day })
    return codes || []
  }

  if (aggregate === "1") {
    const codes = await getAllCodesForDay()
    const users = await Promise.all(codes.map(computeForCode))
    return NextResponse.json({ day, ratePerHour: rate, users })
  }

  if (!userId) {
    return NextResponse.json({ error: "Provide ?userId or use ?aggregate=1" }, { status: 400 })
  }
  const result = await computeForCode(userId)
  return NextResponse.json({ day, ratePerHour: rate, ...result })
}
