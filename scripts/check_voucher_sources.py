#!/usr/bin/env python3
"""Compare the 搵社區券服務 hub with scripts/voucher-source-manifest.json.

Separate from the Social Welfare Department directory patrol and the 搵輔助工具
patrol. This script never writes scripts/source-manifest.json,
scripts/mobility-source-manifest.json, or the data files.

    python3 scripts/check_voucher_sources.py
    python3 scripts/check_voucher_sources.py --write-manifest

The baseline URLs are src/data/voucher.json sourcePage and districts[].pdfUrl.
A check downloads the hub HTML once, extracts PDF links, and compares that set
with the baseline. Header reads reuse check_sources.fetch_header_metadata for
the hub and each known PDF: HEAD first, then GET headers only if HEAD fails.
PDF bodies are not downloaded.

Exit 0 when the district PDF links still match and comparable headers match.
Exit 1 when a PDF link was added, removed, or replaced by a new path, when
hub or PDF headers changed materially, or when the hub page could not be read.
A material result asks the operator to consider updating src/data/voucher.json.
Second-level Last-Modified jitter with the same Content-Length, and responses
with no comparable headers, are not material. The default check does not write.
"""

from __future__ import annotations

import json
import sys
import urllib.parse
from email.utils import parsedate_to_datetime
from pathlib import Path

import check_sources as sources

ROOT = Path(__file__).resolve().parents[1]
MANIFEST = ROOT / "scripts" / "voucher-source-manifest.json"
CATALOGUE = ROOT / "src" / "data" / "voucher.json"
DATA = ROOT / "src" / "data"

# Last-Modified may wobble by a few seconds while the bytes stay the same.
JITTER_SECONDS = 60
NO_HEADER_NOTE = "沒有可用標頭"
HUB_LABEL = "「長者社區照顧服務券計劃」認可服務單位名單"
ABOUT = (
    "搵社區券服務的社署 hub 同區份認可服務單位名單 PDF 標頭基準。"
    "網址來自 src/data/voucher.json 的 sourcePage 同 districts[].pdfUrl，不收錄單位內頁。"
)

REFUSED_NAMES = {
    "source-manifest.json",
    "mobility-source-manifest.json",
    "voucher.json",
    "directory.json",
    "mobility.json",
}
GUARDED_PATHS = (
    sources.MANIFEST,
    ROOT / "scripts" / "mobility-source-manifest.json",
    DATA / "voucher.json",
    DATA / "directory.json",
    DATA / "mobility.json",
)


def manifest_is_protected(path: Path) -> bool:
    """True when a write would land on another patrol's manifest or a data file."""
    if path.name in REFUSED_NAMES:
        return True
    try:
        resolved = path.resolve()
    except OSError:
        return False
    for other in GUARDED_PATHS:
        try:
            if resolved == other.resolve():
                return True
        except OSError:
            continue
    return False


def load_catalogue(path: Path | None = None) -> tuple[str, list[dict]]:
    """Return sourcePage and districts[] pdfUrl rows. Exact strings, no rewriting."""
    catalogue_path = path or CATALOGUE
    data = json.loads(catalogue_path.read_text(encoding="utf-8"))
    hub = data.get("sourcePage")
    if not isinstance(hub, str) or not hub:
        raise ValueError("沒有 sourcePage")
    found: list[dict] = []
    seen: set[str] = set()
    for item in data.get("districts") or []:
        if not isinstance(item, dict):
            continue
        url = item.get("pdfUrl")
        if not isinstance(url, str) or not url or url in seen:
            continue
        seen.add(url)
        district_id = item.get("id") if isinstance(item.get("id"), str) else ""
        label = item.get("label") if isinstance(item.get("label"), str) and item.get("label") else url
        found.append({"id": district_id, "label": label, "url": url})
    return hub, found


