#!/usr/bin/env python3
"""Compare 搵輔助工具 official URLs with scripts/mobility-source-manifest.json.

Separate from the Social Welfare Department directory patrol. This script never
writes scripts/source-manifest.json.

    python3 scripts/check_mobility_sources.py
    python3 scripts/check_mobility_sources.py --write-manifest

Official URLs are the href strings in src/data/mobility.json sources[]. The
uLifestyle 參考攻略 (guideUrl) is left out. Header reads reuse
check_sources.fetch_header_metadata: HEAD first, then GET headers only if HEAD
fails, with the same User-Agent.

Exit 0 when nothing material changed. Exit 1 when an official URL was added or
removed, Content-Length changed, Last-Modified changed together with the size,
the server returned 404, a fetch failed after a usable baseline, or usable
headers disappeared. A material result asks the operator to consider updating
src/data/mobility.json. Second-level Last-Modified jitter with the same
Content-Length, and pages with no comparable headers, are not material.
"""

from __future__ import annotations

import json
import sys
from email.utils import parsedate_to_datetime
from pathlib import Path

import check_sources as sources

ROOT = Path(__file__).resolve().parents[1]
MANIFEST = ROOT / "scripts" / "mobility-source-manifest.json"
CATALOGUE = ROOT / "src" / "data" / "mobility.json"
SWD_MANIFEST_NAME = "source-manifest.json"

# Last-Modified may wobble by a few seconds while the bytes stay the same.
JITTER_SECONDS = 60
CHALLENGE_NOTE = "Cloudflare challenge；未收錄挑戰頁大小"
NO_HEADER_NOTE = "沒有可用標頭"

ORG_LABELS = {
    "rc": "香港紅十字會",
    "rc-door": "香港紅十字會",
    "rc-loc": "香港紅十字會",
    "ahome": "賽馬會 a 家",
    "ahome-fee": "賽馬會 a 家",
    "hkwas": "香港輪椅輔助隊",
    "hkwas-door": "香港輪椅輔助隊",
    "sahk": "香港耀能協會",
    "sahk-fee": "香港耀能協會",
    "phab": "香港傷健協會",
    "caritas": "明愛賽馬會照顧者資源及支援中心",
    "emv": "工程及醫療義務工作協會",
    "rehabright": "香港復康諮詢協會",
    "rehabright-fee": "香港復康諮詢協會",
    "limb": "路向四肢傷殘人士協會",
    "kit": "東區醫院社區資源錦囊",
    "kit-pdf": "東區醫院社區資源錦囊",
    "kit-eq": "東區醫院社區資源錦囊",
    "kit-eq-pdf": "東區醫院社區資源錦囊",
}


def manifest_is_swd(path: Path) -> bool:
    """True when a write would land on the SWD directory manifest."""
    return path.name == SWD_MANIFEST_NAME


def load_official_sources(path: Path | None = None) -> list[dict]:
    """Return sources[] hrefs, excluding the top-level uLifestyle guideUrl."""
    catalogue_path = path or CATALOGUE
    data = json.loads(catalogue_path.read_text(encoding="utf-8"))
    guide = data.get("guideUrl")
    guide_url = guide if isinstance(guide, str) else None
    found: list[dict] = []
    seen: set[str] = set()
    for item in data.get("sources") or []:
        if not isinstance(item, dict):
            continue
        href = item.get("href")
        if not isinstance(href, str) or not href or href == guide_url or href in seen:
            continue
        seen.add(href)
        source_id = item.get("id") if isinstance(item.get("id"), str) else ""
        title = item.get("title") if isinstance(item.get("title"), str) else href
        found.append({
            "id": source_id,
            "org": ORG_LABELS.get(source_id, title),
            "title": title,
            "url": href,
        })
    return found


def _header_fold(headers) -> dict[str, str]:
    folded: dict[str, str] = {}
    if headers is None:
        return folded
    for key, value in headers.items():
        folded[str(key).lower()] = str(value).lower()
    return folded


def _is_challenge(status: int, headers) -> bool:
    """Cloudflare challenge pages are not the official document."""
    folded = _header_fold(headers)
    if "challenge" in folded.get("cf-mitigated", ""):
        return True
    if status == 403 and ("cloudflare" in folded.get("server", "") or "cf-ray" in folded):
        return True
    return False


