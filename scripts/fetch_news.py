import json
import re
from datetime import datetime, timedelta, timezone
from email.utils import parsedate_to_datetime
from html import unescape
from pathlib import Path
from typing import Optional
import xml.etree.ElementTree as ET
import requests

BASE_DIR = Path(__file__).resolve().parent.parent
NEWS_DIR = BASE_DIR / "data" / "news"

RSS_SOURCES = [
    {
        "source_name": "Tarım ve Orman Bakanlığı Duyurular",
        "url": "https://news.google.com/rss/search?q=site:tarimorman.gov.tr&hl=tr&gl=TR&ceid=TR:tr",
        "default_category": "koruma_hasat",
    },
    {
        "source_name": "Tarım ve Orman Bakanlığı Haberler",
        "url": "https://news.google.com/rss/search?q=%22Tar%C4%B1m+ve+Orman+Bakanl%C4%B1%C4%9F%C4%B1%22+destek+OR+duyuru&hl=tr&gl=TR&ceid=TR:tr",
        "default_category": "gubreleme_sulama",
    },
    {
        "source_name": "TarımTürk — Hayvancılık",
        "url": "https://www.tarimturk.com.tr/rss/hayvancilik.xml",
        "default_category": "budama_bakim",
    },
    {
        "source_name": "Google Haberler — Türkiye Tarım",
        "url": "https://news.google.com/rss/search?q=tar%C4%B1m+destek+hasat+t%C3%BCrkiye&hl=tr&gl=TR&ceid=TR:tr",
        "default_category": "gubreleme_sulama",
    },
    {
        "source_name": "Google Haberler — Kuraklık & Zirai Don",
        "url": "https://news.google.com/rss/search?q=zirai+don+kurakl%C4%B1k+rekolte&hl=tr&gl=TR&ceid=TR:tr",
        "default_category": "toprak_hazirligi",
    },
    {
        "source_name": "Google Haberler — Bölgesel Ürünler",
        "url": "https://news.google.com/rss/search?q=bu%C4%9Fday+f%C4%B1nd%C4%B1k+zeytin+pamuk+fiyat&hl=tr&gl=TR&ceid=TR:tr",
        "default_category": "koruma_hasat",
    },
    {
        "source_name": "FAO Newsroom",
        "url": "https://news.google.com/rss/search?q=site:fao.org+agriculture+OR+food&hl=en&gl=US&ceid=US:en",
        "default_category": "koruma_hasat",
    },
    {
        "source_name": "NASA Earth Observatory",
        "url": "https://earthobservatory.nasa.gov/feeds/earth-observatory.rss",
        "default_category": "toprak_hazirligi",
    },
]

REGION_KEYWORDS = {
    "ic_anadolu": ["iç anadolu", "konya", "ankara", "eskişehir", "kayseri", "karaman", "aksaray", "niğde"],
    "akdeniz": ["akdeniz", "antalya", "mersin", "adana", "hatay", "kahramanmaraş", "ısparta", "burdur"],
    "karadeniz": ["karadeniz", "samsun", "ordu", "giresun", "trabzon", "rize", "fındık", "çay"],
    "ege": ["ege", "izmir", "manisa", "aydın", "denizli", "muğla", "afyon", "zeytin", "incir"],
    "marmara": ["marmara", "bursa", "balıkesir", "tekirdağ", "edirne", "kırklareli", "çanakkale", "ayçiçeği"],
    "dogu_anadolu": ["doğu anadolu", "erzurum", "kars", "malatya", "elazığ", "van", "ağrı", "kayısı"],
    "guneydogu": ["güneydoğu", "gaziantep", "şanlıurfa", "diyarbakır", "mardin", "antep fıstığı", "mercimek"],
}

CATEGORY_KEYWORDS = {
    "toprak_hazirligi": ["toprak", "anız", "sürüm", "kuraklık", "su yönetimi"],
    "ekim_dikim": ["ekim", "dikim", "fide", "tohum", "sertifikalı tohum"],
    "budama_bakim": ["budama", "bahçe bakımı", "don", "soğuk"],
    "gubreleme_sulama": ["gübre", "sulama", "destek", "mazot", "hibe"],
    "koruma_hasat": ["hasat", "rekolte", "hastalık", "zararlı", "karantina", "ihracat"],
}


def clean_html(raw: str) -> str:
    text = re.sub(r"<[^>]+>", " ", raw or "")
    text = unescape(text)
    return re.sub(r"\s+", " ", text).strip()


def extract_clean_title_and_source(raw_title: str, fallback_source: str) -> tuple[str, str]:
    cleaned = clean_html(raw_title)
    if " - " in cleaned:
        parts = cleaned.rsplit(" - ", 1)
        possible_title, possible_source = parts[0].strip(), parts[1].strip()
        if 2 <= len(possible_source) <= 45 and possible_title:
            return possible_title, possible_source
    return cleaned, fallback_source


def detect_regions(text_lower: str) -> list[str]:
    matched = [
        reg_id
        for reg_id, kws in REGION_KEYWORDS.items()
        if any(re.search(rf"(?<!\w){re.escape(kw)}(?!\w)", text_lower) for kw in kws)
    ]
    return matched or ["all"]


