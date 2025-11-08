from __future__ import annotations
from pydantic import BaseModel, Field
from typing import Optional, List, Literal, Dict
from datetime import datetime


class StartSessionRequest(BaseModel):
    user_id: str = Field(..., min_length=1)
    allowed_break_seconds: Optional[float] = Field(default=0.0)  # Allowed break time in seconds


class StartSessionResponse(BaseModel):
    session_id: str
    started_at: datetime


class EndSessionRequest(BaseModel):
    session_id: str = Field(..., min_length=1)


class EndSessionResponse(BaseModel):
    session_id: str
    finalized_at: datetime
    present_seconds: float
    away_seconds: float
    break_seconds: float
    allowed_break_seconds: float
    paid_seconds: float
    unpaid_break_seconds: float


class FrameIn(BaseModel):
    sequence_no: int
    image_base64: str


class FrameOut(BaseModel):
    sequence_no: int
    presence: bool
    confidence: float
    server_timestamp: datetime
    present_seconds: float
    away_seconds: float
    break_seconds: float
    state: Literal["present", "away", "on_break"]
    # Bounding boxes from detector in format [x, y, w, h] relative to the decoded frame
    bboxes: Optional[List[List[int]]] = None
    # The width/height of the decoded frame the server used for detection
    frame_width: Optional[int] = None
    frame_height: Optional[int] = None
    # Face recognition fields
    recognized: Optional[bool] = None
    recognition_confidence: Optional[float] = None
    user_id: Optional[str] = None
    
    model_config = {
        "json_encoders": {
            datetime: lambda v: v.isoformat()
        }
    }


class BreakRequest(BaseModel):
    session_id: str
    action: Literal["start", "end"]
    allowed_break_seconds: Optional[float] = Field(default=0.0)


class BreakResponse(BaseModel):
    success: bool
    message: str
    break_seconds: float
    present_seconds: float
    away_seconds: float
    state: Literal["on_break", "present", "away"]


class ReportQuery(BaseModel):
    user_id: str
    date: Optional[str] = None  # "YYYY-MM-DD"


class UserDayReport(BaseModel):
    user_id: str
    date: str
    present_seconds: float
    away_seconds: float
    break_seconds: float
    allowed_break_seconds: float
    paid_seconds: float
    unpaid_break_seconds: float
    hours_worked: float
    wage: float


class ReportResponse(BaseModel):
    items: List[UserDayReport]
    total_users: int


class FaceRegistrationRequest(BaseModel):
    user_id: str
    images: List[str]  # base64 encoded images


class FaceRegistrationResponse(BaseModel):
    success: bool
    message: str