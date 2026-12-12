from beanie import init_beanie
from motor.motor_asyncio import AsyncIOMotorClient
from app.core.config import settings
from app.models.user import User
from app.models.item import WardrobeItem
from app.models.trip import Trip
from app.models.waitlist import WaitlistEntry
from app.models.daily import DailyLook
from app.models.look import Look
from app.models.purchase_analysis import PurchaseAnalysis
from app.models.weight_reference import WeightReference
from app.models.packing_reference import PackingReference
from app.models.trip_draft import TripDraft
from app.models.studio_try import StudioTry
from app.models.wishlist import WishlistItem, WishlistLook
from app.models.upload_usage import UploadUsage
from app.models.wardrobe_draft import WardrobeDraft
from app.models.shop import ShopClick, ShopGaps, ShopPicks


async def init_db():
    client = AsyncIOMotorClient(settings.MONGODB_URL)
    await init_beanie(
        database=client[settings.DATABASE_NAME],
        document_models=[User, WardrobeItem, Trip, WaitlistEntry, DailyLook, Look, PurchaseAnalysis, WeightReference, PackingReference, TripDraft, StudioTry, WishlistItem, WishlistLook, UploadUsage, WardrobeDraft, ShopGaps, ShopPicks, ShopClick],
    )
