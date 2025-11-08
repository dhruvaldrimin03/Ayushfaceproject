import { NextResponse } from "next/server"
import { getDb } from "@/lib/mongo"
import { ObjectId } from "mongodb"

function idFilter(idOrCode: string) {
  try {
    return { _id: new ObjectId(idOrCode) }
  } catch {
    return { code: idOrCode }
  }
}

export async function PUT(req: Request, { params }: { params: { id: string } }) {
  const body = await req.json().catch(() => ({}))
  const { name, code, allowedBreakMinutes, baseWage } = body || {}
  const db = await getDb()
  const filter = idFilter(params.id)

  const patch: any = {}
  if (name) patch.name = name
  if (code) {
    const conflict = await db.collection("employees").findOne({ code })
    if (conflict && String(conflict._id) !== params.id && conflict.code !== params.id) {
      return NextResponse.json({ error: "code must be unique" }, { status: 400 })
    }
    patch.code = code
  }
  if (allowedBreakMinutes != null) {
    patch.allowedBreakSeconds = Math.max(0, Number(allowedBreakMinutes) * 60)
  }
  if (baseWage != null) {
    patch.baseWage = Number(baseWage) || 120
  }

  const res = await db.collection("employees").findOneAndUpdate(filter, { $set: patch }, { returnDocument: "after" })
  if (!res || !res.value) return NextResponse.json({ error: "not found" }, { status: 404 })
  const v = res.value as any
  return NextResponse.json({
    employee: { 
      id: String(v._id), 
      name: v.name, 
      code: v.code, 
      allowedBreakSeconds: v.allowedBreakSeconds ?? 0,
      baseWage: v.baseWage ?? 120
    },
  })
}

export async function DELETE(_req: Request, { params }: { params: { id: string } }) {
  const db = await getDb()
  const res = await db.collection("employees").deleteOne(idFilter(params.id))
  if (!res.deletedCount) return NextResponse.json({ error: "not found" }, { status: 404 })
  return NextResponse.json({ ok: true })
}