"use client"

import useSWR from "swr"
import { useEffect, useMemo, useState } from "react"
import { Button } from "@/components/ui/button"
import { Modal } from "@/components/ui/modal"
import { EmployeeForm } from "@/components/admin/employee-form"
import {
  Card,
  CardHeader,
  CardContent,
  CardTitle,
  CardDescription,
} from "@/components/ui/card"
import { ChartContainer, ChartTooltip, ChartLegend } from "@/components/ui/chart"
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip as RechartTooltip,
  ResponsiveContainer,
} from "recharts"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { Users, Clock, Wallet, RefreshCw, Calendar, Plus, Save, Trash2, BarChart3, FileText, Menu, X } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Separator } from "@/components/ui/separator"

type Employee = {
  id: string
  name: string
  code: string
  allowedBreakSeconds: number
  baseWage?: number
}

type ReportUser = {
  userId: string
  userName?: string
  code?: string
  totalPresentSeconds: number
  totalAbsentSeconds: number
  breakSeconds?: number
  allowedBreakSeconds?: number
  paidSeconds?: number
  hoursWorked: number
  wage: number
  date?: string
}

type ReportResponse = {
  day: string | null
  ratePerHour: number
  users: ReportUser[]
}

const fetcher = (url: string) => fetch(url).then((r) => r.json())
const fmt = (s: number) => {
  const h = Math.floor(s / 3600)
    .toString()
    .padStart(2, "0")
  const m = Math.floor((s % 3600) / 60)
    .toString()
    .padStart(2, "0")
  const ss = Math.floor(s % 60)
    .toString()
    .padStart(2, "0")
  return `${h}:${m}:${ss}`
}
const today = () => new Date().toISOString().slice(0, 10)

