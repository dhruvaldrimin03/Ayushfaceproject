from __future__ import annotations

import asyncio
import base64
import os
import uuid
import traceback
from datetime import datetime, timezone
from typing import Optional, List

import numpy as np
from fastapi import FastAPI, WebSocket, WebSocketDisconnect, Depends, HTTPException
from fastapi.middleware.cors import CORSMiddleware

from backend.models import (
    StartSessionRequest,
    StartSessionResponse,
    EndSessionRequest,
    EndSessionResponse,
    FrameIn,
    FrameOut,
    ReportQuery,
    ReportResponse,
    UserDayReport,
    FaceRegistrationRequest,
    FaceRegistrationResponse,
    BreakRequest,
    BreakResponse,
)
from backend.detection import FaceDetector
from backend.storage import InMemoryStore


RATE_PER_HOUR = float(os.getenv("WAGE_RATE_PER_HOUR", "120"))  # default ₹120/hr

app = FastAPI(title="FaceTrack Backend", version="1.0.0")

# CORS - tighten for production
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],  # replace with your UI origin(s)
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

store = InMemoryStore()
# Store detectors per session
detectors: dict[str, FaceDetector] = {}


def now_utc() -> datetime:
    return datetime.now(timezone.utc)


@app.post("/api/session/start", response_model=StartSessionResponse)
def start_session(payload: StartSessionRequest):
    session_id = str(uuid.uuid4())
    s = store.create_session(session_id=session_id, user_id=payload.user_id, now=now_utc())
    # Set allowed break seconds for this session
    s.presence.allowed_break_seconds = payload.allowed_break_seconds or 0.0
    # Initialize face detector for this session
    detectors[session_id] = FaceDetector()
    print(f"[DEBUG] start_session created session_id={session_id}")
    print(f"[DEBUG] active sessions={list(store.sessions.keys())}")
    print(f"[DEBUG] active detectors={list(detectors.keys())}")
    # initial interval opened in PresenceState on first update; that's OK
    return StartSessionResponse(session_id=session_id, started_at=s.created_at)


@app.post("/api/session/end", response_model=EndSessionResponse)
def end_session(payload: EndSessionRequest):
    s = store.end_session(payload.session_id, now=now_utc())
    # Clean up detector for this session
    if payload.session_id in detectors:
        del detectors[payload.session_id]
    if not s:
        # idempotent/end-not-found: return zeroed response
        return EndSessionResponse(
            session_id=payload.session_id,
            finalized_at=now_utc(),
            present_seconds=0.0,
            away_seconds=0.0,
            break_seconds=0.0,
            allowed_break_seconds=0.0,
            paid_seconds=0.0,
            unpaid_break_seconds=0.0,
        )
    return EndSessionResponse(
        session_id=s.session_id,
        finalized_at=now_utc(),
        present_seconds=s.presence.present_seconds,
        away_seconds=s.presence.away_seconds,
        break_seconds=s.presence.break_seconds,
        allowed_break_seconds=s.presence.allowed_break_seconds,
        paid_seconds=s.presence.get_paid_seconds(),
        unpaid_break_seconds=s.presence.get_unpaid_break_seconds(),
    )


@app.post("/api/break", response_model=BreakResponse)
def handle_break(payload: BreakRequest):
    """Handle break start/end requests"""
    s = store.get_session(payload.session_id)
    if not s:
        raise HTTPException(status_code=404, detail="Session not found")
    
    now = now_utc()
    
    if payload.action == "start":
        # Start break with allowed break time
        allowed_break = payload.allowed_break_seconds or s.presence.allowed_break_seconds
        s.presence.start_break(now, allowed_break)
        return BreakResponse(
            success=True,
            message="Break started",
            break_seconds=s.presence.break_seconds,
            present_seconds=s.presence.present_seconds,
            away_seconds=s.presence.away_seconds,
            state="on_break"
        )
    elif payload.action == "end":
        # End break
        s.presence.end_break(now)
        return BreakResponse(
            success=True,
            message="Break ended",
            break_seconds=s.presence.break_seconds,
            present_seconds=s.presence.present_seconds,
            away_seconds=s.presence.away_seconds,
            state=s.presence.state
        )
    else:
        raise HTTPException(status_code=400, detail="Invalid action")


@app.post("/api/face/register", response_model=FaceRegistrationResponse)
def register_face(payload: FaceRegistrationRequest):
    """Register a user's face for recognition"""
    try:
        # Create a new detector for face registration
        detector = FaceDetector()
        
        # Decode base64 images
        images = []
        for img_str in payload.images:
            img = detector.decode_image(img_str)
            if img is not None:
                images.append(img)
        
        if len(images) == 0:
            raise HTTPException(status_code=400, detail="No valid images provided")
        
        # Train the recognizer
        success = detector.train_recognizer(images, payload.user_id)
        
        if success:
            # Store the trained detector
            # In a production system, you would save the model to a database
            # For now, we'll just keep it in memory
            dummy_session_id = f"registration_{payload.user_id}"
            detectors[dummy_session_id] = detector
            return FaceRegistrationResponse(
                success=True,
                message=f"Successfully registered face for user {payload.user_id}"
            )
        else:
            raise HTTPException(status_code=400, detail="Failed to train face recognizer")
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Face registration failed: {str(e)}")


