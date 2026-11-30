#!/usr/bin/env python3
"""Independent public-stock freshness guard for MiniZoo Valby.

Only reports whether a GitHub Actions workflow should start. Never guesses or
changes inventory, and refuses to scan outside the approved local hours.
"""
from __future__ import annotations

import datetime as dt
import json
import os
from pathlib import Path
from zoneinfo import ZoneInfo

ROOT = Path(__file__).resolve().parent
DENMARK = ZoneInfo("Europe/Copenhagen")
FILES = (
    ("jakker", ROOT / "valby-hourly-stock.json"),
    ("halsbånd", ROOT / "valby-collar-stock.json"),
)
FRESH_SECONDS = 55 * 60
ALERT_SECONDS = 130 * 60


def scan_age(path: Path, now: dt.datetime) -> float:
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
        stamp = dt.datetime.fromisoformat(data["scannedAt"].replace("Z", "+00:00"))
        if stamp.tzinfo is None or data.get("complete") is not True:
            return float("inf")
        age = (now - stamp.astimezone(dt.timezone.utc)).total_seconds()
        return age if age >= 0 else float("inf")
    except (OSError, ValueError, TypeError, KeyError, AttributeError):
        return float("inf")


def in_window(local: dt.datetime) -> bool:
    # First main scan 10:17; last 18:17 weekdays / 15:17 weekends.
    # A backup may start until 18:29 / 15:29 after a missed main scan.
    if local.hour < 10 or (local.hour == 10 and local.minute < 17):
        return False
    last = 18 if local.weekday() < 5 else 15
    return local.hour < last or (local.hour == last and local.minute <= 29)


def decide(now: dt.datetime, ages: list[float]) -> dict[str, bool]:
    local = now.astimezone(DENMARK)
    allowed = in_window(local)
    oldest = max(ages, default=float("inf"))
    trigger = allowed and oldest >= FRESH_SECONDS
    # Avoid a noisy alarm first thing in the morning. Alert after the first
    # morning scan had a reasonable opportunity to finish.
    morning_ready = local.hour >= 12
    alert = allowed and morning_ready and oldest >= ALERT_SECONDS
    recovered = allowed and oldest < FRESH_SECONDS
    return {"trigger": trigger, "alert": alert, "recovered": recovered}


def main():
    now = dt.datetime.now(dt.timezone.utc)
    local = now.astimezone(DENMARK)
    ages = [scan_age(path, now) for _, path in FILES]
    decision = decide(now, ages)
    for (name, _), age in zip(FILES, ages):
        print(f"{name}: {'mangler eller delvis' if age == float('inf') else f'{age / 60:.0f} min gammel'}")
    print(f"Dansk dato og tid: {local:%d-%m-%Y %H:%M}; beslutning: {decision}")
    for env in ("GITHUB_OUTPUT", "GITHUB_STEP_SUMMARY"):
        file = os.environ.get(env)
        if not file:
            continue
        with open(file, "a", encoding="utf-8") as output:
            if env == "GITHUB_OUTPUT":
                for key, val in decision.items():
                    output.write(f"{key}={'true' if val else 'false'}\n")
            else:
                output.write(f"### Valby-lager, {local:%d-%m-%Y kl. %H:%M}\n")
                for (name, _), age in zip(FILES, ages):
                    output.write(f"- {name}: {'mangler/delvis' if age == float('inf') else f'{age / 60:.0f} min siden'}\n")
                output.write(f"- Reservekørsel nødvendig: {decision['trigger']}\n")


if __name__ == "__main__":
    main()