export default function AdminPage() {
  const [isModalOpen, setIsModalOpen] = useState(false)
  const [day, setDay] = useState<string>(today())
  const [activeSection, setActiveSection] = useState("summary")
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const [employeeStates, setEmployeeStates] = useState<{
    [key: string]: { name: string; code: string; break: number; baseWage?: number }
  }>({})

  const { data: empData, mutate } = useSWR<{ employees: Employee[] }>("/api/employees", fetcher)
  const { data: report, mutate: mutateReport } = useSWR<ReportResponse>(
    `/api/report?aggregate=1&day=${encodeURIComponent(day)}`,
    fetcher,
    { refreshInterval: 10000 },
  )

  // Add useEffect to listen for report finalization events
  useEffect(() => {
    const handleReportFinalized = () => {
      // Refresh the report data
      mutateReport()
    }

    // Add event listener
    window.addEventListener('reportFinalized', handleReportFinalized)

    // Cleanup
    return () => {
      window.removeEventListener('reportFinalized', handleReportFinalized)
    }
  }, [mutateReport])

  const handleCreateEmployee = async (data: { name: string; code: string; breakMin: number; baseWage?: number }) => {
    const res = await fetch("/api/employees", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ 
        name: data.name.trim(), 
        code: data.code.trim().toUpperCase(), 
        allowedBreakMinutes: data.breakMin,
        baseWage: data.baseWage
      }),
    })
    if (res.ok) {
      setIsModalOpen(false)
      mutate()
    } else {
      const j = await res.json().catch(() => ({}))
      alert(j.error || "Failed to create employee")
    }
  }

  const onUpdate = async (id: string, patch: Partial<Employee>) => {
    const res = await fetch(`/api/employees/${id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: patch.name,
        code: patch.code?.toUpperCase(),
        allowedBreakMinutes: patch.allowedBreakSeconds != null ? Math.round(patch.allowedBreakSeconds / 60) : undefined,
        baseWage: patch.baseWage
      }),
    })
    if (!res.ok) {
      const j = await res.json().catch(() => ({}))
      alert(j.error || "Failed to update employee")
    } else {
      mutate()
    }
  }

  const onDelete = async (id: string) => {
    if (!confirm("Delete employee?")) return
    const res = await fetch(`/api/employees/${id}`, { method: "DELETE" })
    if (!res.ok) {
      const j = await res.json().catch(() => ({}))
      alert(j.error || "Failed to delete employee")
    } else {
      mutate()
    }
  }

  const rate = report?.ratePerHour ?? 120
  const totals = useMemo(() => report?.users ?? [], [report])

  const metrics = useMemo(() => {
    const totalEmployees = empData?.employees?.length ?? 0
    const totalHours = (report?.users ?? []).reduce((acc, u) => acc + (u.hoursWorked || 0), 0)
    const totalWage = (report?.users ?? []).reduce((acc, u) => acc + (u.wage || 0), 0)
    return { totalEmployees, totalHours, totalWage }
  }, [empData, report])

  const chartData = useMemo(() => {
    return (report?.users ?? []).map((u) => ({
      name: u.userId?.slice(-4) || u.userName || "-",
      hours: Number((u.hoursWorked || 0).toFixed(2)),
    }))
  }, [report])

  const handleInputChange = (id: string, field: string, value: string | number) => {
    setEmployeeStates((prevStates) => ({
      ...prevStates,
      [id]: {
        ...prevStates[id],
        [field]: value,
      },
    }))
  }

  const navigationItems = [
    { id: "summary", label: "Today's Summary", icon: BarChart3 },
    { id: "employees", label: "Employee Management", icon: Users },
    { id: "reports", label: "Daily Attendance Report", icon: FileText },
  ]

  return (
    <div className="flex min-h-screen bg-background">
      {/* Sidebar */}
      <aside className={`fixed lg:static inset-y-0 left-0 z-50 w-64 border-r bg-card transform transition-transform duration-200 ease-in-out ${sidebarOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'}`}>
        <div className="flex flex-col h-full">
          <div className="p-6 border-b">
            <div className="flex items-center justify-between">
              <h2 className="text-xl font-bold">Admin Panel</h2>
              <Button
                variant="ghost"
                size="icon"
                className="lg:hidden"
                onClick={() => setSidebarOpen(false)}
              >
                <X className="h-5 w-5" />
              </Button>
            </div>
          </div>
          <nav className="flex-1 p-4 space-y-2">
            {navigationItems.map((item) => {
              const Icon = item.icon
              return (
                <button
                  key={item.id}
                  onClick={() => {
                    setActiveSection(item.id)
                    setSidebarOpen(false)
                  }}
                  className={`w-full flex items-center gap-3 px-4 py-3 rounded-lg text-sm font-medium transition-colors ${
                    activeSection === item.id
                      ? "bg-primary text-primary-foreground"
                      : "hover:bg-muted"
                  }`}
                >
                  <Icon className="h-5 w-5" />
                  {item.label}
                </button>
              )
            })}
          </nav>
        </div>
      </aside>

      {/* Overlay for mobile */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 bg-black/50 z-40 lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Main Content */}
      <main className="flex-1 overflow-auto">
        <div className="container mx-auto p-6 md:p-8 max-w-7xl space-y-8">
          {/* Header */}
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div className="flex items-center gap-4">
              <Button
                variant="outline"
                size="icon"
                className="lg:hidden"
                onClick={() => setSidebarOpen(true)}
              >
                <Menu className="h-5 w-5" />
              </Button>
              <div>
                <h1 className="text-3xl font-bold tracking-tight">Admin Dashboard</h1>
                <p className="text-muted-foreground mt-1">
                  Manage employees and monitor daily performance
                </p>
              </div>
            </div>
            <div className="flex items-center gap-3">
              <div className="relative">
                <Calendar className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground pointer-events-none" />
                <input
                  type="date"
                  value={day}
                  onChange={(e) => setDay(e.target.value)}
                  className="pl-10 pr-4 py-2 rounded-md border border-input bg-background text-sm focus:outline-none focus:ring-2 focus:ring-ring"
                  aria-label="Filter by day"
                />
              </div>
              <Button 
                variant="outline" 
                size="icon"
                onClick={() => mutateReport()}
              >
                <RefreshCw className="h-4 w-4" />
              </Button>
            </div>
          </div>

          {/* Today's Summary Section */}
          {activeSection === "summary" && (
            <div className="space-y-6">
              {/* Metrics Row */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                <Card>
                  <CardContent className="p-6">
                    <div className="flex items-center justify-between">
                      <div className="space-y-1">
                        <p className="text-sm font-medium text-muted-foreground">Total Employees</p>
                        <p className="text-3xl font-bold">{metrics.totalEmployees}</p>
                      </div>
                      <div className="h-12 w-12 rounded-full bg-primary/10 flex items-center justify-center">
                        <Users className="h-6 w-6 text-primary" />
                      </div>
                    </div>
                  </CardContent>
                </Card>

                <Card>
                  <CardContent className="p-6">
                    <div className="flex items-center justify-between">
                      <div className="space-y-1">
                        <p className="text-sm font-medium text-muted-foreground">Hours Today</p>
                        <p className="text-3xl font-bold">{metrics.totalHours.toFixed(1)}</p>
                      </div>
                      <div className="h-12 w-12 rounded-full bg-primary/10 flex items-center justify-center">
                        <Clock className="h-6 w-6 text-primary" />
                      </div>
                    </div>
                  </CardContent>
                </Card>

                <Card>
                  <CardContent className="p-6">
                    <div className="flex items-center justify-between">
                      <div className="space-y-1">
                        <p className="text-sm font-medium text-muted-foreground">Total Payout</p>
                        <p className="text-3xl font-bold">₹{metrics.totalWage.toFixed(0)}</p>
                      </div>
                      <div className="h-12 w-12 rounded-full bg-primary/10 flex items-center justify-center">
                        <Wallet className="h-6 w-6 text-primary" />
                      </div>
                    </div>
                  </CardContent>
                </Card>
              </div>

              {/* Chart and Quick Stats */}
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                <div className="lg:col-span-2">
                  <Card>
                    <CardHeader>
                      <div className="flex items-center gap-2">
                        <BarChart3 className="h-5 w-5 text-muted-foreground" />
                        <div>
                          <CardTitle>Hours Distribution</CardTitle>
                          <CardDescription>Working hours by employee</CardDescription>
                        </div>
                      </div>
                    </CardHeader>
                    <CardContent>
                      <div className="h-80">
                        <ChartContainer id="hours-by-user" config={{ hours: { color: 'hsl(var(--primary))' } }}>
                          <ResponsiveContainer>
                            <LineChart data={chartData} margin={{ top: 10, right: 20, left: 0, bottom: 0 }}>
                              <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                              <XAxis 
                                dataKey="name" 
                                stroke="hsl(var(--muted-foreground))"
                                fontSize={12}
                              />
                              <YAxis 
                                stroke="hsl(var(--muted-foreground))"
                                fontSize={12}
                              />
                              <RechartTooltip 
                                contentStyle={{ 
                                  backgroundColor: 'hsl(var(--background))',
                                  border: '1px solid hsl(var(--border))',
                                  borderRadius: '6px'
                                }}
                              />
                              <Line 
                                type="monotone" 
                                dataKey="hours" 
                                stroke="hsl(var(--primary))" 
                                strokeWidth={2} 
                                dot={{ r: 4 }}
                              />
                            </LineChart>
                          </ResponsiveContainer>
                        </ChartContainer>
                      </div>
                    </CardContent>
                  </Card>
                </div>

                <Card>
                  <CardHeader>
                    <CardTitle className="text-lg">Quick Stats</CardTitle>
                    <CardDescription>
                      {new Date(day).toLocaleDateString('en-IN', { 
                        month: 'short', 
                        day: 'numeric',
                        year: 'numeric' 
                      })}
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <div className="space-y-3">
                      <div className="flex justify-between items-center">
                        <span className="text-sm text-muted-foreground">Active Employees</span>
                        <span className="font-semibold">{totals.length}</span>
                      </div>
                      <Separator />
                      <div className="flex justify-between items-center">
                        <span className="text-sm text-muted-foreground">Avg Hours/Employee</span>
                        <span className="font-semibold">
                          {totals.length > 0 ? (metrics.totalHours / totals.length).toFixed(1) : '0'}
                        </span>
                      </div>
                      <Separator />
                      <div className="flex justify-between items-center">
                        <span className="text-sm text-muted-foreground">Hourly Rate</span>
                        <span className="font-semibold">₹{rate}</span>
                      </div>
                      <Separator />
                      <div className="flex justify-between items-center">
                        <span className="text-sm text-muted-foreground">Auto-refresh</span>
                        <Badge variant="secondary" className="text-xs">Every 10s</Badge>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              </div>
            </div>
          )}

          {/* Employee Management Section */}
          {activeSection === "employees" && (
            <Card>
              <CardHeader>
                <div className="flex items-center justify-between">
                  <div>
                    <CardTitle>Employee Management</CardTitle>
                    <CardDescription>Manage employee details and settings</CardDescription>
                  </div>
                  <Button onClick={() => setIsModalOpen(true)}>
                    <Plus className="h-4 w-4 mr-2" />
                    Add Employee
                  </Button>
                </div>
              </CardHeader>
              <CardContent>
                <div className="border rounded-lg overflow-hidden">
                  <div className="overflow-x-auto">
                    <table className="w-full">
                      <thead>
                        <tr className="border-b bg-muted/50">
                          <th className="text-left p-4 font-medium text-sm">Name</th>
                          <th className="text-left p-4 font-medium text-sm">Code</th>
                          <th className="text-right p-4 font-medium text-sm">Break Time</th>
                          <th className="text-right p-4 font-medium text-sm">Base Wage</th>
                          <th className="text-right p-4 font-medium text-sm">Actions</th>
                        </tr>
                      </thead>
                      <tbody>
                        {empData?.employees?.map((e) => {
                          const {
                            name: n,
                            code: c,
                            break: b,
                            baseWage: w,
                          } = employeeStates[e.id] || {
                            name: e.name,
                            code: e.code,
                            break: Math.round(e.allowedBreakSeconds / 60),
                            baseWage: e.baseWage || 0,
                          }
                          return (
                            <tr key={e.id} className="border-b last:border-0">
                              <td className="p-4">
                                <input
                                  className="w-full px-3 py-2 rounded-md border bg-background text-sm focus:outline-none focus:ring-2 focus:ring-ring"
                                  value={n}
                                  onChange={(ev) => handleInputChange(e.id, "name", ev.target.value)}
                                />
                              </td>
                              <td className="p-4">
                                <input
                                  className="w-full px-3 py-2 rounded-md border bg-background text-sm font-mono focus:outline-none focus:ring-2 focus:ring-ring"
                                  value={c}
                                  onChange={(ev) => handleInputChange(e.id, "code", ev.target.value.toUpperCase())}
                                />
                              </td>
                              <td className="p-4">
                                <div className="flex items-center justify-end gap-2">
                                  <input
                                    type="number"
                                    className="w-20 px-3 py-2 rounded-md border bg-background text-sm text-right focus:outline-none focus:ring-2 focus:ring-ring"
                                    value={b}
                                    min={0}
                                    onChange={(ev) => handleInputChange(e.id, "break", Number(ev.target.value))}
                                  />
                                  <span className="text-sm text-muted-foreground">min</span>
                                </div>
                              </td>
                              <td className="p-4">
                                <div className="flex items-center justify-end gap-2">
                                  <span className="text-sm text-muted-foreground">₹</span>
                                  <input
                                    type="number"
                                    className="w-24 px-3 py-2 rounded-md border bg-background text-sm text-right focus:outline-none focus:ring-2 focus:ring-ring"
                                    value={w || 0}
                                    min={0}
                                    onChange={(ev) => handleInputChange(e.id, "baseWage", Number(ev.target.value))}
                                  />
                                </div>
                              </td>
                              <td className="p-4">
                                <div className="flex justify-end gap-2">
                                  <Button
                                    size="sm"
                                    variant="outline"
                                    onClick={() =>
                                      onUpdate(e.id, {
                                        name: n,
                                        code: c,
                                        allowedBreakSeconds: Math.max(0, b) * 60,
                                        baseWage: w || 0,
                                      })
                                    }
                                  >
                                    <Save className="h-4 w-4" />
                                  </Button>
                                  <Button 
                                    size="sm"
                                    variant="outline" 
                                    onClick={() => onDelete(e.id)}
                                  >
                                    <Trash2 className="h-4 w-4" />
                                  </Button>
                                </div>
                              </td>
                            </tr>
                          )
                        })}
                        {(!empData?.employees || empData.employees.length === 0) && (
                          <tr>
                            <td className="p-12 text-center text-muted-foreground" colSpan={5}>
                              <Users className="h-12 w-12 mx-auto mb-3 opacity-20" />
                              <p>No employees yet. Add one to get started.</p>
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              </CardContent>
            </Card>
          )}

          {/* Daily Report Section */}
          {activeSection === "reports" && (
            <Card>
              <CardHeader>
                <CardTitle>Daily Attendance Report</CardTitle>
                <CardDescription>
                  Detailed breakdown for {new Date(day).toLocaleDateString('en-IN', { 
                    weekday: 'long', 
                    year: 'numeric', 
                    month: 'long', 
                    day: 'numeric' 
                  })}
                </CardDescription>
              </CardHeader>
              <CardContent>
                <div className="border rounded-lg overflow-hidden">
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="border-b bg-muted/50">
                          <th className="text-left p-4 font-medium">Date</th>
                          <th className="text-left p-4 font-medium">User ID</th>
                          <th className="text-right p-4 font-medium">Present</th>
                          <th className="text-right p-4 font-medium">Away</th>
                          <th className="text-right p-4 font-medium">Break</th>
                          <th className="text-right p-4 font-medium">Paid Time</th>
                          <th className="text-right p-4 font-medium">Hours</th>
                          <th className="text-right p-4 font-medium">Wage</th>
                        </tr>
                      </thead>
                      <tbody>
                        {totals.map((u) => (
                          <tr key={u.userId} className="border-b last:border-0">
                            <td className="p-4 text-left font-mono text-xs">
                              {u.date || day}
                            </td>
                            <td className="p-4">
                              <Badge variant="outline" className="font-mono text-xs">
                                {u.userId}
                              </Badge>
                            </td>
                            <td className="p-4 text-right font-mono text-xs">{fmt(u.totalPresentSeconds)}</td>
                            <td className="p-4 text-right font-mono text-xs text-muted-foreground">{fmt(u.totalAbsentSeconds)}</td>
                            <td className="p-4 text-right font-mono text-xs">{fmt(u.breakSeconds || 0)}</td>
                            <td className="p-4 text-right font-mono text-xs">{fmt(u.paidSeconds || Math.round(u.hoursWorked * 3600))}</td>
                            <td className="p-4 text-right font-semibold">{u.hoursWorked.toFixed(2)}</td>
                            <td className="p-4 text-right font-semibold">₹{u.wage.toFixed(2)}</td>
                          </tr>
                        ))}
                        {totals.length === 0 && (
                          <tr>
                            <td className="p-12 text-center text-muted-foreground" colSpan={8}>
                              <Clock className="h-12 w-12 mx-auto mb-3 opacity-20" />
                              <p>No attendance records for this date</p>
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              </CardContent>
            </Card>
          )}
        </div>
      </main>

      {/* Employee Creation Modal */}
      <Modal 
        isOpen={isModalOpen} 
        onClose={() => setIsModalOpen(false)} 
        title="Add New Employee"
      >
        <EmployeeForm 
          onSubmit={handleCreateEmployee} 
          onCancel={() => setIsModalOpen(false)} 
        />
      </Modal>
    </div>
  )
}