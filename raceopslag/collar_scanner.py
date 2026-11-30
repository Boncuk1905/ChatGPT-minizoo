#!/usr/bin/env python3
"""Public MiniZoo dog-collar size catalog + separate Valby inventory snapshot.

Collar fit is derived ONLY from explicitly published adjustable cm intervals.
A nominal collar length (e.g. "str. 45") is never treated as neck circumference.
No admin credentials or inventory writes.
"""
from __future__ import annotations

import concurrent.futures
import datetime as dt
import json
import re
import sys
import time
from pathlib import Path
from urllib.parse import urlsplit

from valby_hourly_scanner import BASE, WORKERS, get_soup, is_product, now_iso, date_age, text, valid_url, value_for, stock_from, load_json, save_json, public_product_price

HERE = Path(__file__).resolve().parent
CATEGORY_PATHS = (
    "/Hunde/Hundehalsbaand-med-stil---Komfort-og-sikkerhed-til-din-hund",
    "/Hvalp---alt-til-hvalpe/Hvalpehalsbaand---bloede-og-sikre-halsbaand-med-perfekt-pasform-til-din-hvalp",
)
CATEGORY_URLS = [BASE + path for path in CATEGORY_PATHS]
CATALOG = HERE / "collar-url-catalog.json"
FIT_OUTPUT = HERE / "collar-products.json"
STOCK_OUTPUT = HERE / "valby-collar-stock.json"
MAX_LISTINGS = 95
MAX_PRODUCTS = 2000
CATALOG_MAX_AGE = 23 * 3600


def collar_category_links(soup, base):
    products, pages = set(), set()
    roots = tuple(p.lower() for p in CATEGORY_PATHS)
    current = urlsplit(base)
    scope = soup.select_one("main") or soup.select_one("#main") or soup
    for anchor in scope.select("a[href]"):
        u = valid_url(anchor.get("href"), base)
        if not u:
            continue
        p = urlsplit(u)
        low = p.path.lower()
        if is_product(u):
            products.add(u)
        elif (
            (low in roots and p.query.startswith("side="))
            or (low == current.path.lower() and p.query.startswith("side="))
            or any(low.startswith(root + "/") for root in roots)
        ) and not low.endswith((".jpg", ".jpeg", ".png", ".webp", ".svg", ".pdf")):
            if u != base:
                pages.add(u)
    return products, pages


def discover(previous):
    pending = list(CATEGORY_URLS)
    seen, urls, errors = set(), set(), []
    while pending and len(seen) < MAX_LISTINGS:
        page = pending.pop(0)
        if page in seen:
            continue
        seen.add(page)
        try:
            products, links = collar_category_links(get_soup(page), page)
            urls.update(products)
            for u in sorted(links):
                if u not in seen and u not in pending:
                    pending.append(u)
        except Exception as exc:
            errors.append(f"{page}: {type(exc).__name__}")
        if len(urls) > MAX_PRODUCTS:
            raise RuntimeError("Collar discovery exceeded safe maximum")
    complete = not pending and not errors
    if not urls:
        if previous.get("urls"):
            print("Collar category discovery unavailable; using older URL catalog", file=sys.stderr)
            return previous, False
        # Brug kun tidligere registrerede produkt-URL'er som reservekandidater.
        # Der indlæses stadig produktets LIVE dimensioner og lager; en seed-liste
        # bruges aldrig som bevis på aktuel pasform eller lagerstatus.
        seed = load_json(FIT_OUTPUT)
        candidates = sorted({
            u for row in seed.get("products", []) if isinstance(row, dict)
            if (u := valid_url(row.get("url"))) and is_product(u)
        })
        if candidates:
            print(f"Collar categories unavailable; rechecking {len(candidates)} known product URLs", file=sys.stderr)
            return {
                "schema": "mz-collar-url-catalog-v1", "roots": CATEGORY_URLS,
                "urls": candidates, "discoveredAt": None, "listings": len(seen),
                "discoveryComplete": False, "discoveryErrors": len(errors),
            }, False
        raise RuntimeError("No collar products discovered; refusing empty output")
    if not complete and previous.get("urls"):
        urls.update(u for u in previous["urls"] if valid_url(u) and is_product(u))
    result = {
        "schema": "mz-collar-url-catalog-v1",
        "roots": CATEGORY_URLS,
        "urls": sorted(urls),
        "discoveredAt": now_iso() if complete else previous.get("discoveredAt"),
        "listings": len(seen),
        "discoveryComplete": complete,
        "discoveryErrors": len(errors),
    }
    return result, complete


def collar_title(title):
    t = title.lower()
    if re.search(r"\bkattehalsbånd\b|\bkattehalsbaand\b|til katte\b|\bsele\b|mundkurv|kobbel|\bsnor\b|halsbåndsvedhæng|hundetegn", t):
        return False
    if re.search(r"halsbånd|halsbaand|halsband|collar", t):
        return True
    # Some product names inside the collar categories mention only maker/model.
    # An explicit adjustable neck-size range is enough to include those.
    return parse_adjustment(title) is not None


RANGE_RX = re.compile(
    r"(?<!\d)(\d{2,3}(?:[.,]\d)?)\s*(?:-|–|—|til)\s*(\d{2,3}(?:[.,]\d)?)\s*cm\b",
    re.IGNORECASE,
)


