// Simple in-memory store for session logs.
// NOTE: This resets on serverless cold starts; suitable for demo purposes. Swap with a real DB for production.

// Types
export type SessionLog = {
  userId: string
  presentSeconds: number
  absentSeconds: number
  timestamp: number
  day: string
  final?: boolean
}

const logs: SessionLog[] = []

export function addLog(entry: SessionLog) {
  logs.push(entry)
}

export function allLogs() {
  return logs
}

export function aggregateUser(day: string | null, userId: string, ratePerHour = 120) {
  const filtered = logs.filter((l) => l.userId === userId && (day ? l.day === day : true))
  const totalPresentSeconds = filtered.reduce((acc, l) => acc + (l.presentSeconds || 0), 0)
  const totalAbsentSeconds = filtered.reduce((acc, l) => acc + (l.absentSeconds || 0), 0)
  const hoursWorked = totalPresentSeconds / 3600
  const wage = Math.round(hoursWorked * ratePerHour * 100) / 100
  return { userId, totalPresentSeconds, totalAbsentSeconds, hoursWorked, wage }
}

export function aggregateAll(day: string | null, ratePerHour = 120) {
  const byUser = new Map<string, { present: number; absent: number }>()
  for (const l of logs) {
    if (day && l.day !== day) continue
    const prev = byUser.get(l.userId) || { present: 0, absent: 0 }
    prev.present += l.presentSeconds || 0
    prev.absent += l.absentSeconds || 0
    byUser.set(l.userId, prev)
  }
  const users = Array.from(byUser.entries()).map(([userId, v]) => {
    const hoursWorked = v.present / 3600
    const wage = Math.round(hoursWorked * ratePerHour * 100) / 100
    return {
      userId,
      totalPresentSeconds: v.present,
      totalAbsentSeconds: v.absent,
      hoursWorked,
      wage,
    }
  })
  return users
}
