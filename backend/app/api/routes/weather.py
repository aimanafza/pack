from datetime import date
from typing import Optional

from fastapi import APIRouter
from app.services.weather_service import get_current_weather, get_forecast, get_weather_summary

router = APIRouter()


@router.get("/current")
async def current_weather(lat: float, lon: float):
    weather = await get_current_weather(lat, lon)
    return {
        "success": True,
        "data": {**weather, "summary": get_weather_summary(weather)},
        "message": "",
    }


@router.get("/forecast")
async def forecast(lat: float, lon: float, until: Optional[str] = None):
    """Daily highs, lows and conditions for the days ahead, for the Plan calendar.
    `until` (YYYY-MM-DD) adds typical weather for days past the 16-day forecast."""
    try:
        last = date.fromisoformat(until) if until else None
    except ValueError:
        last = None
    return {"success": True, "data": await get_forecast(lat, lon, last), "message": ""}
