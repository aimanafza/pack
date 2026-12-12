import asyncio
import logging

import httpx
from fastapi import APIRouter, Depends, HTTPException, UploadFile, File
from fastapi.responses import Response
from pydantic import BaseModel, Field
from app.models.user import User
from app.api.deps import get_current_user
import cloudinary.uploader
from app.core.config import settings
import cloudinary

router = APIRouter()

cloudinary.config(
    cloud_name=settings.CLOUDINARY_CLOUD_NAME,
    api_key=settings.CLOUDINARY_API_KEY,
    api_secret=settings.CLOUDINARY_API_SECRET,
)


# iPhone photos (HEIC) can't be shown or read by most browsers, nor sent to the stylist.
# The app sends them here first and gets a JPEG back, so every upload after that is ordinary.
HEIC_MAX_BYTES = 25 * 1024 * 1024


@router.post("/convert-heic")
async def convert_heic(
    image: UploadFile = File(...),
    current_user: User = Depends(get_current_user),
):
    data = await image.read()
    if not data:
        raise HTTPException(status_code=400, detail="That photo is empty. Choose it again.")
    if len(data) > HEIC_MAX_BYTES:
        raise HTTPException(status_code=413, detail="That photo is over 25 MB. Choose a smaller one.")
    public_id = None
    try:
        result = await asyncio.to_thread(
            cloudinary.uploader.upload, data,
            folder=f"pack/heic_tmp/{current_user.id}", format="jpg",
            transformation=[{"width": 3000, "height": 3000, "crop": "limit"}, {"quality": 90}],
        )
        public_id = result["public_id"]
        async with httpx.AsyncClient(timeout=30.0) as client:
            r = await client.get(result["secure_url"])
            r.raise_for_status()
            jpeg = r.content
    except Exception as e:
        logging.getLogger(__name__).warning("HEIC conversion failed: %s", e)
        raise HTTPException(status_code=422, detail="PACK couldn't open that photo. Try exporting it as a JPEG.")
    finally:
        if public_id:
            # Only the converted copy goes back; the stored one isn't needed
            try:
                await asyncio.to_thread(cloudinary.uploader.destroy, public_id, invalidate=True)
            except Exception:
                pass
    return Response(content=jpeg, media_type="image/jpeg")


@router.post("/image")
async def upload_image(
    image: UploadFile = File(...),
    current_user: User = Depends(get_current_user),
):
    """Upload an image to Cloudinary (inspiration images, etc.) and return the URL."""
    image_data = await image.read()
    result = await asyncio.to_thread(cloudinary.uploader.upload,
        image_data,
        folder=f"pack/inspiration/{current_user.id}",
        transformation=[
            {"quality": "auto"},
            {"fetch_format": "auto"},
        ],
    )
    return {
        "success": True,
        "data": {
            "url": result["secure_url"],
            "public_id": result["public_id"],
        },
    }


class ImageLinkBody(BaseModel):
    url: str = Field(min_length=8, max_length=2000)


@router.post("/image-from-link")
async def image_from_link(body: ImageLinkBody, current_user: User = Depends(get_current_user)):
    """An image address copied from Pinterest or any site ("Copy image address"), sent back
    as a JPEG so it joins the trip like a chosen photo. Cloudinary does the fetching, so
    PACK's own server never requests the address it was given."""
    url = body.url.strip()
    if not url.lower().startswith(("https://", "http://")):
        raise HTTPException(status_code=400, detail="Paste an image address that starts with https://")
    public_id = None
    try:
        result = await asyncio.to_thread(
            cloudinary.uploader.upload, url,
            folder=f"pack/link_tmp/{current_user.id}", format="jpg", resource_type="image",
            transformation=[{"width": 2000, "height": 2000, "crop": "limit"}, {"quality": 90}],
        )
        public_id = result["public_id"]
        async with httpx.AsyncClient(timeout=30.0) as client:
            r = await client.get(result["secure_url"])
            r.raise_for_status()
            jpeg = r.content
    except Exception as e:
        logging.getLogger(__name__).info("Image link failed: %s", e)
        raise HTTPException(
            status_code=422,
            detail="That link isn't an image PACK can open. Right-click the picture, choose Copy image address, and paste that.",
        )
    finally:
        if public_id:
            try:
                await asyncio.to_thread(cloudinary.uploader.destroy, public_id, invalidate=True)
            except Exception:
                pass
    return Response(content=jpeg, media_type="image/jpeg")
