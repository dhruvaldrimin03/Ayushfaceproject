"use client"

import { useState, useEffect } from "react"
import { Button } from "@/components/ui/button"
import FaceTracker from "@/components/tracker/face-tracker"
import { Modal } from "@/components/ui/modal"
import { SignInForm } from "@/components/tracker/signin-form"
import axios from "axios"

export default function HomePage() {
  const [showSignInModal, setShowSignInModal] = useState(true)
  const [isSignedIn, setIsSignedIn] = useState(false)
  const [name, setName] = useState("")
  const [code, setCode] = useState("")

  // Auto open sign-in modal on page load
  useEffect(() => {
    setShowSignInModal(true)
  }, [])

  const handleSignIn = async (userName: string, userCode: string) => {
    try {
      // Validate user credentials
      const res = await axios.post("/api/auth/validate", { name: userName, code: userCode })
      if (res.data?.ok) {
        setName(userName)
        setCode(userCode)
        setIsSignedIn(true)
        setShowSignInModal(false)
      }
    } catch (error) {
      alert("Invalid name or code. Please check with Admin.")
    }
  }

  return (
    <main className="min-h-dvh p-6 md:p-10">
      {!isSignedIn ? (
        // Show only sign-in modal when not signed in
        <div className="flex items-center justify-center min-h-dvh">
          <div className="text-center">
            <h1 className="text-2xl md:text-3xl font-semibold mb-6">FaceTrack Work Monitor</h1>
            <p className="text-muted-foreground mb-4">Please sign in to access the face tracking system</p>
            <Button onClick={() => setShowSignInModal(true)}>
              Sign In
            </Button>
          </div>
        </div>
      ) : (
        // Show main interface after sign in
        <>
          <header className="mb-6 flex items-center justify-between">
            <h1 className="text-2xl md:text-3xl font-semibold text-balance">FaceTrack Work Monitor</h1>
            <div className="flex items-center gap-2">
              <Button asChild>
                <a href="#tracker">Open Tracker</a>
              </Button>
            </div>
          </header>

          <section id="tracker" className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="rounded-lg border p-4">
              <h2 className="text-lg font-medium mb-2">Camera Preview</h2>
              <p className="text-sm text-muted-foreground mb-4">
                Allow camera access to start presence tracking. Your face stays on device; only timing stats are sent to the
                server. You must sign in with your name and special code before tracking.
              </p>
              <FaceTracker authenticatedUser={{ name, code }} />
            </div>

            <div className="rounded-lg border p-4">
              <h2 className="text-lg font-medium mb-2">How it works</h2>
              <ul className="list-disc pl-6 space-y-2 text-sm text-pretty">
                <li>Sign in with your name and special code assigned by Admin.</li>
                <li>Real-time face detection: timer runs when your face is detected; Break pauses all metrics.</li>
                <li>Auto logs every 60s to the server; "End Day" sends a final log.</li>
                <li>Admin panel at /admin manages employees and allotted break time.</li>
              </ul>
              <div className="mt-4">
                <p className="text-sm text-muted-foreground">
                  Models are loaded from <code>/models</code> if present, otherwise from a CDN fallback.
                </p>
              </div>
            </div>
          </section>
        </>
      )}

      {/* Sign-in Modal */}
      <Modal 
        isOpen={showSignInModal} 
        onClose={() => setShowSignInModal(false)} 
        title="Sign In"
      >
        <SignInForm 
          onSignIn={handleSignIn} 
          onCancel={() => setShowSignInModal(false)} 
        />
      </Modal>
    </main>
  )
}