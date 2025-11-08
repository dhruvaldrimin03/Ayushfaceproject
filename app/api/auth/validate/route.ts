import { NextResponse } from "next/server"
import { getDb } from "@/lib/mongo"

export async function POST(req: Request) {
  const { name, code } = await req.json().catch(() => ({}))
  if (!name || !code) {
    return NextResponse.json({ error: "name and code are required" }, { status: 400 })
  }
  const db = await getDb()
  const emp = await db
    .collection("employees")
    .findOne<{ _id: any; name: string; code: string; allowedBreakSeconds: number; baseWage?: number }>({ code })
  if (!emp) {
    return NextResponse.json({ error: "invalid code" }, { status: 404 })
  }
  return NextResponse.json({
    ok: true,
    employee: {
      id: String(emp._id),
      name: emp.name,
      code: emp.code,
      allowedBreakSeconds: emp.allowedBreakSeconds ?? 0,
      baseWage: emp.baseWage ?? 120,
    },
  })
}