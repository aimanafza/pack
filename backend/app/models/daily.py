from beanie import Document
from pydantic import BaseModel, Field
from datetime import datetime, date
from typing import List, Optional
from beanie import PydanticObjectId


class DailyOutfit(BaseModel):
    outfit_index: int
    item_ids: List[str] = []
    item_names: List[str] = []
    item_image_urls: List[str] = []
    claude_note: str = ""
    occasion_tags: List[str] = []
    edited: bool = False  # the member changed pieces by hand or through Tell PACK
    # Where the member placed each piece on the board, in % of the board:
    # {item_id: {"x", "y", "w", "h", "z"}}. Empty means PACK's own layout.
    board: dict = {}


class TweakMessage(BaseModel):
    """One line of the Tell PACK conversation about a day's look."""
    role: str  # "member" | "pack"
    text: str
    outfit_index: int = 0
    image_urls: List[str] = []
    at: datetime = Field(default_factory=datetime.utcnow)


class DailyStylingPrefs(BaseModel):
    notification_time: str = "07:30"
    notifications_enabled: bool = False
    calendar_connected: bool = False
    calendar_provider: Optional[str] = None
    # Kept from the member's last visit, so their look can be styled at their own midnight
    tz: str = ""
    tz_offset: Optional[int] = None    # minutes behind UTC, from the browser
    lat: Optional[float] = None
    lon: Optional[float] = None
    last_seen: Optional[datetime] = None
    prestyled_for: str = ""            # the local date already styled overnight


class StyleInsights(BaseModel):
    last_updated: Optional[datetime] = None
    underused_item_ids: List[str] = []
    skip_pattern_item_ids: List[str] = []
    occasion_preferences: dict = {}
    vibe_correlations: dict = {}
    wear_frequency: dict = {}


class WornHistoryEntry(BaseModel):
    date: str  # ISO date string "YYYY-MM-DD"
    look_id: str
    occasion: str
    vibe: Optional[str] = None
    item_ids: List[str] = []
    weather_summary: str = ""


class DailyLook(Document):
    user_id: PydanticObjectId
    date: str  # ISO date string "YYYY-MM-DD"
    occasion: str
    mood: Optional[str] = None
    vibe: Optional[str] = None
    weather_summary: str = ""
    location: str = ""  # city the weather came from, shown beside it on Plan
    calendar_events: List[str] = []  # the day's events the look was styled for, e.g. "09:00 Board meeting"
    generated_outfits: List[DailyOutfit] = []
    chosen_outfit_index: Optional[int] = None
    chosen_item_ids: List[str] = []
    tweak_chat: List[TweakMessage] = []
    status: str = "generated"  # "generated" | "chosen" | "skipped"
    created_at: datetime = Field(default_factory=datetime.utcnow)

    class Settings:
        name = "daily_looks"
