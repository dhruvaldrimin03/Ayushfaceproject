"use client"

import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Separator } from "@/components/ui/separator"
import axios from "axios"
import { cn } from "@/lib/utils"
import { Modal } from "@/components/ui/modal"
import { SignInForm } from "@/components/tracker/signin-form"

function formatSeconds(total: number) {
  const h = Math.floor(total / 3600)
    .toString()
    .padStart(2, "0")
  const m = Math.floor((total % 3600) / 60)
    .toString()
    .padStart(2, "0")
  const s = Math.floor(total % 60)
    .toString()
    .padStart(2, "0")
  return `${h}:${m}:${s}`
}

function today() {
  const d = new Date()
  return d.toISOString().slice(0, 10)
}

export default function FaceTracker({ authenticatedUser }: { authenticatedUser?: { name: string; code: string } }) {
  const videoRef = useRef<HTMLVideoElement | null>(null)
  const overlayRef = useRef<HTMLCanvasElement | null>(null)
  const [ready, setReady] = useState(false)
  const [tracking, setTracking] = useState(false)
  const [presentSeconds, setPresentSeconds] = useState(0)
  const [absentSeconds, setAbsentSeconds] = useState(0)
  const [breakSeconds, setBreakSeconds] = useState(0)
  const [isPresent, setIsPresent] = useState(false)
  const [lastSyncAt, setLastSyncAt] = useState<number | null>(null)
  const [sessionId, setSessionId] = useState<string | null>(null)
  const [websocket, setWebsocket] = useState<WebSocket | null>(null)
  const [wsOpen, setWsOpen] = useState(false)
  const [sequenceNo, setSequenceNo] = useState(0)
  const [websocketError, setWebsocketError] = useState<string | null>(null)
  const [detectionStatus, setDetectionStatus] = useState<string>("Waiting...")

  const [nameInput, setNameInput] = useState("")
  const [codeInput, setCodeInput] = useState("")
  const [authOk, setAuthOk] = useState(false)

  // If authenticatedUser is provided, use it to set the initial state
  useEffect(() => {
    if (authenticatedUser) {
      setNameInput(authenticatedUser.name)
      setCodeInput(authenticatedUser.code)
      setAuthOk(true)
      
      // Fetch employee details including base wage
      axios.post("/api/auth/validate", { name: authenticatedUser.name, code: authenticatedUser.code })
        .then(res => {
          if (res.data?.ok) {
            setAllowedBreakSeconds(Number(res.data.employee.allowedBreakSeconds || 0))
            setBaseWage(Number(res.data.employee.baseWage || 120))
          }
        })
        .catch(() => {
          alert("Failed to fetch employee details. Please try again.")
        })
    }
  }, [authenticatedUser])
  const [allowedBreakSeconds, setAllowedBreakSeconds] = useState<number>(0)
  const [baseWage, setBaseWage] = useState<number>(120)
  const [showSignInModal, setShowSignInModal] = useState(false)

  const [isOnBreak, setIsOnBreak] = useState(false)
  const breakStartRef = useRef<number | null>(null)

  const lastSentRef = useRef<{ present: number; away: number }>({ present: 0, away: 0 })

  // Load persisted counters on mount
  useEffect(() => {
    if (typeof window === "undefined") return
    try {
      const saved = localStorage.getItem("facetrack-counters")
      if (saved) {
        const parsed = JSON.parse(saved) as {
          presentSeconds: number
          absentSeconds: number
          breakSeconds: number
          lastState: "present" | "away" | "on_break"
        }
        setPresentSeconds(parsed.presentSeconds || 0)
        setAbsentSeconds(parsed.absentSeconds || 0)
        setBreakSeconds(parsed.breakSeconds || 0)
        setIsPresent(parsed.lastState === "present")
      }
    } catch {}
  }, [])

  // Persist counters
  useEffect(() => {
    if (typeof window === "undefined") return
    const payload = {
      presentSeconds,
      absentSeconds,
      breakSeconds,
      lastState: isOnBreak ? "on_break" : isPresent ? "present" : "away",
      lastChangeAt: Date.now(),
    }
    localStorage.setItem("facetrack-counters", JSON.stringify(payload))
  }, [presentSeconds, absentSeconds, breakSeconds, isPresent, isOnBreak])

  // Notification permission
  const ensureNotificationPermission = useCallback(async () => {
    if (typeof window === "undefined") return
    if (!("Notification" in window)) return
    if (Notification.permission === "default") {
      try {
        await Notification.requestPermission()
      } catch {}
    }
  }, [])

  const handleSignIn = useCallback((name: string, code: string) => {
    setNameInput(name)
    setCodeInput(code)
    setAuthOk(true)
    setShowSignInModal(false)
  }, [])

  const validateUser = useCallback(async () => {
    // If already authenticated from parent, don't show modal
    if (authenticatedUser) {
      return
    }
    setShowSignInModal(true)
  }, [authenticatedUser])

  // Start camera + session (requires auth first)
  const start = useCallback(async () => {
    if (!authOk) {
      alert("Please enter your name and special code, then click 'Sign In'.")
      return
    }
    try {
      console.log("[v0] Starting session...")
      setDetectionStatus("Initializing...")
      
      // Start backend session
      const sessionRes = await axios.post("http://localhost:8000/api/session/start", {
        user_id: codeInput.trim(),
        allowed_break_seconds: allowedBreakSeconds
      })
      
      console.log("[v0] Session started:", sessionRes.data.session_id)
      setSessionId(sessionRes.data.session_id)
      setWebsocketError(null)
      
      await ensureNotificationPermission()
      
      console.log("[v0] Requesting camera access...")
      const media = await navigator.mediaDevices.getUserMedia({ 
        video: { 
          facingMode: "user",
          width: { ideal: 640 },
          height: { ideal: 480 }
        }, 
        audio: false 
      })
      
      if (videoRef.current) {
        videoRef.current.srcObject = media
        await videoRef.current.play()
        console.log("[v0] Camera started successfully")
      }
      
      // Connect to WebSocket for face detection
  // Build websocket URL using the page's location to avoid origin/host mismatches
  const loc = window.location
  const scheme = loc.protocol === "https:" ? "wss" : "ws"
  const host = loc.hostname || "localhost"
  const wsUrl = `${scheme}://${host}:8000/api/presence-stream?session_id=${sessionRes.data.session_id}`
      console.log("[v0] Connecting to WebSocket:", wsUrl)
      const ws = new WebSocket(wsUrl)
      // Attach minimal handlers immediately to avoid missing the open event
      ws.onopen = () => {
        console.log("[v0] WebSocket immediate onopen")
        setWebsocketError(null)
        setDetectionStatus("Connected, detecting...")
        setWsOpen(true)
      }
      ws.onclose = (ev) => {
        console.log("[v0] WebSocket immediate onclose", ev.code, ev.reason)
        setWsOpen(false)
      }
      ws.onerror = (err) => {
        console.error("[v0] WebSocket immediate onerror", err)
        setWebsocketError("Connection to face detection service failed")
      }
      setWebsocket(ws)
      
      setReady(true)
      setTracking(true)
      setDetectionStatus("Camera ready, detecting faces...")
    } catch (e) {
      console.error("[v0] Unable to start camera/session:", e)
      setWebsocketError("Failed to start tracking session")
      setDetectionStatus("Error: Failed to start")
      setReady(false)
      setTracking(false)
    }
  }, [authOk, ensureNotificationPermission, codeInput, allowedBreakSeconds])

  const stop = useCallback(async () => {
    // Close WebSocket connection
    if (websocket) {
      console.log("[v0] Closing WebSocket connection")
      websocket.close()
      setWebsocket(null)
    }
    
    // End backend session
    if (sessionId) {
      try {
        await axios.post("http://localhost:8000/api/session/end", {
          session_id: sessionId
        })
      } catch (e) {
        console.error("[v0] Failed to end session:", e)
      }
    }
    
    setTracking(false)
    if (videoRef.current?.srcObject) {
      const tracks = (videoRef.current.srcObject as MediaStream).getTracks()
      tracks.forEach((t) => t.stop())
      videoRef.current.srcObject = null
    }
    setReady(false)
    setSessionId(null)
    setWebsocketError(null)
    setDetectionStatus("Stopped")
  }, [sessionId, websocket])

  // WebSocket message handler
  useEffect(() => {
    if (!websocket) return
    
    const handleMessage = (event: MessageEvent) => {
      try {
        const data = JSON.parse(event.data)
        
  // Update state based on server response
  const wasPresent = isPresent
  const nowPresent = data.state === "present"
  // Keep break state in sync with server
  const nowOnBreak = data.state === "on_break"

  setIsPresent(nowPresent)
  setIsOnBreak(nowOnBreak)
        setPresentSeconds(data.present_seconds)
        setAbsentSeconds(data.away_seconds)
        setBreakSeconds(data.break_seconds)
        
        // Update detection status
        if (data.state === "on_break") {
          setDetectionStatus("On Break")
        } else if (nowPresent && (data.confidence || 0) > 0.05) {
          // only show detected when confidence is reasonable (>5%)
          setDetectionStatus(`Face Detected (${(data.confidence * 100).toFixed(0)}% confidence)`) 
        } else {
          setDetectionStatus("No face detected")
        }
        
        // Show notification on state change
        if (!wasPresent && nowPresent && Notification.permission === "granted") {
          new Notification("FaceTrack", {
            body: "You are now marked as present!",
            icon: "/icon.png"
          })
        } else if (wasPresent && !nowPresent && Notification.permission === "granted") {
          new Notification("FaceTrack", {
            body: "You are now marked as away!",
            icon: "/icon.png"
          })
        }
        
        console.log("[v0] Frame update:", {
          sequence: data.sequence_no,
          presence: nowPresent,
          confidence: data.confidence,
          state: data.state,
          bboxes: data.bboxes
        })

        // Draw bounding boxes on overlay canvas if present
        // Use requestAnimationFrame for smoother updates
        requestAnimationFrame(() => {
          try {
            const canvas = overlayRef.current
            const video = videoRef.current
            if (canvas && video) {
              const ctx = canvas.getContext("2d")
              if (ctx) {
                // Use displayed video size (client rect) to position overlay correctly
                const rect = video.getBoundingClientRect()
                const dpr = window.devicePixelRatio || 1
                const displayW = Math.max(1, Math.round(rect.width))
                const displayH = Math.max(1, Math.round(rect.height))

                // Set canvas drawing buffer to device pixels for crisp lines
                canvas.width = Math.round(displayW * dpr)
                canvas.height = Math.round(displayH * dpr)
                canvas.style.width = `${displayW}px`
                canvas.style.height = `${displayH}px`

                ctx.clearRect(0, 0, canvas.width, canvas.height)
                ctx.setTransform(dpr, 0, 0, dpr, 0, 0)

                const bboxes = data.bboxes || []
                const fw = data.frame_width || (video.videoWidth || displayW)
                const fh = data.frame_height || (video.videoHeight || displayH)

                const scaleX = displayW / fw
                const scaleY = displayH / fh

                if (bboxes.length > 0) {
                  ctx.lineWidth = 3
                  ctx.strokeStyle = "red"
                  bboxes.forEach((bb: number[]) => {
                    const [x, y, w, h] = bb
                    ctx.strokeRect(x * scaleX, y * scaleY, w * scaleX, h * scaleY)
                  })
                } else {
                  // clear overlay when no boxes
                  ctx.clearRect(0, 0, canvas.width, canvas.height)
                }
              }
            }
          } catch (e) {
            // ignore overlay errors
          }
        })
      } catch (e) {
        console.error("[v0] WebSocket message error:", e)
      }
    }
    
    const handleOpen = () => {
      console.log("[v0] WebSocket connected successfully")
      setWebsocketError(null)
      setDetectionStatus("Connected, detecting...")
      // mark socket as open so capture loop can start
      setWsOpen(true)
    }
    
    const handleError = (error: Event) => {
      console.error("[v0] WebSocket error:", error)
      setWebsocketError("Connection to face detection service failed")
      setDetectionStatus("Connection error")
    }
    
    const handleClose = (event: CloseEvent) => {
      console.log("[v0] WebSocket disconnected", event.code, event.reason)
      // socket closed, clear open flag
      setWsOpen(false)
      if (event.code !== 1000) { // Not a normal closure
        setWebsocketError(`Connection closed (${event.code}): ${event.reason || 'Unknown error'}`)
        setDetectionStatus("Disconnected")
      }
    }
    
    websocket.addEventListener("message", handleMessage)
    websocket.addEventListener("open", handleOpen)
    websocket.addEventListener("error", handleError)
    websocket.addEventListener("close", handleClose)
    
    return () => {
      websocket.removeEventListener("message", handleMessage)
      websocket.removeEventListener("open", handleOpen)
      websocket.removeEventListener("error", handleError)
      websocket.removeEventListener("close", handleClose)
    }
  }, [websocket, isPresent])

  // Frame capture and sending to backend
  useEffect(() => {
    // Only start capture loop when tracking is active, camera ready and websocket is OPEN
    if (!tracking || !ready || !websocket || !wsOpen || websocket.readyState !== WebSocket.OPEN) return
    
    let raf: number
    let cancelled = false
    let lastCapture = 0
    let framesSent = 0

    async function captureAndSendFrame() {
      if (cancelled) return
      const now = performance.now()
      
      // Capture frame every 200ms for smoother detection
      if (now - lastCapture > 200) {
        lastCapture = now
        try {
          const video = videoRef.current
          if (video && video.videoWidth > 0 && video.videoHeight > 0) {
            const canvas = document.createElement("canvas")
            
            // Use smaller resolution for faster processing
            const targetWidth = 240
            const targetHeight = Math.floor((video.videoHeight / video.videoWidth) * targetWidth)
            
            canvas.width = targetWidth
            canvas.height = targetHeight
            const ctx = canvas.getContext("2d")
            
            if (ctx) {
              // Draw video frame to canvas
              ctx.drawImage(video, 0, 0, canvas.width, canvas.height)
              
              // Convert to JPEG with lower quality for faster processing
              const dataUrl = canvas.toDataURL("image/jpeg", 0.7)
              const base64 = dataUrl.split(",")[1]
              
              // Validate base64 before sending
              if (base64 && base64.length > 100) {
                // Send frame to backend via WebSocket
                // Send a full data URL to make decoding on the server robust
                const frameData = {
                  sequence_no: sequenceNo,
                  image_base64: `data:image/jpeg;base64,${base64}`
                }
                
                // Check if websocket is still open
                if (websocket && websocket.readyState === WebSocket.OPEN) {
                  websocket.send(JSON.stringify(frameData))
                  framesSent++
                  setSequenceNo(prev => prev + 1)
                  // Lightweight logging: first frame and every 10th frame
                  if (framesSent === 1 || framesSent % 10 === 0) {
                    console.log(`[v0] Sent ${framesSent} frames (sequence=${frameData.sequence_no})`)
                  }
                } else {
                  console.warn("[v0] WebSocket not open, skipping frame")
                }
              } else {
                console.warn("[v0] Invalid base64 data, skipping frame")
              }
            }
          }
        } catch (e) {
          console.error("[v0] Frame capture error:", e)
        }
      }
      raf = requestAnimationFrame(captureAndSendFrame)
    }
    
    raf = requestAnimationFrame(captureAndSendFrame)
    return () => {
      cancelled = true
      cancelAnimationFrame(raf)
      console.log(`[v0] Frame capture stopped. Total frames sent: ${framesSent}`)
    }
  }, [tracking, ready, websocket, sequenceNo, wsOpen])

  const startBreak = useCallback(async () => {
    if (!authOk || !sessionId) return
    try {
      await axios.post("/api/break", {
        action: "start",
        code: codeInput.trim(),
        name: nameInput.trim()
      })
      setIsOnBreak(true)
      setDetectionStatus("On Break")
      breakStartRef.current = Date.now()
    } catch (e) {
      console.error("[v0] break start failed", e)
    }
  }, [authOk, sessionId, allowedBreakSeconds])

  const endBreak = useCallback(async () => {
    if (!authOk || !sessionId) return
    try {
      const res = await axios.post("/api/break", {
        action: "end",
        code: codeInput.trim(),
        name: nameInput.trim()
      })
      setIsOnBreak(false)
      // Update our local counters with backend values
      if (res.data.totals) {
        setPresentSeconds(res.data.totals.presentSeconds)
        setAbsentSeconds(res.data.totals.awaySeconds)
        setBreakSeconds(res.data.totals.breakSeconds)
      }
      setDetectionStatus("Break ended, detecting...")
      breakStartRef.current = null
    } catch (e) {
      console.error("[v0] break end failed", e)
    }
  }, [authOk, sessionId])

  // Periodic logging every 60s using deltas; skip presence deltas during break
  useEffect(() => {
    if (!tracking || !authOk) return
    const id = setInterval(async () => {
      const current = { present: presentSeconds, away: absentSeconds }
      const delta = {
        presentDelta: Math.max(0, current.present - lastSentRef.current.present),
        awayDelta: Math.max(0, current.away - lastSentRef.current.away),
      }
      lastSentRef.current = current

      try {
        // Only send presence deltas when not on break
        if (!isOnBreak && (delta.presentDelta > 0 || delta.awayDelta > 0)) {
          await axios.post("/api/log", {
            userId: codeInput.trim(),
            userName: nameInput.trim(),
            presentSeconds: delta.presentDelta,
            absentSeconds: delta.awayDelta,
            timestamp: Date.now(),
            day: today(),
            final: false,
          })
          setLastSyncAt(Date.now())
        }
      } catch (e) {
        console.error("[v0] delta log failed:", e)
      }
    }, 60000)
    return () => clearInterval(id)
  }, [tracking, authOk, isOnBreak, codeInput, nameInput, presentSeconds, absentSeconds])

  // End day: send any remaining deltas then fetch JSON report
  const endDay = useCallback(async () => {
    try {
      // End backend session to get final metrics
      if (sessionId) {
        const res = await axios.post("http://localhost:8000/api/session/end", {
          session_id: sessionId
        })
        
        // Update our local counters with final backend values
        setPresentSeconds(res.data.present_seconds)
        setAbsentSeconds(res.data.away_seconds)
        setBreakSeconds(res.data.break_seconds)
        
        // Flush final deltas to API (Mongo)
        const remaining = {
          presentDelta: Math.max(0, res.data.present_seconds - lastSentRef.current.present),
          awayDelta: Math.max(0, res.data.away_seconds - lastSentRef.current.away),
        }
        
        // Update break seconds in the database
        await axios.post("/api/log/break", {
          userId: codeInput.trim(),
          userName: nameInput.trim(),
          breakSeconds: res.data.break_seconds,
          timestamp: Date.now(),
          day: today(),
          final: true,
        })
        
        if (remaining.presentDelta > 0 || remaining.awayDelta > 0) {
          await axios.post("/api/log", {
            userId: codeInput.trim(),
            userName: nameInput.trim(),
            presentSeconds: remaining.presentDelta,
            absentSeconds: remaining.awayDelta,
            timestamp: Date.now(),
            day: today(),
            final: true,
          })
          lastSentRef.current = { present: res.data.present_seconds, away: res.data.away_seconds }
          setLastSyncAt(Date.now())
        }
      }
    } catch (e) {
      console.error("[v0] final log failed:", e)
    }

    // fetch server report if desired (aggregate rules with allowance)
    try {
      const res = await axios.get(`/api/report?aggregate=1&day=${today()}`)
      const report = res.data
      const blob = new Blob([JSON.stringify(report, null, 2)], { type: "application/json" })
      const url = URL.createObjectURL(blob)
      const a = document.createElement("a")
      a.href = url
      a.download = `facetrack-report-${today()}.json`
      document.body.appendChild(a)
      a.click()
      a.remove()
      URL.revokeObjectURL(url)
      
      // Notify admin panel to refresh data
      // Dispatch a custom event that the admin panel can listen for
      window.dispatchEvent(new CustomEvent('reportFinalized', { detail: { day: today() } }))
    } catch (e) {
      console.error("[v0] Failed to fetch final report:", e)
    }
  }, [presentSeconds, absentSeconds, codeInput, nameInput, sessionId])

  const perSec = baseWage / 3600
  const paidSecondsEstimate = useMemo(() => {
    const paidBreak = Math.min(breakSeconds, allowedBreakSeconds)
    const overBreak = Math.max(0, breakSeconds - allowedBreakSeconds)
    // Pay present time + allowed break; deduct overage by not paying it
    return presentSeconds + paidBreak - overBreak
  }, [presentSeconds, breakSeconds, allowedBreakSeconds])
  const wageEstimate = Math.max(0, Math.round(paidSecondsEstimate * perSec * 100) / 100)

  return (
    <div className="flex flex-col gap-4">
      {/* Sign-in button (replaces embedded form) */}
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-base">Sign In</CardTitle>
        </CardHeader>
        <CardContent>
          {!authOk ? (
            <Button onClick={validateUser} className="w-full">
              Sign In to Start Tracking
            </Button>
          ) : (
            <div className="text-center">
              <p className="text-sm">
                Signed in as <strong>{nameInput}</strong> ({codeInput})
              </p>
              <p className="text-xs text-muted-foreground mt-1">
                Allowed break: {Math.floor(allowedBreakSeconds / 60)} min. Base wage: ₹{baseWage}/hour
              </p>
              {/* Only show Change User button if not authenticated from parent */}
              {!authenticatedUser && (
                <Button 
                  variant="outline" 
                  onClick={() => setShowSignInModal(true)} 
                  className="mt-2"
                >
                  Change User
                </Button>
              )}
            </div>
          )}
        </CardContent>
      </Card>

      <div className="relative aspect-video w-full overflow-hidden rounded-md bg-muted">
  <video ref={videoRef} className="h-full w-full object-cover" playsInline muted autoPlay />
  <canvas ref={overlayRef} className="absolute inset-0 h-full w-full pointer-events-none" />
        {!ready && (
          <div className="absolute inset-0 grid place-items-center text-sm text-muted-foreground">
            {websocketError ? (
              <div className="text-center text-destructive">
                <p>Error: {websocketError}</p>
                <p className="text-xs mt-1">Please try again</p>
              </div>
            ) : (
              "Click Start to initialize camera"
            )}
          </div>
        )}
        {ready && (
          <div className="absolute top-2 right-2 bg-black/70 text-white px-3 py-1 rounded-md text-xs">
            {detectionStatus}
          </div>
        )}
      </div>

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-base">Status</CardTitle>
        </CardHeader>
        <CardContent className="grid grid-cols-2 md:grid-cols-5 gap-4">
          <div className={cn("rounded-md border p-3", isPresent && !isOnBreak ? "bg-secondary" : "")}>
            <div className="text-xs text-muted-foreground">Presence</div>
            <div
              className={cn(
                "mt-1 font-medium",
                isOnBreak ? "text-amber-600" : isPresent ? "text-green-600" : "text-destructive",
              )}
            >
              {isOnBreak ? "On Break" : isPresent ? "Present" : "Away"}
            </div>
          </div>
          <div className="rounded-md border p-3">
            <div className="text-xs text-muted-foreground">Active Time</div>
            <div className="mt-1 font-medium">{formatSeconds(presentSeconds)}</div>
          </div>
          <div className="rounded-md border p-3">
            <div className="text-xs text-muted-foreground">Away Time</div>
            <div className="mt-1 font-medium">{formatSeconds(absentSeconds)}</div>
          </div>
          <div className="rounded-md border p-3">
            <div className="text-xs text-muted-foreground">Break Time</div>
            <div className="mt-1 font-medium">{formatSeconds(breakSeconds)}</div>
          </div>
          <div className="rounded-md border p-3">
            <div className="text-xs text-muted-foreground">Wage (est.)</div>
            <div className="mt-1 font-medium">₹ {wageEstimate.toFixed(2)}</div>
          </div>
        </CardContent>
      </Card>

      <div className="flex flex-wrap items-center gap-2">
        {!tracking ? (
          <Button onClick={start} disabled={!authOk}>
            Start Tracking
          </Button>
        ) : (
          <Button variant="destructive" onClick={stop}>
            Stop Tracking
          </Button>
        )}

        {/* Break controls */}
        <Button variant="secondary" onClick={isOnBreak ? endBreak : startBreak} disabled={!authOk || !tracking || !sessionId}>
          {isOnBreak ? "End Break" : "Start Break"}
        </Button>

        <Separator orientation="vertical" className="h-6" />
        <Button variant="outline" onClick={endDay}>
          End Day (Final Report)
        </Button>
      </div>

      <p className="text-xs text-muted-foreground">
        Keep this tab open. Sign in required.{" "}
        {lastSyncAt ? `• Last synced: ${new Date(lastSyncAt).toLocaleTimeString()}` : ""}
      </p>

      {/* Sign-in Modal */}
      <Modal 
        isOpen={showSignInModal} 
        onClose={() => setShowSignInModal(false)} 
        title="Sign In"
      >
        <SignInForm 
          onSignIn={(name, code) => {
            // Fetch employee details including base wage
            axios.post("/api/auth/validate", { name, code })
              .then(res => {
                if (res.data?.ok) {
                  setNameInput(name)
                  setCodeInput(code)
                  setAllowedBreakSeconds(Number(res.data.employee.allowedBreakSeconds || 0))
                  setBaseWage(Number(res.data.employee.baseWage || 120))
                  setAuthOk(true)
                  setShowSignInModal(false)
                }
              })
              .catch(() => {
                alert("Invalid name or code. Please check with Admin.")
              })
          }} 
          onCancel={() => setShowSignInModal(false)} 
        />
      </Modal>
    </div>
  )
}