import httpx
from datetime import date, timedelta
from typing import Optional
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


async def _open_meteo(lat: float, lon: float, forecast_days: int = 7) -> dict:
    params = {
        "latitude": lat, "longitude": lon, "timezone": "auto", "forecast_days": forecast_days,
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


# How far ahead the Plan calendar can ask for weather
WEATHER_AHEAD_DAYS = 180


async def get_forecast(lat: float, lon: float, until: Optional[date] = None) -> dict:
    """One entry per local date from today:
    {"city": str, "days": [{"date", "high_c", "low_c", "condition", "rain_chance", "source"}]}.
    The forecast covers the next 16 days ("forecast"); with `until`, later days get the
    same date last year ("typical"). Days that can't be fetched are left out, so
    nothing made up is shown."""
    city, days = "", []
    try:
        data = await _open_meteo(lat, lon, FORECAST_DAYS)
        city = data.get("city", "")
        daily = data["daily"]
        days = [{
            "date": daily["time"][i],
            "high_c": round(daily["temperature_2m_max"][i]),
            "low_c": round(daily["temperature_2m_min"][i]),
            "condition": _condition(daily["weather_code"][i]),
            "rain_chance": round(daily["precipitation_probability_max"][i] or 0),
            "source": "forecast",
        } for i in range(len(daily["time"])) if daily["temperature_2m_max"][i] is not None]
    except Exception:
        pass

    if until:
        until = min(until, date.today() + timedelta(days=WEATHER_AHEAD_DAYS))
        # Every day up to `until` the forecast didn't fill (past its 16 days, or a day it
        # left empty) gets the typical weather for that date
        have = {d["date"] for d in days}
        missing = [d for d in _days(date.today(), until) if d.isoformat() not in have]
        async with httpx.AsyncClient() as client:
            typical = await _typical_days(client, lat, lon, missing)
        days += [d for d in typical.values() if d.get("high_c") is not None]
        days.sort(key=lambda d: d["date"])
    return {"city": city, "days": days}


async def city_for(lat: float, lon: float) -> str:
    """The city or town at a point, for labels. Empty when it can't be found."""
    async with httpx.AsyncClient() as client:
        return await _city(client, lat, lon)


# ── Trips: the place, and the weather for each day of the trip ─────────────────
# Open-Meteo's place search and forecasts (no key). Only the destination's name and
# coordinates are sent; nothing about the member.

GEOCODING = "https://geocoding-api.open-meteo.com/v1/search"
ARCHIVE = "https://archive-api.open-meteo.com/v1/archive"
# Open-Meteo forecasts up to 16 days ahead; past that, the same dates last year stand in
FORECAST_DAYS = 16


async def find_place(name: str) -> Optional[dict]:
    """The best match for a place name: {"name", "country", "latitude", "longitude"},
    or None when nothing matches. Cities beat regions or same-named small towns."""
    query = (name or "").split(",")[0].strip()
    if not query:
        return None
    try:
        async with httpx.AsyncClient() as client:
            r = await client.get(GEOCODING, params={"name": query, "count": 5, "language": "en"}, timeout=6.0)
            results = r.json().get("results") or []
    except Exception:
        return None
    if not results:
        return None
    # If they named a country ("Lisbon, Portugal"), prefer a match in it
    wanted_country = name.split(",")[1].strip().lower() if "," in name else ""
    if wanted_country:
        in_country = [p for p in results if wanted_country in (p.get("country") or "").lower()]
        results = in_country or results
    best = max(results, key=lambda p: (p.get("population") or 0))
    return {
        "name": best.get("name", ""),
        "country": best.get("country", ""),
        "latitude": best["latitude"],
        "longitude": best["longitude"],
    }


def _days(start: date, end: date) -> list:
    return [start + timedelta(days=i) for i in range((end - start).days + 1)]


async def trip_forecast(lat: float, lon: float, start: date, end: date) -> list:
    """One entry per trip day: {"date", "high_c", "low_c", "condition", "rain_chance", "source"}.
    Days within the forecast window get the forecast; later days get the same dates
    last year, marked "typical". Days that can't be fetched are left out."""
    today = date.today()
    last_forecast_day = today + timedelta(days=FORECAST_DAYS - 1)
    trip_days = [d for d in _days(start, end) if d >= today]
    if not trip_days:
        return []
    by_date: dict = {}

    async with httpx.AsyncClient() as client:
        near = [d for d in trip_days if d <= last_forecast_day]
        if near:
            try:
                r = await client.get(OPEN_METEO, params={
                    "latitude": lat, "longitude": lon, "timezone": "auto",
                    "start_date": near[0].isoformat(), "end_date": near[-1].isoformat(),
                    "daily": "temperature_2m_max,temperature_2m_min,weather_code,precipitation_probability_max",
                }, timeout=8.0)
                daily = r.json()["daily"]
                for i, day in enumerate(daily["time"]):
                    by_date[day] = {
                        "date": day,
                        "high_c": _round(daily["temperature_2m_max"][i]),
                        "low_c": _round(daily["temperature_2m_min"][i]),
                        "condition": _condition(daily["weather_code"][i]),
                        "rain_chance": _round(daily["precipitation_probability_max"][i]),
                        "source": "forecast",
                    }
            except Exception:
                pass

        far = [d for d in trip_days if d > last_forecast_day]
        by_date.update(await _typical_days(client, lat, lon, far))

    return [by_date[d.isoformat()] for d in trip_days if d.isoformat() in by_date]


async def _typical_days(client: httpx.AsyncClient, lat: float, lon: float, far: list) -> dict:
    """The same dates last year, marked "typical", keyed by ISO date. Empty on failure."""
    by_date: dict = {}
    if far:
        try:
            year_back = [_a_year_before(d) for d in far]
            r = await client.get(ARCHIVE, params={
                "latitude": lat, "longitude": lon, "timezone": "auto",
                "start_date": year_back[0].isoformat(), "end_date": year_back[-1].isoformat(),
                "daily": "temperature_2m_max,temperature_2m_min,weather_code,precipitation_sum",
            }, timeout=8.0)
            daily = r.json()["daily"]
            past = {daily["time"][i]: i for i in range(len(daily["time"]))}
            for d, back in zip(far, year_back):
                i = past.get(back.isoformat())
                if i is None:
                    continue
                rain_mm = daily["precipitation_sum"][i] or 0
                by_date[d.isoformat()] = {
                    "date": d.isoformat(),
                    "high_c": _round(daily["temperature_2m_max"][i]),
                    "low_c": _round(daily["temperature_2m_min"][i]),
                    "condition": _condition(daily["weather_code"][i]),
                    # A rough stand-in: a wet day last year means rain is likely
                    "rain_chance": 70 if rain_mm >= 1 else 15,
                    "source": "typical",
                }
        except Exception:
            pass
    return by_date


def _a_year_before(d: date) -> date:
    try:
        return d.replace(year=d.year - 1)
    except ValueError:  # 29 February
        return d.replace(year=d.year - 1, day=28)


def _round(value):
    return round(value) if isinstance(value, (int, float)) else None


def forecast_lines(days: list) -> str:
    """The trip's weather for the stylist, one line per day."""
    lines = []
    for day in days:
        d = day["date"] if isinstance(day, dict) else day.date
        get = (lambda k: day.get(k)) if isinstance(day, dict) else (lambda k: getattr(day, k))
        when = d if isinstance(d, str) else d.isoformat()
        rain = f", {round(get('rain_chance'))}% chance of rain or snow" if get("rain_chance") is not None else ""
        kind = " (typical for this date, not a forecast)" if get("source") == "typical" else ""
        high = round(get("high_c")) if get("high_c") is not None else "?"
        low = round(get("low_c")) if get("low_c") is not None else "?"
        lines.append(f"- {when}: high {high}°C, low {low}°C, {get('condition')}{rain}{kind}")
    return "\n".join(lines)