def pdf_links_from(html: str) -> list[str]:
    """PDF hrefs on the hub, resolved like check_sources.links_from.

    Root-relative links become https://www.swd.gov.hk + href, which is how
    src/data/voucher.json stores districts[].pdfUrl. Other download types are ignored.
    """
    found: list[str] = []
    for url in sources.links_from(html):
        path = urllib.parse.urlsplit(url).path
        if path.lower().endswith(".pdf") and url not in found:
            found.append(url)
    return found


def _tidy_reason(reason: str) -> str:
    """fetch_header_metadata already prefixes the GET error with the method."""
    return reason.replace("；GET GET ", "；GET ")


def read_headers(url: str, timeout: float = sources.HEADER_TIMEOUT_SECONDS, gate=None) -> dict:
    """HEAD, then GET headers only. Same User-Agent and fallback as the other patrols."""
    try:
        return sources.fetch_header_metadata(url, timeout=timeout, gate=gate)
    except sources.FetchError as exc:
        raise sources.FetchError(url, _tidy_reason(exc.reason)) from exc


def _last_modified_delta_seconds(old: object, new: object) -> int | None:
    old_text = sources._blank_to_none(old)
    new_text = sources._blank_to_none(new)
    if old_text is None or new_text is None:
        return None
    try:
        old_parsed = parsedate_to_datetime(old_text)
        new_parsed = parsedate_to_datetime(new_text)
    except (TypeError, ValueError, IndexError, OverflowError):
        return None
    if old_parsed is None or new_parsed is None:
        return None
    return abs(int(old_parsed.timestamp()) - int(new_parsed.timestamp()))


def _is_jitter(saved: dict, live: dict, verdict: dict) -> bool:
    changes = verdict.get("changes") or []
    if {change.get("field") for change in changes} != {"lastModified"}:
        return False
    old = sources.clean_metadata(saved)
    new = sources.clean_metadata(live)
    if old["contentLength"] != new["contentLength"]:
        return False
    delta = _last_modified_delta_seconds(old["lastModified"], new["lastModified"])
    if delta is None:
        return False
    return 0 < delta < JITTER_SECONDS


def classify_headers(saved: dict | None, live: dict | None) -> dict:
    """SWD header comparison, with second-level Last-Modified jitter called out."""
    verdict = sources.classify_metadata(saved, live)
    if verdict["status"] == "changed" and saved is not None and live is not None and _is_jitter(saved, live, verdict):
        return {
            "status": "jitter",
            "material": False,
            "changes": verdict["changes"],
            "reason": "last_modified_jitter",
        }
    return {
        "status": verdict["status"],
        "material": sources.status_is_failure(verdict["status"]),
        "changes": verdict.get("changes") or [],
        "reason": verdict.get("reason") or verdict["status"],
    }


def _is_not_found(reason: str) -> bool:
    return "HTTP 404" in reason or "HTTP 410" in reason


def classify_fetch(saved: dict | None, reason: str) -> dict:
    """A repeated block is noise. A new 404 or fetch error after usable headers is material."""
    status = "missing" if _is_not_found(reason) else "fetch_error"
    if saved is not None and not sources.usable_metadata(saved):
        return {"status": "skip", "material": False, "changes": [], "reason": "still_unavailable", "error": reason}
    return {"status": status, "material": True, "changes": [], "reason": status, "error": reason}


def _unique(urls: list[str]) -> list[str]:
    found: list[str] = []
    seen: set[str] = set()
    for url in urls:
        if url not in seen:
            seen.add(url)
            found.append(url)
    return found


