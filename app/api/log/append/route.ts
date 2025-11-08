// Note: we aren't replacing your existing /api/log if you already use it.
// This endpoint only takes deltas to avoid double counting.
import { NextResponse } from "next/server"
import { db } from "@/lib/store"

export async function POST(req: Request) {
  const { code, name, presentDelta, awayDelta } = await req.json().catch(() => ({}))
  if (!code || !name) return NextResponse.json({ error: "code and name required" }, { status: 400 })
  const emp = db.findEmployeeByCode(code)
  if (!emp) return NextResponse.json({ error: "invalid code" }, { status: 404 })
  const date = new Date().toISOString().slice(0, 10)
  const totals = db.mergePresence(code, name, date, Number(presentDelta || 0), Number(awayDelta || 0))
  const allowed = emp.allowedBreakSeconds
  const paidSeconds = Math.max(
    0,
    totals.presentSeconds + Math.min(totals.breakSeconds, allowed) - Math.max(0, totals.breakSeconds - allowed),
  )
  return NextResponse.json({
    ok: true,
    totals: { ...totals, allowedBreakSeconds: allowed, paidSeconds },
  })
}
