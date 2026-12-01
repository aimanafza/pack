"""Swap one of PACK's secrets for a new one, safely.

Run from the backend folder:  ./venv/bin/python scripts/rotate_key.py NAME

NAME is one of: ANTHROPIC_API_KEY, FAL_API_KEY, CLOUDINARY, RESEND_API_KEY,
GROQ_API_KEY, JWT_SECRET, WAITLIST_ADMIN_SECRET.

Keys are typed hidden and checked with the provider before anything changes;
JWT_SECRET and WAITLIST_ADMIN_SECRET are generated here. backend/.env is updated
and the new value goes on the clipboard for Railway. Secrets are never printed.
"""

import getpass
import re
import secrets
import subprocess
import sys
from pathlib import Path

import httpx

ENV = Path(__file__).resolve().parent.parent / ".env"


def check_anthropic(key):
    r = httpx.get("https://api.anthropic.com/v1/models", headers={"x-api-key": key, "anthropic-version": "2023-06-01"}, timeout=20)
    return r.status_code == 200, r.status_code


def check_resend(key):
    r = httpx.get("https://api.resend.com/domains", headers={"Authorization": f"Bearer {key}"}, timeout=20)
    # A sending-only key can't list domains (401 "restricted"), which still proves it's real
    ok = r.status_code == 200 or (r.status_code == 401 and "restricted" in r.text.lower())
    return ok, r.status_code


def check_groq(key):
    r = httpx.get("https://api.groq.com/openai/v1/models", headers={"Authorization": f"Bearer {key}"}, timeout=20)
    return r.status_code == 200, r.status_code


def check_fal(key):
    # Listing models needs a valid key (fake keys get 401) and costs nothing
    r = httpx.get("https://api.fal.ai/v1/models?limit=1", headers={"Authorization": f"Key {key}"}, timeout=20)
    return r.status_code == 200, r.status_code


def check_cloudinary(cloud_name, api_key, api_secret):
    r = httpx.get(f"https://api.cloudinary.com/v1_1/{cloud_name}/ping", auth=(api_key, api_secret), timeout=20)
    return r.status_code == 200, r.status_code


CHECKS = {
    "ANTHROPIC_API_KEY": check_anthropic,
    "RESEND_API_KEY": check_resend,
    "GROQ_API_KEY": check_groq,
    "FAL_API_KEY": check_fal,
}
GENERATED = ("JWT_SECRET", "WAITLIST_ADMIN_SECRET")


def set_env(text, name, value):
    line = f"{name}={value}"
    if re.search(rf"^{name}=.*$", text, re.M):
        return re.sub(rf"^{name}=.*$", lambda _: line, text, flags=re.M)
    return text.rstrip("\n") + f"\n{line}\n"


def to_clipboard(value):
    subprocess.run("pbcopy", input=value.encode(), check=True)


def main():
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    name = sys.argv[1].strip().upper()
    text = ENV.read_text()

    if name in GENERATED:
        value = secrets.token_hex(32)
        ENV.write_text(set_env(text, name, value))
        to_clipboard(value)
        print(f"Done. A new {name} is in backend/.env and on your clipboard: paste it into Railway.")
        return

    if name == "CLOUDINARY":
        cloud = (re.search(r"^CLOUDINARY_CLOUD_NAME=(.+)$", text, re.M) or [None, ""])[1].strip()
        api_key = getpass.getpass("New Cloudinary API Key (hidden): ").strip()
        api_secret = getpass.getpass("New Cloudinary API Secret (hidden): ").strip()
        print("Checking with Cloudinary...")
        ok, status = check_cloudinary(cloud, api_key, api_secret)
        if not ok:
            sys.exit(f"Cloudinary didn't accept that pair (status {status}), so nothing was changed.")
        ENV.write_text(set_env(set_env(text, "CLOUDINARY_API_KEY", api_key), "CLOUDINARY_API_SECRET", api_secret))
        to_clipboard(api_key)
        print("Done. backend/.env has the new pair.")
        input("The API KEY is on your clipboard: paste it into Railway's CLOUDINARY_API_KEY, then press Enter here...")
        to_clipboard(api_secret)
        print("Now the API SECRET is on your clipboard: paste it into Railway's CLOUDINARY_API_SECRET.")
        return

    if name not in CHECKS:
        sys.exit(f"Unknown name {name}.\n{__doc__}")
    value = getpass.getpass(f"New {name} (hidden as you paste): ").strip()
    if not value:
        sys.exit("Nothing entered, so nothing was changed.")
    print("Checking it with the provider...")
    try:
        ok, status = CHECKS[name](value)
    except httpx.HTTPError as e:
        sys.exit(f"Couldn't reach the provider ({type(e).__name__}), so nothing was changed. Try again.")
    if not ok:
        sys.exit(f"The provider didn't accept that key (status {status}), so nothing was changed.")
    ENV.write_text(set_env(text, name, value))
    to_clipboard(value)
    print(f"Done. The new {name} works, it's in backend/.env, and it's on your clipboard: paste it into Railway.")


if __name__ == "__main__":
    main()