def evaluate(
    saved_hub: dict,
    saved_districts: list[dict],
    live_pdfs: list[str] | None,
    live_meta: dict[str, dict],
    errors: dict[str, str],
    hub_error: str | None,
) -> dict:
    """Compare hub PDF links and headers. Exact URL strings, no normalisation."""
    saved_by_url: dict[str, dict] = {}
    saved_urls: list[str] = []
    for entry in saved_districts:
        url = entry.get("url")
        if not isinstance(url, str) or url in saved_by_url:
            continue
        saved_by_url[url] = entry
        saved_urls.append(url)

    added: list[str] = []
    removed: list[str] = []
    if live_pdfs is not None:
        live_set = set(live_pdfs)
        added = [url for url in live_pdfs if url not in saved_by_url]
        removed = [url for url in saved_urls if url not in live_set]

    findings = []
    known = [saved_hub, *saved_districts]
    for item in known:
        url = item.get("url")
        if not isinstance(url, str):
            continue
        if url in errors:
            verdict = classify_fetch(item, errors[url])
        elif url not in live_meta:
            verdict = classify_fetch(item, "沒有讀到標頭")
        else:
            verdict = classify_headers(item, live_meta.get(url))
        findings.append({
            "url": url,
            "id": item.get("id") or "",
            "label": item.get("label") or url,
            **verdict,
        })
    material = bool(hub_error or added or removed or any(item["material"] for item in findings))
    return {
        "added": added,
        "removed": removed,
        "findings": findings,
        "material": material,
        "saved_by_url": saved_by_url,
        "hub_error": hub_error,
        "live_pdfs": live_pdfs,
    }


def _note_for(url: str, live_meta: dict[str, dict], errors: dict[str, str]) -> str | None:
    if url in errors:
        return errors[url]
    meta = live_meta.get(url)
    if not sources.usable_metadata(meta):
        return NO_HEADER_NOTE
    return None


def entry_payload(item: dict, meta: dict | None, note: str | None) -> dict:
    cleaned = sources.clean_metadata(meta)
    return {
        "id": item["id"],
        "label": item["label"],
        "url": item["url"],
        "lastModified": cleaned["lastModified"],
        "etag": cleaned["etag"],
        "contentLength": cleaned["contentLength"],
        "note": note,
    }


def dump_manifest(path: Path, hub_entry: dict, districts: list[dict]) -> None:
    if manifest_is_protected(path):
        raise RuntimeError("拒絕寫入受保護的檔案")
    payload = {"about": ABOUT, "hub": hub_entry, "districts": districts}
    path.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def load_saved(path: Path) -> tuple[dict, list[dict]]:
    data = json.loads(path.read_text(encoding="utf-8"))
    hub = data.get("hub") if isinstance(data, dict) else None
    if not isinstance(hub, dict) or not isinstance(hub.get("url"), str) or not hub.get("url"):
        raise ValueError("基準清單沒有 hub")
    raw = data.get("districts") if isinstance(data, dict) else None
    districts = []
    if isinstance(raw, list):
        for entry in raw:
            if isinstance(entry, dict) and isinstance(entry.get("url"), str) and entry.get("url"):
                districts.append(entry)
    return hub, districts


def _print_finding(finding: dict, saved: dict | None, live: dict | None) -> None:
    status = finding["status"]
    url = finding["url"]
    if status == "match":
        return
    if status == "changed":
        fields = "、".join(change["field"] for change in finding["changes"])
        print("  檔案標頭有變：")
        print("   !", url)
        print(f"     不同：{fields}")
        print(f"     上次：{sources.format_metadata(saved)}")
        print(f"     今次：{sources.format_metadata(live)}")
        return
    if status == "jitter":
        print("  只差幾秒的 Last-Modified，Content-Length 沒有變，不當作有變動：")
        print("   ~", url)
        print(f"     上次：{sources.format_metadata(saved)}")
        print(f"     今次：{sources.format_metadata(live)}")
        return
    if status == "headers_gone":
        print("  上次有標頭，今次沒有可用標頭：")
        print("   !", url)
        print(f"     上次：{sources.format_metadata(saved)}")
        print(f"     今次：{sources.format_metadata(live)}")
        return
    if status in {"missing", "fetch_error"}:
        reason = finding.get("error") or finding.get("reason")
        print(f"  錯誤：讀取標頭失敗 {url}（{reason}）")
        return
    if status == "no_baseline":
        print(f"  未能比對：基準清單未有這個網址的標頭：{url}")
        return
    if status == "gained_headers":
        print(f"  警告：上次沒有可用標頭，今次有，暫不當作檔案被換：{url}")
        print(f"    今次：{sources.format_metadata(live)}")
        return
    if finding.get("reason") == "still_unavailable":
        print(f"  上次已經沒有可用標頭，今次仍未能讀取，不當作有變動：{url}")
        return
    if finding.get("reason") == "no_overlap":
        print(f"  警告：新舊標頭沒有重疊欄位，跳過：{url}")
        print(f"    上次：{sources.format_metadata(saved)}")
        print(f"    今次：{sources.format_metadata(live)}")
        return
    print(f"  沒有可比較標頭，跳過：{url}")