def parse_pub_datetime(pub_raw: str) -> Optional[datetime]:
    if not pub_raw:
        return None
    try:
        dt = parsedate_to_datetime(pub_raw)
        return dt.replace(tzinfo=timezone.utc) if dt.tzinfo is None else dt.astimezone(timezone.utc)
    except Exception:
        pass
    try:
        dt = datetime.fromisoformat(pub_raw.replace("Z", "+00:00"))
        return dt.replace(tzinfo=timezone.utc) if dt.tzinfo is None else dt.astimezone(timezone.utc)
    except Exception:
        return None


def detect_category(text_lower: str, fallback: str) -> str:
    for cat_id, keywords in CATEGORY_KEYWORDS.items():
        if any(kw in text_lower for kw in keywords):
            return cat_id
    return fallback


def sanitize_xml(xml_text: str) -> str:
    cleaned = xml_text.lstrip("\ufeff \t\r\n")
    cleaned = re.sub(r'"(xmlns:[a-zA-Z0-9_-]+=)', r'" \1', cleaned)
    cleaned = re.sub(r"&(?!amp;|lt;|gt;|quot;|apos;|#\d+;|#x[0-9a-fA-F]+;)", "&amp;", cleaned)
    return cleaned


def parse_rss_items(xml_text: str, source_meta: dict) -> list[dict]:
    items = []
    root = ET.fromstring(sanitize_xml(xml_text))
    raw_entries = root.findall(".//item") or root.findall(".//{http://www.w3.org/2005/Atom}entry")

    for entry in raw_entries[:15]:
        title_el = entry.find("title")
        if title_el is None:
            title_el = entry.find("{http://www.w3.org/2005/Atom}title")

        link_el = entry.find("link")
        link = (link_el.text or link_el.attrib.get("href") or "").strip() if link_el is not None else ""
        if not link:
            atom_link = entry.find("{http://www.w3.org/2005/Atom}link")
            if atom_link is not None:
                link = (atom_link.attrib.get("href") or "").strip()

        desc_el = entry.find("description")
        if desc_el is None:
            desc_el = entry.find("{http://www.w3.org/2005/Atom}summary")

        pub_el = entry.find("pubDate")
        if pub_el is None:
            pub_el = entry.find("{http://www.w3.org/2005/Atom}updated")

        raw_title = title_el.text if title_el is not None and title_el.text else ""
        title, resolved_source = extract_clean_title_and_source(raw_title, source_meta["source_name"])
        summary = clean_html(desc_el.text if desc_el is not None and desc_el.text else "")
        pub_date = clean_html(pub_el.text if pub_el is not None and pub_el.text else "")

        if not title:
            continue

        combined_lower = f"{title} {summary}".lower()
        items.append({
            "title": title,
            "summary": summary[:280] + ("..." if len(summary) > 280 else ""),
            "link": link,
            "published_at": pub_date,
            "source": resolved_source,
            "regions": detect_regions(combined_lower),
            "category": detect_category(combined_lower, source_meta["default_category"]),
        })

    return items


def main() -> None:
    now = datetime.now(timezone.utc)
    all_items = []
    errors = []

    for src in RSS_SOURCES:
        try:
            resp = requests.get(src["url"], timeout=20, headers={"User-Agent": "AgriknowBot/1.0"})
            resp.raise_for_status()
            feed_items = parse_rss_items(resp.text, src)
            feed_items.sort(
                key=lambda x: parse_pub_datetime(x.get("published_at", "")) or datetime.min.replace(tzinfo=timezone.utc),
                reverse=True,
            )
            all_items.extend(feed_items[:8])
        except Exception as exc:
            errors.append({"source": src["source_name"], "error": str(exc)})

    all_items.sort(
        key=lambda x: parse_pub_datetime(x.get("published_at", "")) or datetime.min.replace(tzinfo=timezone.utc),
        reverse=True,
    )

    seen_titles = set()
    unique_items = []
    for item in all_items:
        key = item["title"].lower()
        if key not in seen_titles:
            seen_titles.add(key)
            unique_items.append(item)

    seven_days_ago = now - timedelta(days=7)
    last_7d_count = 0
    by_source = {}
    for item in unique_items[:35]:
        src_name = item.get("source", "Diğer")
        by_source[src_name] = by_source.get(src_name, 0) + 1
        dt = parse_pub_datetime(item.get("published_at", ""))
        if dt and dt >= seven_days_ago:
            last_7d_count += 1

    payload = {
        "updated_at_utc": now.strftime("%Y-%m-%dT%H:%M:%SZ"),
        "count": len(unique_items[:35]),
        "last_7d_count": last_7d_count,
        "by_source": by_source,
        "items": unique_items[:35],
        "fetch_errors": errors,
    }

    NEWS_DIR.mkdir(parents=True, exist_ok=True)
    (NEWS_DIR / "latest.json").write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")
    (NEWS_DIR / f"{now.strftime('%Y-%m-%d')}.json").write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")


if __name__ == "__main__":
    main()
