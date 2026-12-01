"""Swap PACK's database login for a new Atlas user, safely.

Run from the backend folder:  ./venv/bin/python scripts/rotate_db_link.py

Asks for the new password without showing it, builds the connection link from the
current one (same cluster, same options), checks the new login can read and write
pack_db, then updates backend/.env and copies the link to the clipboard for Railway.
The password is never printed.
"""

import getpass
import re
import subprocess
import sys
from pathlib import Path
from urllib.parse import quote

from pymongo import MongoClient

ENV = Path(__file__).resolve().parent.parent / ".env"


def main():
    text = ENV.read_text()
    match = re.search(r"^MONGODB_URL=mongodb\+srv://[^:]+:[^@]*@(.+)$", text, re.M)
    if not match:
        sys.exit("Couldn't find MONGODB_URL in backend/.env. Nothing was changed.")
    host_and_options = match.group(1).strip()
    db_name = (re.search(r"^DATABASE_NAME=(.+)$", text, re.M) or [None, "pack_db"])[1].strip()

    username = input("New database username [pack-api]: ").strip() or "pack-api"
    password = getpass.getpass("New database password (hidden as you type): ").strip()
    if not password:
        sys.exit("No password entered. Nothing was changed.")

    link = f"mongodb+srv://{quote(username, safe='')}:{quote(password, safe='')}@{host_and_options}"

    print("Checking the new login works...")
    try:
        client = MongoClient(link, serverSelectionTimeoutMS=20000)
        db = client[db_name]
        db.command("ping")
        db["users"].find_one({}, {"_id": 1})                   # can read
        db["_rotation_check"].insert_one({"ok": True})         # can write
        db["_rotation_check"].drop()
    except Exception as e:
        reason = str(e).splitlines()[0][:200]
        sys.exit(f"The new login didn't work, so nothing was changed.\nReason: {reason}")

    ENV.write_text(text.replace(match.group(0), f"MONGODB_URL={link}"))
    subprocess.run("pbcopy", input=link.encode(), check=True)
    print(f"Done. The new login reads and writes {db_name}.")
    print("- backend/.env now uses it")
    print("- the full link is on your clipboard: paste it into Railway's MONGODB_URL")


if __name__ == "__main__":
    main()
