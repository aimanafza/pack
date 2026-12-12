from datetime import datetime

from beanie import Document, PydanticObjectId
from pydantic import Field
from pymongo import IndexModel


class StudioTry(Document):
    """Studio shots made for one piece while it's being added, before it's saved. Caps
    regenerations per piece; the shot showing now is kept until it's saved or replaced."""

    user_id: PydanticObjectId
    session: str                 # one piece being added (the app makes one per photo chosen)
    tries: int = 0
    shot_public_id: str = ""     # the latest shot, in the member's temporary studio folder
    created_at: datetime = Field(default_factory=datetime.utcnow)

    class Settings:
        name = "studio_tries"
        indexes = [IndexModel([("user_id", 1), ("session", 1)], unique=True)]
