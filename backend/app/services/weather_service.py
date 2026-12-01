import httpx
from app.core.config import settings


async def _openweather_current(lat: float, lon: float) -> dict:
    url = "https://api.openweathermap.org/data/2.5/weather"
    params = {
        "lat": lat,
        "lon": lon,
        "appid": settings.OPENWEATHER_API_KEY,
        "units": "metric",
    }
    try:
        async with httpx.AsyncClient() as client:
            response = await client.get(url, params=params, timeout=5.0)
            data = response.json()
        return {
            "temp_c": round(data["main"]["temp"]),
            "feels_like_c": round(data["main"]["feels_like"]),
            "condition": data["weather"][0]["description"].capitalize(),
            "rain_chance": round(data.get("clouds", {}).get("all", 0)),
            "icon": data["weather"][0]["icon"],
            "city": data.get("name", ""),
            "ok": True,
        }
    except Exception:
        return {
            "temp_c": 20,
            "feels_like_c": 20,
            "condition": "Clear",
            "rain_chance": 0,
            "icon": "01d",
            "city": "",
            "ok": False,  # stand-in values; callers that show weather to people should skip them
        }


def get_weather_summary(weather: dict) -> str:
    city = f" · {weather['city']}" if weather.get("city") else ""
    return f"{weather['temp_c']}°C · {weather['condition']}{city}"


# ── Open-Meteo (no API key) with OpenStreetMap for the city name ────────────────
# Used for the week forecast always, and for current weather when no OpenWeather key
# is set. Coordinates go to both services; nothing else about the member does.

OPEN_METEO = "https://api.open-meteo.com/v1/forecast"
NOMINATIM = "https://nominatim.openstreetmap.org/reverse"

# WMO weather codes, in PACK's words
_WMO = {
    0: "Clear", 1: "Mostly clear", 2: "Partly cloudy", 3: "Cloudy", 45: "Fog", 48: "Fog",
    51: "Light drizzle", 53: "Drizzle", 55: "Heavy drizzle", 56: "Freezing drizzle", 57: "Freezing drizzle",
    61: "Light rain", 63: "Rain", 65: "Heavy rain", 66: "Freezing rain", 67: "Freezing rain",
    71: "Light snow", 73: "Snow", 75: "Heavy snow", 77: "Snow grains",
    80: "Showers", 81: "Showers", 82: "Heavy showers", 85: "Snow showers", 86: "Snow showers",
    95: "Thunderstorms", 96: "Thunderstorms", 99: "Thunderstorms",
}


def _condition(code) -> str:
    return _WMO.get(int(code), "Mixed") if code is not None else "Mixed"


async def _city(client: httpx.AsyncClient, lat: float, lon: float) -> str:
    try:
        r = await client.get(NOMINATIM, params={"lat": lat, "lon": lon, "format": "json", "zoom": 10},
                             headers={"User-Agent": "PACK-weather/1.0"}, timeout=5.0)
        address = r.json().get("address", {})
        return address.get("city") or address.get("town") or address.get("village") or address.get("county") or ""
    except Exception:
        return ""


async def _open_meteo(lat: float, lon: float) -> dict:
    params = {
        "latitude": lat, "longitude": lon, "timezone": "auto", "forecast_days": 7,
        "current": "temperature_2m,apparent_temperature,weather_code,precipitation_probability",
        "daily": "temperature_2m_max,temperature_2m_min,weather_code,precipitation_probability_max",
    }
    async with httpx.AsyncClient() as client:
        r = await client.get(OPEN_METEO, params=params, timeout=6.0)
        r.raise_for_status()
        data = r.json()
        data["city"] = await _city(client, lat, lon)
    return data


async def get_current_weather(lat: float, lon: float) -> dict:
    """Right-now conditions. OpenWeather when its key is set, otherwise Open-Meteo.
    `ok` is False when neither answered, so callers don't show stand-in numbers."""
    if settings.OPENWEATHER_API_KEY:
        weather = await _openweather_current(lat, lon)
        if weather.get("ok"):
            return weather
    try:
        data = await _open_meteo(lat, lon)
        now = data["current"]
        return {
            "temp_c": round(now["temperature_2m"]),
            "feels_like_c": round(now["apparent_temperature"]),
            "condition": _condition(now.get("weather_code")),
            "rain_chance": round(now.get("precipitation_probability") or 0),
            "icon": "",
            "city": data.get("city", ""),
            "ok": True,
        }
    except Exception:
        return {"temp_c": 20, "feels_like_c": 20, "condition": "Clear", "rain_chance": 0,
                "icon": "01d", "city": "", "ok": False}


async def get_forecast(lat: float, lon: float) -> dict:
    """Seven days ahead, one entry per local date:
    {"city": str, "days": [{"date", "high_c", "low_c", "condition", "rain_chance"}]}.
    Returns no days when the forecast can't be fetched, so nothing made up is shown."""
    try:
        data = await _open_meteo(lat, lon)
        daily = data["daily"]
        days = [{
            "date": daily["time"][i],
            "high_c": round(daily["temperature_2m_max"][i]),
            "low_c": round(daily["temperature_2m_min"][i]),
            "condition": _condition(daily["weather_code"][i]),
            "rain_chance": round(daily["precipitation_probability_max"][i] or 0),
        } for i in range(len(daily["time"]))]
        return {"city": data.get("city", ""), "days": days}
    except Exception:
        return {"city": "", "days": []}


async def city_for(lat: float, lon: float) -> str:
    """The city or town at a point, for labels. Empty when it can't be found."""
    async with httpx.AsyncClient() as client:
        return await _city(client, lat, lon)