def _header_targets(saved_hub: dict, saved_districts: list[dict]) -> list[str]:
    urls = []
    hub_url = saved_hub.get("url")
    if isinstance(hub_url, str) and hub_url:
        urls.append(hub_url)
    for entry in saved_districts:
        url = entry.get("url")
        if isinstance(url, str) and url:
            urls.append(url)
    return _unique(urls)


def _read_headers_for(
    urls: list[str],
    *,
    fetch_meta,
    workers: int,
    interval: float,
) -> tuple[dict[str, dict], dict[str, str], list[str]]:
    live_meta, file_errors, fallbacks = sources.collect_file_metadata(
        urls,
        workers=workers,
        interval=interval,
        fetch_meta=fetch_meta,
    )
    return live_meta, {url: reason for url, reason in file_errors}, fallbacks


def main(
    argv: list[str] | None = None,
    *,
    fetch_html=sources.fetch,
    fetch_meta=read_headers,
    manifest_path: Path | None = None,
    catalogue_path: Path | None = None,
    workers: int = sources.HEADER_WORKERS,
    interval: float = sources.HEADER_INTERVAL_SECONDS,
) -> int:
    if argv is None:
        argv = sys.argv[1:]
    write = "--write-manifest" in argv
    manifest_path = manifest_path or MANIFEST
    catalogue_path = catalogue_path or CATALOGUE

    if write and manifest_is_protected(manifest_path):
        print("拒絕寫入。搵社區券服務的基準只寫入 scripts/voucher-source-manifest.json，不會寫入 source-manifest.json、mobility-source-manifest.json 或資料檔。")
        return 1

    if write:
        try:
            hub_url, districts = load_catalogue(catalogue_path)
        except (OSError, json.JSONDecodeError, ValueError) as exc:
            print(f"錯誤：讀不到目錄 {catalogue_path} ({exc})")
            return 1
        if not districts:
            print("錯誤：src/data/voucher.json 的 districts[] 沒有 PDF 網址，未寫入基準清單。")
            return 1
        hub_item = {"id": "hub", "label": HUB_LABEL, "url": hub_url}
        targets = _unique([hub_url, *[item["url"] for item in districts]])
        print(f"正在讀取 {len(targets)} 個搵社區券服務網址的標頭（HEAD，失敗才改讀 GET 標頭；不下載 PDF 內容）…")
        live_meta, errors, fallbacks = _read_headers_for(
            targets,
            fetch_meta=fetch_meta,
            workers=workers,
            interval=interval,
        )
        hub_entry = entry_payload(hub_item, live_meta.get(hub_url), _note_for(hub_url, live_meta, errors))
        district_entries = [
            entry_payload(item, live_meta.get(item["url"]), _note_for(item["url"], live_meta, errors))
            for item in districts
        ]
        dump_manifest(manifest_path, hub_entry, district_entries)
        print(f"已寫入 {manifest_path}（搵社區券服務 hub 同區份 PDF 標頭）")
        for url in fallbacks:
            print(f"注意：HEAD 失敗，已改用 GET 讀標頭：{url}")
        for item in [hub_entry, *district_entries]:
            if item["note"]:
                print(f"注意：未能讀到可用標頭：{item['url']}（{item['note']}）")
        return 0

    if not manifest_path.exists():
        print("找不到 scripts/voucher-source-manifest.json。可先執行：python3 scripts/check_voucher_sources.py --write-manifest")
        return 1
    try:
        saved_hub, saved_districts = load_saved(manifest_path)
    except (OSError, json.JSONDecodeError, ValueError) as exc:
        print(f"錯誤：讀不到基準清單 {manifest_path} ({exc})")
        return 1

    hub_url = saved_hub["url"]
    print("正在下載社署 hub 頁以核對區份 PDF 連結（不下載 PDF 內容）…")
    hub_error: str | None = None
    live_pdfs: list[str] | None = None
    try:
        live_pdfs = pdf_links_from(fetch_html(hub_url))
    except Exception as exc:  # noqa: BLE001
        hub_error = f"下載 hub 失敗 {hub_url} ({exc})"

    targets = _header_targets(saved_hub, saved_districts)
    print(f"正在讀取 {len(targets)} 個網址的標頭（HEAD，失敗才改讀 GET 標頭；不下載 PDF 內容）…")
    live_meta, errors, fallbacks = _read_headers_for(
        targets,
        fetch_meta=fetch_meta,
        workers=workers,
        interval=interval,
    )
    report = evaluate(saved_hub, saved_districts, live_pdfs, live_meta, errors, hub_error)
    _print_report_with_hub(saved_hub, report, live_meta, fallbacks)
    return 1 if report["material"] else 0


