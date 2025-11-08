# FaceTrack Python Backend

A FastAPI service that performs server-side face detection, authoritative presence tracking, and reporting.

## Features
- WebSocket `/api/presence-stream?session_id=...` for low-FPS frame streaming and real-time presence feedback
- HTTP:
  - `POST /api/session/start` — create a session for a user
  - `POST /api/session/end` — finalize a session and return totals
  - `GET /api/report?user_id=...&date=YYYY-MM-DD` — daily aggregates (or all users if no user_id)
- Presence logic with smoothing and away debouncing (30s confirm)
- In-memory storage with daily rollups (swap to DB later)
- Wage calculation with `WAGE_RATE_PER_HOUR` (default ₹120/hr)

## Run (local)
1. Python 3.10+
2. `pip install -r backend/requirements.txt`
3. `python -m backend.main`
4. WebSocket: connect to `ws://localhost:8000/api/presence-stream?session_id=...`

## Notes
- Bandwidth: send 1–2 FPS, small frames (e.g., 320×240, JPEG/WebP).
- Privacy: frames are processed in-memory and discarded; not persisted.
- For production, consider Mediapipe/RetinaFace for higher accuracy and move storage to Postgres/Firestore.
