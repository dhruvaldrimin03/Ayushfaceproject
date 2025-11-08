import { NextResponse } from "next/server"
import { getDb } from "@/lib/mongo"

export async function GET() {
  const db = await getDb()
  const docs = await db
    .collection("employees")
    .find({})
    .project<{ _id: any; name: string; code: string; allowedBreakSeconds: number; baseWage?: number }>({})
    .toArray()

  const employees = docs.map((d) => ({
    id: String(d._id),
    name: d.name,
    code: d.code,
    allowedBreakSeconds: d.allowedBreakSeconds ?? 0,
    baseWage: d.baseWage ?? 120,
  }))
  return NextResponse.json({ employees })
}

export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}))
  const { name, code, allowedBreakMinutes, baseWage } = body || {}
  if (!name || !code) {
    return NextResponse.json({ error: "name and code are required" }, { status: 400 })
  }
  const db = await getDb()
  const exists = await db.collection("employees").findOne({ code })
  if (exists) {
    return NextResponse.json({ error: "code must be unique" }, { status: 400 })
  }
  const allowedBreakSeconds = Math.max(0, Number(allowedBreakMinutes ?? 30) * 60)
  const wage = Number(baseWage) || 120
  const { insertedId } = await db.collection("employees").insertOne({ name, code, allowedBreakSeconds, baseWage: wage })
  return NextResponse.json({ employee: { id: String(insertedId), name, code, allowedBreakSeconds, baseWage: wage } }, { status: 201 })
}