def _probe_challenge(url: str, timeout: float, gate) -> bool:
    """Look for a challenge without keeping its Content-Length."""
    try:
        status, headers = sources._exchange(url, "HEAD", timeout, gate)
    except sources.FetchError:
        return False
    if _is_challenge(status, headers):
        return True
    if status in (404, 410):
        return False
    if 200 <= status < 300 and sources.usable_metadata(sources.metadata_from_headers(headers)):
        return False
    if gate is not None and hasattr(gate, "fell_back"):
        gate.fell_back = True
    try:
        status, headers = sources._exchange(url, "GET", timeout, gate)
    except sources.FetchError:
        return False
    return _is_challenge(status, headers)


def read_headers(url: str, timeout: float = sources.HEADER_TIMEOUT_SECONDS, gate=None) -> dict:
    """HEAD, then GET headers. Reject a Cloudflare challenge instead of storing its size.

    Usable responses come from check_sources.fetch_header_metadata so the fallback
    and User-Agent stay the same as the SWD light patrol.
    """
    if _probe_challenge(url, timeout, gate):
        raise sources.FetchError(url, CHALLENGE_NOTE)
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


def _tidy_reason(reason: str) -> str:
    """fetch_header_metadata already prefixes the GET error with the method."""
    return reason.replace("；GET GET ", "；GET ")


def _is_jitter(saved: dict, live: dict, verdict: dict) -> bool:
    changes = verdict.get("changes") or []
    if {change.get("field") for change in changes} != {"lastModified"}:
        return False
    old = sources.clean_metadata(saved)
    new = sources.clean_metadata(live)
    # Same Content-Length, including both sides having no length at all.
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


def evaluate(
    official: list[dict],
    saved_entries: list[dict],
    live_meta: dict[str, dict],
    errors: dict[str, str],
) -> dict:
    """Compare the catalogue hrefs and header baseline. Exact URL strings, no normalisation."""
    saved_by_url = {}
    saved_urls: list[str] = []
    for entry in saved_entries:
        if not isinstance(entry, dict):
            continue
        url = entry.get("url")
        if not isinstance(url, str) or url in saved_by_url:
            continue
        saved_by_url[url] = entry
        saved_urls.append(url)

    official_urls = [item["url"] for item in official]
    official_set = set(official_urls)
    added = [url for url in official_urls if url not in saved_by_url]
    removed = [url for url in saved_urls if url not in official_set]
    findings = []
    for item in official:
        url = item["url"]
        if url in added:
            findings.append({
                "url": url,
                "id": item["id"],
                "org": item["org"],
                "title": item["title"],
                "status": "added",
                "material": True,
                "changes": [],
                "reason": "added",
            })
            continue
        saved = saved_by_url[url]
        if url in errors:
            verdict = classify_fetch(saved, errors[url])
        elif url not in live_meta:
            verdict = classify_fetch(saved, "沒有讀到標頭")
        else:
            verdict = classify_headers(saved, live_meta.get(url))
        findings.append({
            "url": url,
            "id": item["id"],
            "org": item["org"],
            "title": item["title"],
            **verdict,
        })
    material = bool(added or removed or any(item["material"] for item in findings))
    return {
        "added": added,
        "removed": removed,
        "findings": findings,
        "material": material,
        "saved_by_url": saved_by_url,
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
        "org": item["org"],
        "title": item["title"],
        "url": item["url"],
        "lastModified": cleaned["lastModified"],
        "etag": cleaned["etag"],
        "contentLength": cleaned["contentLength"],
        "note": note,
    }


def dump_manifest(path: Path, entries: list[dict]) -> None:
    if manifest_is_swd(path):
        raise RuntimeError("拒絕寫入 scripts/source-manifest.json")
    payload = {
        "about": "搵輔助工具官方網址的標頭基準。只收 src/data/mobility.json sources[]，不收 uLifestyle 參考攻略。",
        "entries": entries,
    }
    path.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def load_saved_entries(path: Path) -> list[dict]:
    data = json.loads(path.read_text(encoding="utf-8"))
    entries = data.get("entries") if isinstance(data, dict) else None
    if not isinstance(entries, list):
        return []
    return [entry for entry in entries if isinstance(entry, dict)]


def _print_finding(finding: dict, saved: dict | None, live: dict | None) -> None:
    status = finding["status"]
    url = finding["url"]
    if status == "added":
        return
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


