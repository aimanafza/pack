import asyncio
import logging
import cloudinary
import cloudinary.uploader
from app.core.config import settings

logger = logging.getLogger(__name__)

# The Cloudinary SDK is synchronous. Every call below runs in a worker thread
# (asyncio.to_thread) so an upload never makes the whole server wait.
cloudinary.config(
    cloud_name=settings.CLOUDINARY_CLOUD_NAME,
    api_key=settings.CLOUDINARY_API_KEY,
    api_secret=settings.CLOUDINARY_API_SECRET,
)


async def upload_wardrobe_item(file, user_id: str) -> dict:
    """Upload a wardrobe item to Cloudinary with its background removed.

    `file` can be raw bytes or a URL string. When a URL is given the image is
    downloaded first so we always upload bytes; Cloudinary won't re-fetch its own
    hosted URLs during re-uploads from the AI-autofill flow.

    Removal runs as the image is stored (Cloudinary's `background_removal` effect),
    saved as PNG so the transparency survives. If removal fails (add-on disabled or
    out of quota) the original is saved so the upload still succeeds, and the
    failure is logged as an error so it can't go unnoticed again.
    """
    import httpx

    if isinstance(file, str):
        try:
            # Shops often turn away requests that don't look like a browser
            headers = {"User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36"}
            async with httpx.AsyncClient(timeout=30, follow_redirects=True, headers=headers) as http:
                r = await http.get(file)
                r.raise_for_status()
                file = r.content
        except Exception:
            # Some shops refuse our download; Cloudinary can usually fetch those itself.
            # Its own URLs are the exception, so those still have to fail here.
            if "res.cloudinary.com" in file:
                raise

    folder = f"pack/wardrobe/{user_id}"
    # A full-size phone photo cut out as PNG comes to 15 to 20 MB, over Cloudinary's 10 MB
    # file limit, and removal then fails. 2000px on the long side stays well under it.
    fit = {"width": 2000, "height": 2000, "crop": "limit"}
    # Removal now and then fails when several pieces are saved at once and works on a
    # second try, so it gets three tries before the original photo is kept
    for attempt in range(3):
        try:
            result = await asyncio.to_thread(cloudinary.uploader.upload,
                file,
                folder=folder,
                resource_type="image",
                transformation=[fit, {"effect": "background_removal"}],
                format="png",
            )
            return {"url": result["secure_url"], "public_id": result["public_id"], "background_removed": True}
        except Exception as e:
            if attempt < 2:
                logger.warning(f"Background removal try {attempt + 1} failed for user {user_id}, trying again: {e}")
                await asyncio.sleep(2 * (attempt + 1))
            else:
                logger.error(f"Background removal failed for user {user_id}, saving the original photo: {e}")

    result = await asyncio.to_thread(cloudinary.uploader.upload, file, folder=folder, resource_type="image",
                                     transformation=[fit])
    return {"url": result["secure_url"], "public_id": result["public_id"], "background_removed": False}


async def delete_wardrobe_item(public_id: str) -> None:
    await asyncio.to_thread(cloudinary.uploader.destroy, public_id)


async def upload_inspiration_image(file, user_id: str, trip_id: str) -> dict:
    result = await asyncio.to_thread(cloudinary.uploader.upload,
        file,
        folder=f"pack/inspiration/{user_id}/{trip_id}",
        transformation=[
            {"quality": "auto"},
            {"fetch_format": "auto"},
        ],
    )
    return {
        "url": result["secure_url"],
        "public_id": result["public_id"],
    }


async def delete_inspiration_image(public_id: str) -> None:
    await asyncio.to_thread(cloudinary.uploader.destroy, public_id)


async def upload_avatar_permanent(url: str, user_id: str) -> dict:
    """Download a fal.ai URL and upload to Cloudinary for permanent storage."""
    import httpx
    async with httpx.AsyncClient() as http:
        r = await http.get(url)
        image_data = r.content
    result = await asyncio.to_thread(cloudinary.uploader.upload,
        image_data,
        folder="pack/avatars",
        public_id=f"avatar_{user_id}",
        overwrite=True,
        transformation=[
            {"quality": "auto"},
            {"fetch_format": "auto"},
        ],
    )
    return {
        "url": result["secure_url"],
        "public_id": result["public_id"],
    }


async def upload_avatar_ref(file, user_id: str, slot: str) -> dict:
    result = await asyncio.to_thread(cloudinary.uploader.upload,
        file,
        folder=f"pack/avatar_refs/{user_id}",
        public_id=f"{slot}_{user_id}",
        overwrite=True,
        transformation=[
            {"quality": "auto"},
            {"fetch_format": "auto"},
        ],
    )
    return {
        "url": result["secure_url"],
        "public_id": result["public_id"],
    }


async def upload_carpet_image(url: str, user_id: str) -> dict:
    """Download a fal.ai carpet URL and upload to Cloudinary for permanent storage."""
    import httpx
    async with httpx.AsyncClient() as http:
        r = await http.get(url)
        image_data = r.content
    result = await asyncio.to_thread(cloudinary.uploader.upload,
        image_data,
        folder="pack/carpets",
        public_id=f"carpet_{user_id}",
        overwrite=True,
        transformation=[
            {"quality": "auto"},
            {"fetch_format": "auto"},
        ],
    )
    return {
        "url": result["secure_url"],
        "public_id": result["public_id"],
    }


async def upload_profile_picture(file, user_id: str) -> dict:
    result = await asyncio.to_thread(cloudinary.uploader.upload,
        file,
        folder="pack/profile_pictures",
        public_id=f"user_{user_id}",
        overwrite=True,
        invalidate=True,
        transformation=[
            # Already cropped to a square in the app; this only sizes it
            {"width": 400, "height": 400, "crop": "fill", "gravity": "center"},
            {"quality": "auto"},
            {"fetch_format": "auto"},
        ],
    )
    return {
        "url": result["secure_url"],
        "public_id": result["public_id"],
    }


def face_crop_url(url: str) -> str:
    """A square, face-centred version of a Cloudinary photo, for a profile picture."""
    marker = "/image/upload/"
    if marker not in url:
        return url
    head, tail = url.split(marker, 1)
    return f"{head}{marker}c_thumb,g_face,w_400,h_400,z_0.7/q_auto,f_auto/{tail}"


async def upload_studio_preview(url: str, user_id: str) -> dict:
    """A studio shot made while a piece is being added, kept until the piece is saved
    (then it's stored properly, background removed) or replaced by a regeneration."""
    import httpx
    async with httpx.AsyncClient(timeout=30.0) as client:
        r = await client.get(url)
        r.raise_for_status()
    result = await asyncio.to_thread(
        cloudinary.uploader.upload,
        r.content,
        folder=f"pack/studio_tmp/{user_id}",
        resource_type="image",
    )
    return {"url": result["secure_url"], "public_id": result["public_id"]}


async def upload_draft_photo(file, user_id: str) -> dict:
    """A bulk-upload photo waiting for review: a plain upload (no background removal,
    so it costs no transformations). It's deleted once the item is saved or discarded."""
    result = await asyncio.to_thread(
        cloudinary.uploader.upload,
        file,
        folder=f"pack/drafts/{user_id}",
        resource_type="image",
    )
    return {"url": result["secure_url"], "public_id": result["public_id"]}
