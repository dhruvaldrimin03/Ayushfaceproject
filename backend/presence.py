from __future__ import annotations
from collections import deque
from dataclasses import dataclass, field
from datetime import datetime
from typing import Deque, List, Literal, Tuple


State = Literal["present", "away", "on_break"]


@dataclass
class Interval:
    state: State
    start: datetime
    end: datetime | None = None


@dataclass
class PresenceState:
    # Smoothing/debounce settings
    # Set to 0.0 to mark away immediately when no face detected. Increase if you want debounce.
    away_confirm_seconds: float = 0.0  # require continuous away for N seconds to mark away
    window_seconds: float = 2.0         # smoothing window (seconds) for present stability

    # Internal state
    state: State = "away"
    last_update: datetime | None = None
    present_seconds: float = 0.0
    away_seconds: float = 0.0
    break_seconds: float = 0.0
    break_start_time: datetime | None = None
    allowed_break_seconds: float = 0.0  # Will be set when session starts
    intervals: List[Interval] = field(default_factory=list)

    # buffers
    recent: Deque[Tuple[datetime, bool]] = field(default_factory=deque)
    away_candidate_since: datetime | None = None

    def _open_interval(self, now: datetime, state: State):
        self.intervals.append(Interval(state=state, start=now))

    def _close_interval(self, now: datetime):
        if self.intervals and self.intervals[-1].end is None:
            self.intervals[-1].end = now

    def _accumulate(self, delta: float):
        # During break, don't accumulate presence or away time
        if self.state == "on_break":
            self.break_seconds += delta
        elif self.state == "present":
            self.present_seconds += delta
        else:
            self.away_seconds += delta

    def update(self, now: datetime, detected_present: bool) -> State:
        if self.last_update is None:
            self.last_update = now
            # boot interval as away, switch below if present
            self._open_interval(now, self.state)

        # Accumulate time since last update
        delta = (now - self.last_update).total_seconds()
        if delta > 0:
            self._accumulate(delta)
        self.last_update = now

        # If we're on break, don't process presence detection
        if self.state == "on_break":
            return self.state

        # Maintain smoothing window
        self.recent.append((now, detected_present))
        while self.recent and (now - self.recent[0][0]).total_seconds() > self.window_seconds:
            self.recent.popleft()

        # Compute smoothed presence
        if self.recent:
            present_ratio = sum(1 for _, p in self.recent if p) / len(self.recent)
        else:
            present_ratio = 0.0

        # State transitions with debounce
        if self.state == "present":
            # consider away if no face detected, but confirm after continuous away_confirm_seconds
            if present_ratio == 0.0:
                if self.away_candidate_since is None:
                    self.away_candidate_since = now
                # If away_confirm_seconds is 0, transition immediately
                if (now - self.away_candidate_since).total_seconds() >= self.away_confirm_seconds:
                    # transition to away
                    self._close_interval(now)
                    self.state = "away"
                    self._open_interval(now, "away")
                    # debug log for transition
                    print(f"[DEBUG] PresenceState: transitioned to 'away' at {now.isoformat()} due to present_ratio=0.0")
            else:
                # reset candidate if faces appear again
                self.away_candidate_since = None
        else:  # currently away
            if present_ratio > 0.5:
                # transition to present quickly when majority shows presence
                self._close_interval(now)
                self.state = "present"
                self.away_candidate_since = None
                self._open_interval(now, "present")

        return self.state

    def start_break(self, now: datetime, allowed_break_seconds: float = 0.0):
        """Start a break period"""
        if self.state == "on_break":
            return  # Already on break
        
        # Close current interval
        self._close_interval(now)
        
        # Set break parameters
        self.state = "on_break"
        self.break_start_time = now
        self.allowed_break_seconds = allowed_break_seconds
        
        # Open new interval for break
        self._open_interval(now, "on_break")

    def end_break(self, now: datetime):
        """End a break period"""
        if self.state != "on_break":
            return  # Not on break
            
        # Close break interval
        self._close_interval(now)
        
        # Reset break state
        self.state = "away"  # Default to away after break
        self.break_start_time = None
        
        # Open new interval
        self._open_interval(now, "away")
        
        # Reset away candidate since we're starting fresh
        self.away_candidate_since = now

    def get_paid_seconds(self) -> float:
        """Calculate paid seconds considering allowed break time"""
        # Pay for present time + allowed break time
        # If break time exceeds allowed, only pay for allowed amount
        paid_break = min(self.break_seconds, self.allowed_break_seconds)
        return self.present_seconds + paid_break

    def get_unpaid_break_seconds(self) -> float:
        """Calculate unpaid break seconds (excess over allowed)"""
        return max(0.0, self.break_seconds - self.allowed_break_seconds)

    def finalize(self, now: datetime):
        # accumulate final chunk
        if self.last_update is not None and now > self.last_update:
            self._accumulate((now - self.last_update).total_seconds())
            self.last_update = now
        self._close_interval(now)