def _print_report(official: list[dict], report: dict, live_meta: dict[str, dict], fallbacks: list[str]) -> None:
    print("搵輔助工具 — 官方來源巡查")
    print("對照 src/data/mobility.json 的 sources[] 同 scripts/mobility-source-manifest.json。")
    print("uLifestyle 參考攻略不在這份清單。")
    print("同一網址會用 HTTP 標頭（Last-Modified、ETag、Content-Length）睇檔案有冇被換走。")
    print(f"\n目錄 {len(official)} 個官方網址，基準清單 {len(report['saved_by_url'])} 個")
    if report["added"]:
        print("  新增：")
        for url in report["added"]:
            print("   +", url)
    if report["removed"]:
        print("  消失：")
        for url in report["removed"]:
            print("   -", url)
    if not report["added"] and not report["removed"]:
        print("  官方網址沒有增刪")

    saved_by_url = report["saved_by_url"]
    quiet = 0
    for finding in report["findings"]:
        url = finding["url"]
        if finding["status"] == "match":
            quiet += 1
            continue
        if finding["status"] == "added":
            continue
        print(f"\n[{finding['org']}] {finding['title']}")
        _print_finding(finding, saved_by_url.get(url), live_meta.get(url))
    if quiet:
        print(f"\n其餘 {quiet} 個網址的可比較標頭沒有變動")
    for url in fallbacks:
        print(f"注意：HEAD 失敗，已改用 GET 讀標頭：{url}")
    if report["material"]:
        print("\n有變動。請人工核對官方頁同價目表，再考慮更新 src/data/mobility.json。")
        print("本腳本不會自動修改 src/data/mobility.json，亦不會部署網站。")
        return
    warned = any(item["status"] not in {"match", "added"} for item in report["findings"])
    if warned or report["findings"] and quiet != len(report["findings"]):
        print("\n官方網址同可比較的檔案標頭都同基準清單一致。有部分網址因為沒有可比較標頭，或 Last-Modified 只差幾秒，而跳過。")
        return
    print("\n官方網址同檔案標頭都與基準清單一致。")


def main(
    argv: list[str] | None = None,
    *,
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

    if write and manifest_is_swd(manifest_path):
        print("拒絕寫入 scripts/source-manifest.json。搵輔助工具的基準只寫入 mobility-source-manifest.json。")
        return 1

    try:
        official = load_official_sources(catalogue_path)
    except (OSError, json.JSONDecodeError) as exc:
        print(f"錯誤：讀不到目錄 {catalogue_path} ({exc})")
        return 1
    if not official:
        print("錯誤：src/data/mobility.json 的 sources[] 沒有官方網址，未寫入基準清單。")
        return 1

    urls = [item["url"] for item in official]
    print(f"正在讀取 {len(urls)} 個搵輔助工具官方網址的標頭（HEAD，失敗才改讀 GET 標頭）…")
    live_meta, file_errors, fallbacks = sources.collect_file_metadata(
        urls,
        workers=workers,
        interval=interval,
        fetch_meta=fetch_meta,
    )
    errors = {url: reason for url, reason in file_errors}

    if write:
        entries = [
            entry_payload(item, live_meta.get(item["url"]), _note_for(item["url"], live_meta, errors))
            for item in official
        ]
        dump_manifest(manifest_path, entries)
        print(f"已寫入 {manifest_path}（搵輔助工具官方網址標頭）")
        for url in fallbacks:
            print(f"注意：HEAD 失敗，已改用 GET 讀標頭：{url}")
        for item in entries:
            if item["note"]:
                print(f"注意：未能讀到可用標頭：{item['url']}（{item['note']}）")
        return 0

    if not manifest_path.exists():
        print("找不到 scripts/mobility-source-manifest.json。可先執行：python3 scripts/check_mobility_sources.py --write-manifest")
        return 1
    try:
        saved_entries = load_saved_entries(manifest_path)
    except (OSError, json.JSONDecodeError) as exc:
        print(f"錯誤：讀不到基準清單 {manifest_path} ({exc})")
        return 1

    report = evaluate(official, saved_entries, live_meta, errors)
    _print_report(official, report, live_meta, fallbacks)
    return 1 if report["material"] else 0


if __name__ == "__main__":
    sys.exit(main())