@app.websocket("/api/presence-stream")
async def presence_stream(ws: WebSocket):
    # Expect query params: session_id
    session_id = ws.query_params.get("session_id")
    if not session_id:
        print("[DEBUG] presence_stream missing session_id in query_params")
        await ws.close(code=4400)
        return

    s = store.get_session(session_id)
    print(f"[DEBUG] presence_stream connect attempt for session_id={session_id}")
    print(f"[DEBUG] store.sessions keys={list(store.sessions.keys())}")
    if not s:
        print(f"[DEBUG] session not found for id={session_id}")
        await ws.close(code=4404)
        return

    # Get the detector for this session
    detector = detectors.get(session_id)
    print(f"[DEBUG] detectors keys={list(detectors.keys())}")
    if not detector:
        print(f"[DEBUG] detector not found for session_id={session_id}")
        await ws.close(code=4404)
        return

    await ws.accept()

    try:
        while True:
            # Each message expected as JSON: {sequence_no, image_base64}
            data = await ws.receive_json()
            frame_in = FrameIn(**data)
            
            # Log incoming frame for debugging
            print(f"[DEBUG] Received frame {frame_in.sequence_no} with base64 length: {len(frame_in.image_base64) if frame_in.image_base64 else 0}")
            
            frame_bgr = detector.decode_image(frame_in.image_base64)
            
            # Log decoding result
            if frame_bgr is None:
                print(f"[DEBUG] Failed to decode image for frame {frame_in.sequence_no}")
            
            present, confidence, bboxes = detector.detect(frame_bgr)

            # If multiple faces are detected, treat this as a potential mismatch (mark away)
            if bboxes and len(bboxes) > 1:
                # override presence to False when more than one face visible
                print(f"[DEBUG] Multiple faces detected ({len(bboxes)}). Marking presence=False")
                present = False
            
            # If face recognition is trained, also check recognition
            recognized = None
            recognition_confidence = None
            if detector.is_trained and bboxes:
                # try to recognize the largest face
                try:
                    recognized, recognition_confidence = detector.recognize_face(frame_bgr)
                except Exception:
                    recognized, recognition_confidence = None, None

            now = now_utc()
            state = s.presence.update(now=now, detected_present=present)

            out = FrameOut(
                sequence_no=frame_in.sequence_no,
                presence=(state == "present"),
                confidence=float(confidence),
                server_timestamp=now,
                present_seconds=float(s.presence.present_seconds),
                away_seconds=float(s.presence.away_seconds),
                break_seconds=float(s.presence.break_seconds),
                state=state,
                bboxes=bboxes or [],
                frame_width=frame_bgr.shape[1] if frame_bgr is not None else None,
                frame_height=frame_bgr.shape[0] if frame_bgr is not None else None,
                recognized=recognized,
                recognition_confidence=recognition_confidence,
                user_id=s.user_id if recognized else None,
            )
            # Convert to dict and manually handle datetime serialization
            out_dict = out.model_dump()
            out_dict['server_timestamp'] = now.isoformat()
            await ws.send_json(out_dict)
            # Backpressure control: small sleep to yield loop
            await asyncio.sleep(0)
    except WebSocketDisconnect:
        # client disconnected; keep session open until explicitly ended
        print("[DEBUG] WebSocket disconnected")
        return
    except Exception as e:
        # Log the full traceback for debugging
        print(f"[ERROR] Exception in presence_stream: {str(e)}")
        print(traceback.format_exc())
        # Any other error, close connection gracefully
        await ws.close(code=1011)


@app.get("/api/report", response_model=ReportResponse)
def report(user_id: Optional[str] = None, date: Optional[str] = None, rate_per_hour: Optional[float] = None):
    rate = RATE_PER_HOUR if rate_per_hour is None else float(rate_per_hour)
    # default to today (UTC)
    day = date or datetime.now(timezone.utc).date().isoformat()

    items: List[UserDayReport] = []

    if user_id:
        present, away = store.report_for(user_id, day)
        # Get break information from the database
        break_data = store.get_break_info(user_id, day)
        break_seconds = break_data.get('total_break_seconds', 0.0)
        allowed_break_seconds = break_data.get('allowed_break_seconds', 0.0)
        
        # Calculate paid seconds: present time + allowed break time
        # If break time exceeds allowed, only pay for allowed amount
        paid_break = min(break_seconds, allowed_break_seconds)
        unpaid_break_seconds = max(0.0, break_seconds - allowed_break_seconds)
        paid_seconds = present + paid_break
        
        hours = paid_seconds / 3600.0
        items.append(
            UserDayReport(
                user_id=user_id,
                date=day,
                present_seconds=present,
                away_seconds=away,
                break_seconds=break_seconds,
                allowed_break_seconds=allowed_break_seconds,
                paid_seconds=paid_seconds,
                unpaid_break_seconds=unpaid_break_seconds,
                hours_worked=hours,
                wage=hours * rate,
            )
        )
    else:
        rows = store.report_all_for_day(day)
        for uid, p, a in rows:
            # Get break information from the database
            break_data = store.get_break_info(uid, day)
            break_seconds = break_data.get('total_break_seconds', 0.0)
            allowed_break_seconds = break_data.get('allowed_break_seconds', 0.0)
            
            # Calculate paid seconds: present time + allowed break time
            # If break time exceeds allowed, only pay for allowed amount
            paid_break = min(break_seconds, allowed_break_seconds)
            unpaid_break_seconds = max(0.0, break_seconds - allowed_break_seconds)
            paid_seconds = p + paid_break
            
            hours = paid_seconds / 3600.0
            items.append(
                UserDayReport(
                    user_id=uid,
                    date=day,
                    present_seconds=p,
                    away_seconds=a,
                    break_seconds=break_seconds,
                    allowed_break_seconds=allowed_break_seconds,
                    paid_seconds=paid_seconds,
                    unpaid_break_seconds=unpaid_break_seconds,
                    hours_worked=hours,
                    wage=hours * rate,
                )
            )

    return ReportResponse(items=items, total_users=len(items))


if __name__ == "__main__":
    import uvicorn

    uvicorn.run("backend.main:app", host="0.0.0.0", port=8000, reload=True)