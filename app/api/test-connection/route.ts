import { NextResponse } from "next/server"

export async function GET() {
  try {
    // Test connection to Python backend
    const response = await fetch('http://localhost:8000/api/report')
    const data = await response.json()
    
    // Test connection to MongoDB
    const { getDb } = await import("@/lib/mongo")
    const db = await getDb()
    const employees = await db.collection("employees").find({}).toArray()
    
    return NextResponse.json({
      success: true,
      message: "Connections established successfully",
      backend: {
        status: response.status,
        data: data
      },
      database: {
        status: "connected",
        employeeCount: employees.length
      }
    })
  } catch (error) {
    return NextResponse.json({
      success: false,
      message: "Connection failed",
      error: error instanceof Error ? error.message : "Unknown error"
    }, { status: 500 })
  }
}