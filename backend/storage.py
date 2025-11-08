from __future__ import annotations
from dataclasses import dataclass, field
from datetime import datetime
from typing import Dict, List, Optional, Tuple

from backend.presence import PresenceState, Interval


@dataclass
class Session:
    session_id: str
    user_id: str
    created_at: datetime
    presence: PresenceState = field(default_factory=PresenceState)


class InMemoryStore:
    def __init__(self):
        self.sessions: Dict[str, Session] = {}
        # denormalized daily totals: (user_id, YYYY-MM-DD) -> [present_seconds, away_seconds]
        self.daily_totals: Dict[Tuple[str, str], Tuple[float, float]] = {}

    def create_session(self, session_id: str, user_id: str, now: datetime) -> Session:
        s = Session(session_id=session_id, user_id=user_id, created_at=now)
        self.sessions[session_id] = s
        return s

    def get_session(self, session_id: str) -> Optional[Session]:
        return self.sessions.get(session_id)

    def end_session(self, session_id: str, now: datetime) -> Optional[Session]:
        s = self.sessions.get(session_id)
        if not s:
            return None
        s.presence.finalize(now)
        # fold into daily totals
        self._rollup_session(s)
        # keep session in memory for reports; you could also purge here
        return s

    def _rollup_session(self, s: Session):
        # Sum intervals per day
        for interval in s.presence.intervals:
            if not interval.end:
                continue
            day = interval.start.date().isoformat()
            key = (s.user_id, day)
            present, away = self.daily_totals.get(key, (0.0, 0.0))
            duration = (interval.end - interval.start).total_seconds()
            if interval.state == "present":
                present += duration
            else:
                away += duration
            self.daily_totals[key] = (present, away)

    def report_for(self, user_id: str, day: str) -> Tuple[float, float]:
        return self.daily_totals.get((user_id, day), (0.0, 0.0))

    def report_all_for_day(self, day: str) -> List[Tuple[str, float, float]]:
        # aggregate per user for given day
        out: Dict[str, Tuple[float, float]] = {}
        for (uid, d), (p, a) in self.daily_totals.items():
            if d != day:
                continue
            present, away = out.get(uid, (0.0, 0.0))
            out[uid] = (present + p, away + a)
        return [(uid, p, a) for uid, (p, a) in out.items()]
        
    def get_break_info(self, user_id: str, day: str) -> dict:
        """Get break information for a user on a specific day"""
        # Look for sessions matching this user_id
        total_break_seconds = 0.0
        allowed_break_seconds = 0.0
        
        # Find sessions for this user
        for session in self.sessions.values():
            if session.user_id == user_id:
                total_break_seconds += session.presence.break_seconds
                # Use the allowed break seconds from the most recent session
                if session.presence.allowed_break_seconds > 0:
                    allowed_break_seconds = session.presence.allowed_break_seconds
        
        return {
            'total_break_seconds': total_break_seconds,
            'allowed_break_seconds': allowed_break_seconds
        }