def parse_adjustment(s):
    """Match published adjustable circumference range; do not infer from one number."""
    s = text(s)
    if not s:
        return None
    # Remove width-specific spans, to avoid picking up e.g. "bredde 2-3 cm".
    clean = re.sub(
        r"\b(?:bredde|bredt|båndbredde|width|B)\s*[:.]?\s*\d+(?:[.,]\d+)?\s*(?:-|–|—|til)\s*\d+(?:[.,]\d+)?\s*(?:cm|mm)\b",
        " ", s, flags=re.I
    )
    for match in RANGE_RX.finditer(clean):
        low, high = (float(x.replace(",", ".")) for x in match.groups())
        context = clean[max(0, match.start() - 34):match.start()].lower()
        if re.search(r"\b(?:bredde|bredt|båndbredde|width|b)\s*[:.]?\s*$", context):
            continue
        if not (12 <= low < high <= 115 and high - low <= 60):
            continue
        return [int(low) if low.is_integer() else low,
                int(high) if high.is_integer() else high]
    return None


def scan_product(url):
    try:
        soup = get_soup(url)
        title_el = soup.select_one("h1")
        title = text(title_el.get_text(" ", strip=True)) if title_el else ""
        if not title:
            meta = soup.select_one('meta[property="og:title"]')
            title = text(meta.get("content")) if meta else ""
        if not title or not collar_title(title):
            return ("skip", url, None)
        dimensions = value_for(soup, ["Dimensioner", "Halsmål", "Halsomkreds", "Justeringsmål"])
        size_label = value_for(soup, ["Størrelse", "Str.", "Size"])
        neck = None
        origin = ""
        for kind, field in (("dimensions", dimensions), ("size", size_label), ("title", title)):
            neck = parse_adjustment(field)
            if neck:
                origin = kind
                break
        stock = stock_from(soup)
        row = {"title": title[:200], "url": url}
        color = value_for(soup, ["Farve", "Farver"])
        if color and len(color) <= 70:
            row["color"] = color
        price = public_product_price(soup)
        if price is not None:
            row["price"] = price
        if neck:
            row["neckRange"] = neck
            row["rangeSource"] = origin
        if stock is not None:
            row["stock"] = max(0, stock)
        return ("ok", url, row)
    except Exception as err:
        return ("failed", url, type(err).__name__)


def main():
    before_fit = load_json(FIT_OUTPUT)
    before_stock = load_json(STOCK_OUTPUT)
    previous = load_json(CATALOG)
    if not previous.get("urls") or previous.get("roots") != CATEGORY_URLS or date_age(previous.get("discoveredAt")) >= CATALOG_MAX_AGE:
        catalog, discovered_ok = discover(previous)
        if discovered_ok or not CATALOG.exists():
            save_json(CATALOG, catalog)
    else:
        catalog = previous
        discovered_ok = bool(catalog.get("discoveryComplete"))
    urls = sorted(set(u for x in catalog.get("urls", []) if (u := valid_url(x)) and is_product(u)))
    if not urls or len(urls) > MAX_PRODUCTS:
        raise RuntimeError("Collar catalog invalid or above safety limit")
    outcomes = []
    with concurrent.futures.ThreadPoolExecutor(max_workers=WORKERS) as pool:
        for i, out in enumerate(pool.map(scan_product, urls), start=1):
            outcomes.append(out)
            if i % 60 == 0:
                print(f"Collars: checked {i}/{len(urls)} URLs")
    found, failed, unmeasured, stock_unknown = [], 0, 0, 0
    for status, url, row in outcomes:
        if status == "failed":
            failed += 1
        elif status == "ok":
            found.append(row)
            if "neckRange" not in row:
                unmeasured += 1
            if "stock" not in row:
                stock_unknown += 1

    documented = [r for r in found if r.get("neckRange")]
    if not documented:
        raise RuntimeError("No collar adjustment intervals could be verified; retaining previous files")
    documented.sort(key=lambda r: (r["neckRange"][0], r["neckRange"][1], r["title"].lower()))
    fit_records = [{k: row[k] for k in ("title", "url", "neckRange", "rangeSource", "color", "price") if k in row}
                   for row in documented]
    positives = [{k: row[k] for k in ("url", "stock") if k in row} for row in documented if row.get("stock", 0) > 0]
    complete = discovered_ok and failed == 0 and stock_unknown == 0
    summary = {"foundURLs": len(urls), "collars": len(found), "documentedRange": len(documented),
               "unknownRange": unmeasured, "stockUnknown": stock_unknown,
               "failed": failed, "positiveValby": len(positives), "listings": catalog.get("listings", 0)}
    at = now_iso()
    fit = {"schema": "mz-collar-fit-v1", "scannedAt": at, "complete": complete,
           "category": CATEGORY_URLS, "stats": summary, "products": fit_records}
    stock = {"schema": "mz-valby-collar-stock-v1", "scannedAt": at, "complete": complete,
             "source": "github-actions", "stats": summary, "products": positives}
    save_json(FIT_OUTPUT, fit)
    save_json(STOCK_OUTPUT, stock)
    print(f"Collar scan: {summary}; complete={complete}. Old fit={len(before_fit.get('products', []))}, "
          f"old stock={len(before_stock.get('products', []))}")


if __name__ == "__main__":
    main()
