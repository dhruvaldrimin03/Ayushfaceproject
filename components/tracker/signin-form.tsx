"use client"

import { useState } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"

interface SignInFormProps {
  onSignIn: (name: string, code: string) => void
  onCancel: () => void
}

export function SignInForm({ onSignIn, onCancel }: SignInFormProps) {
  const [name, setName] = useState("")
  const [code, setCode] = useState("")
  const [isLoading, setIsLoading] = useState(false)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!name.trim() || !code.trim()) return

    setIsLoading(true)
    try {
      onSignIn(name, code)
    } catch (error) {
      alert("Invalid name or code. Please check with Admin.")
    } finally {
      setIsLoading(false)
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div className="space-y-2">
        <Label htmlFor="name" className="text-sm font-medium">
          Your Name
        </Label>
        <Input
          id="name"
          placeholder="Enter your name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          required
        />
      </div>

      <div className="space-y-2">
        <Label htmlFor="code" className="text-sm font-medium">
          Special Code
        </Label>
        <Input
          id="code"
          placeholder="Enter your special code"
          value={code}
          onChange={(e) => setCode(e.target.value.toUpperCase())}
          required
        />
      </div>

      <div className="flex justify-end gap-2 pt-2">
        <Button type="button" variant="outline" onClick={onCancel} disabled={isLoading}>
          Cancel
        </Button>
        <Button type="submit" disabled={isLoading || !name.trim() || !code.trim()}>
          {isLoading ? "Signing In..." : "Sign In"}
        </Button>
      </div>
    </form>
  )
}