def _print_report_with_hub(saved_hub: dict, report: dict, live_meta: dict[str, dict], fallbacks: list[str]) -> None:
    print("搵社區券服務 — 來源巡查")
    print("對照社署 hub 頁上的區份 PDF 連結，同 scripts/voucher-source-manifest.json。")
    print("同社署名冊的 scripts/check_sources.py、搵輔助工具的 scripts/check_mobility_sources.py 分開。")
    print("hub 同已知 PDF 會用 HTTP 標頭（Last-Modified、ETag、Content-Length）睇檔案有冇被換走。")
    print("只讀標頭，不會下載 PDF 內容。")
    print(f"hub {saved_hub.get('url')}")
    saved_by_url = report["saved_by_url"]
    print(f"\n基準清單 {len(saved_by_url)} 個區份 PDF")
    if report["hub_error"]:
        print(f"  {report['hub_error']}")
        print("  今次不會比較 PDF 連結。")
    else:
        live_pdfs = report["live_pdfs"] or []
        print(f"  hub 頁今次 {len(live_pdfs)} 個 PDF")
        if report["added"]:
            print("  新增：")
            for url in report["added"]:
                print("   +", url)
        if report["removed"]:
            print("  消失：")
            for url in report["removed"]:
                label = saved_by_url[url].get("label") or ""
                print("   -", label, url)
        if not report["added"] and not report["removed"]:
            print("  PDF 連結沒有增刪")

    quiet = 0
    for finding in report["findings"]:
        if finding["status"] == "match":
            quiet += 1
            continue
        saved = saved_hub if finding["url"] == saved_hub.get("url") else saved_by_url.get(finding["url"])
        print(f"\n[{finding['label']}]")
        _print_finding(finding, saved, live_meta.get(finding["url"]))
    if quiet:
        print(f"\n其餘 {quiet} 個網址的可比較標頭沒有變動")
    for url in fallbacks:
        print(f"注意：HEAD 失敗，已改用 GET 讀標頭：{url}")
    if report["material"]:
        print("\n有變動。請人工核對社署 hub 同區份 PDF，再考慮更新 src/data/voucher.json。")
        print("本腳本不會自動修改 src/data/voucher.json，亦不會部署網站。")
        return
    warned = any(item["status"] != "match" for item in report["findings"])
    if warned:
        print("\nPDF 連結同可比較的檔案標頭都同基準清單一致。有部分網址因為沒有可比較標頭，或 Last-Modified 只差幾秒，而跳過。")
        return
    print("\nPDF 連結同檔案標頭都與基準清單一致。")


if __name__ == "__main__":
    sys.exit(main())
