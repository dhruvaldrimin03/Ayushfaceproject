"use client"

import { useState } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"

interface EmployeeFormProps {
  onSubmit: (data: { name: string; code: string; breakMin: number; baseWage?: number }) => Promise<void>
  onCancel: () => void
}

export function EmployeeForm({ onSubmit, onCancel }: EmployeeFormProps) {
  const [name, setName] = useState("")
  const [code, setCode] = useState("")
  const [breakMin, setBreakMin] = useState(30)
  const [baseWage, setBaseWage] = useState(120)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    await onSubmit({ name, code, breakMin, baseWage })
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div className="space-y-2">
        <Label htmlFor="name">Employee Name</Label>
        <Input
          id="name"
          placeholder="Enter employee name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          required
        />
      </div>

      <div className="space-y-2">
        <Label htmlFor="code">Special Code</Label>
        <Input
          id="code"
          placeholder="Enter special code"
          value={code}
          onChange={(e) => setCode(e.target.value.toUpperCase())}
          required
        />
      </div>

      <div className="space-y-2">
        <Label htmlFor="break">Allowed Break (minutes)</Label>
        <Input
          id="break"
          type="number"
          min="0"
          value={breakMin}
          onChange={(e) => setBreakMin(Number(e.target.value))}
        />
      </div>

      <div className="space-y-2">
        <Label htmlFor="baseWage">Base Wage (₹/hour)</Label>
        <Input
          id="baseWage"
          type="number"
          min="0"
          step="0.01"
          value={baseWage}
          onChange={(e) => setBaseWage(Number(e.target.value))}
        />
      </div>

      <div className="flex justify-end gap-2 pt-2">
        <Button type="button" variant="outline" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit">Add Employee</Button>
      </div>
    </form>
  )
}