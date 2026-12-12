from beanie import Document, PydanticObjectId
from pydantic import Field
from datetime import datetime
from pymongo import IndexModel


class TripDraft(Document):
    """A trip the member started on New trip and stepped away from. `form` is the New
    trip form as the app keeps it; the other fields are for the Drafts list."""

    user_id: PydanticObjectId
    form: dict = {}
    name: str = ""
    destination: str = ""
    start_date: str = ""
    end_date: str = ""
    created_at: datetime = Field(default_factory=datetime.utcnow)
    updated_at: datetime = Field(default_factory=datetime.utcnow)

    class Settings:
        name = "trip_drafts"
        indexes = [IndexModel([("user_id", 1), ("updated_at", -1)])]
