import { randomUUID } from "crypto"

export type Employee = {
  id: string
  name: string
  code: string // special unique code used by the employee to sign in
  allowedBreakSeconds: number // daily allowed break time in seconds
  baseWage: number // base wage in ₹ per hour
}

export type DailyTotals = {
  date: string // YYYY-MM-DD
  userCode: string
  userName: string
  presentSeconds: number
  awaySeconds: number
  breakSeconds: number
}

type SessionState = {
  userCode: string
  userName: string
  date: string
  isOnBreak: boolean
  breakStartedAt?: number
  breakAccumulatedSeconds: number
}

function todayKey(d = new Date()) {
  return d.toISOString().slice(0, 10)
}

class MemoryDB {
  employees: Employee[] = []
  // key: `${userCode}:${YYYY-MM-DD}`
  sessions = new Map<string, SessionState>()
  // key: `${userCode}:${YYYY-MM-DD}`
  totals = new Map<string, DailyTotals>()

  findEmployeeByCode(code: string) {
    return this.employees.find((e) => e.code === code)
  }
  upsertEmployee(input: Partial<Employee> & { name: string; code: string }) {
    const existing = this.findEmployeeByCode(input.code)
    if (existing) {
      existing.name = input.name
      if (typeof input.allowedBreakSeconds === "number") {
        existing.allowedBreakSeconds = input.allowedBreakSeconds
      }
      if (typeof input.baseWage === "number") {
        existing.baseWage = input.baseWage
      }
      return existing
    }
    const emp: Employee = {
      id: randomUUID(),
      name: input.name,
      code: input.code,
      allowedBreakSeconds: input.allowedBreakSeconds ?? 30 * 60,
      baseWage: input.baseWage ?? 120,
    }
    this.employees.push(emp)
    return emp
  }
  updateEmployee(id: string, patch: Partial<Omit<Employee, "id">>) {
    const idx = this.employees.findIndex((e) => e.id === id)
    if (idx === -1) return null
    this.employees[idx] = { ...this.employees[idx], ...patch }
    return this.employees[idx]
  }
  deleteEmployee(id: string) {
    const before = this.employees.length
    this.employees = this.employees.filter((e) => e.id !== id)
    return this.employees.length < before
  }

  getSession(userCode: string, userName: string, date = todayKey()) {
    const key = `${userCode}:${date}`
    let s = this.sessions.get(key)
    if (!s) {
      s = {
        userCode,
        userName,
        date,
        isOnBreak: false,
        breakAccumulatedSeconds: 0,
      }
      this.sessions.set(key, s)
    }
    return s
  }

  // Presence logs should continue to be sent by the existing face tracker.
  // This call merges client presence totals with our server-side break totals.
  mergePresence(userCode: string, userName: string, date: string, presentDelta: number, awayDelta: number) {
    const tKey = `${userCode}:${date}`
    const prev = this.totals.get(tKey) ?? {
      date,
      userCode,
      userName,
      presentSeconds: 0,
      awaySeconds: 0,
      breakSeconds: 0,
    }
    const next = {
      ...prev,
      presentSeconds: Math.max(0, prev.presentSeconds + (presentDelta || 0)),
      awaySeconds: Math.max(0, prev.awaySeconds + (awayDelta || 0)),
    }
    this.totals.set(tKey, next)
    return next
  }

  startBreak(userCode: string, userName: string, now = Date.now()) {
    const date = todayKey()
    const s = this.getSession(userCode, userName, date)
    if (!s.isOnBreak) {
      s.isOnBreak = true
      s.breakStartedAt = now
    }
    return s
  }
  endBreak(userCode: string, userName: string, now = Date.now()) {
    const date = todayKey()
    const s = this.getSession(userCode, userName, date)
    if (s.isOnBreak && s.breakStartedAt) {
      const delta = Math.max(0, Math.floor((now - s.breakStartedAt) / 1000))
      s.breakAccumulatedSeconds += delta
    }
    s.isOnBreak = false
    s.breakStartedAt = undefined

    const tKey = `${userCode}:${date}`
    const totals = this.totals.get(tKey) ?? {
      date,
      userCode,
      userName,
      presentSeconds: 0,
      awaySeconds: 0,
      breakSeconds: 0,
    }
    totals.breakSeconds = s.breakAccumulatedSeconds
    this.totals.set(tKey, totals)
    return { session: s, totals }
  }

  getTotalsForDate(userCode: string, userName: string, date = todayKey()) {
    // ensure any in-progress break is counted up-to-now for reporting view
    const sKey = `${userCode}:${date}`
    const s = this.sessions.get(sKey)
    if (s?.isOnBreak && s.breakStartedAt) {
      const now = Date.now()
      const delta = Math.max(0, Math.floor((now - s.breakStartedAt) / 1000))
      const tempBreak = s.breakAccumulatedSeconds + delta
      const base = this.totals.get(sKey) ?? {
        date,
        userCode,
        userName,
        presentSeconds: 0,
        awaySeconds: 0,
        breakSeconds: 0,
      }
      return { ...base, breakSeconds: tempBreak }
    }
    const base = this.totals.get(sKey) ?? {
      date,
      userCode,
      userName,
      presentSeconds: 0,
      awaySeconds: 0,
      breakSeconds: 0,
    }
    return base
  }
}

export const db = new MemoryDB()

// Seed example employees (optional)
if (db.employees.length === 0) {
  db.upsertEmployee({ name: "Alice", code: "ALC-001", allowedBreakSeconds: 30 * 60, baseWage: 150 })
  db.upsertEmployee({ name: "Bob", code: "BOB-002", allowedBreakSeconds: 45 * 60, baseWage: 200 })
}