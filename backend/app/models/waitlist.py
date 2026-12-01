from typing import Annotated

from beanie import Document, Indexed
from pydantic import Field
from datetime import datetime
from typing import Optional


class WaitlistEntry(Document):
    # Stored trimmed and lowercase, one entry per email (the index enforces it)
    email: Annotated[str, Indexed(unique=True)]
    status: str = "pending"
    created_at: datetime = Field(default_factory=datetime.utcnow)
    invite_token: Optional[str] = None
    invite_token_expires: Optional[datetime] = None
    token_used: bool = False

    class Settings:
        name = "waitlist"
