#!/usr/bin/env python3
"""Offline checks for the 搵社區券服務 hub and district-PDF patrol."""

from __future__ import annotations

import io
import json
import tempfile
import threading
import time
import unittest
import urllib.parse
from contextlib import redirect_stdout
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

import check_sources as sources
import check_voucher_sources as voucher

ROOT = Path(__file__).resolve().parents[1]
CATALOGUE = json.loads((ROOT / "src" / "data" / "voucher.json").read_text(encoding="utf-8"))
HUB_URL = CATALOGUE["sourcePage"]
DISTRICTS = CATALOGUE["districts"]
PDFS = [item["pdfUrl"] for item in DISTRICTS]
EASTERN = PDFS[0]
REPLACEMENT = EASTERN.replace("/10.12.2026/", "/01.01.2099/")
WHEN = "Thu, 10 Dec 2026 08:14:36 GMT"
UNIT_INFO = "https://elderlyinfo.swd.gov.hk/tc/content/not-a-district-pdf"


def meta(last_modified=None, etag=None, content_length=None) -> dict:
    return {"lastModified": last_modified, "etag": etag, "contentLength": content_length}


def saved_hub(url: str = HUB_URL, **overrides) -> dict:
    record = {
        "id": "hub",
        "label": voucher.HUB_LABEL,
        "url": url,
        "lastModified": WHEN,
        "etag": None,
        "contentLength": 100,
        "note": None,
    }
    record.update(overrides)
    return record


def saved_district(url: str = EASTERN, **overrides) -> dict:
    record = {
        "id": "eastern",
        "label": "東區",
        "url": url,
        "lastModified": WHEN,
        "etag": None,
        "contentLength": 10,
        "note": None,
    }
    record.update(overrides)
    return record


def hub_html(urls: list[str]) -> str:
    parts = []
    for url in urls:
        href = url[len(sources.SWD):] if url.startswith(sources.SWD) else url
        parts.append(f'<a class="download pdf" href="{href}">PDF版</a>')
    return "".join(parts)


class CatalogueTests(unittest.TestCase):
    def test_eighteen_district_pdfs_come_from_voucher_json(self) -> None:
        self.assertEqual(len(PDFS), 18)
        self.assertEqual(len(set(PDFS)), 18)
        self.assertTrue(all(url.startswith(sources.SWD + "/storage/") for url in PDFS))
        self.assertIn("10.12.2026", EASTERN)
        self.assertIn("%26", PDFS[2])
        hub, loaded = voucher.load_catalogue()
        self.assertEqual(hub, HUB_URL)
        self.assertEqual([item["url"] for item in loaded], PDFS)
        self.assertEqual([item["id"] for item in loaded], [item["id"] for item in DISTRICTS])
        self.assertEqual([item["label"] for item in loaded], [item["label"] for item in DISTRICTS])
        self.assertNotIn(UNIT_INFO, [item["url"] for item in loaded])

    def test_committed_manifest_lists_the_hub_and_those_pdfs(self) -> None:
        text = (ROOT / "scripts" / "voucher-source-manifest.json").read_text(encoding="utf-8")
        manifest = json.loads(text)
        self.assertEqual(set(manifest), {"about", "hub", "districts"})
        self.assertNotIn("hubs", manifest)
        self.assertNotIn("links", manifest)
        self.assertNotIn("files", manifest)
        self.assertNotIn("entries", manifest)
        self.assertIn("搵", manifest["about"])
        self.assertEqual(ord("搵"), 0x6435)
        hub = manifest["hub"]
        self.assertEqual(hub["id"], "hub")
        self.assertEqual(hub["url"], HUB_URL)
        self.assertEqual(hub["label"], voucher.HUB_LABEL)
        districts = manifest["districts"]
        self.assertEqual([item["id"] for item in districts], [item["id"] for item in DISTRICTS])
        self.assertEqual([item["label"] for item in districts], [item["label"] for item in DISTRICTS])
        self.assertEqual([item["url"] for item in districts], PDFS)
        for entry in [hub, *districts]:
            self.assertIsInstance(entry["lastModified"], str)
            self.assertIn("etag", entry)
            self.assertIsInstance(entry["contentLength"], int)
            self.assertGreater(entry["contentLength"], 0)
            self.assertIsNone(entry["note"])
        self.assertNotIn(UNIT_INFO, text)
        self.assertNotIn("infoUrl", text)
        self.assertNotIn("build_directory", text)

    def test_relative_hub_hrefs_round_trip_without_retyping_encodings(self) -> None:
        parts = []
        for url in PDFS:
            self.assertTrue(url.startswith(sources.SWD))
            parts.append(f'<a class="download pdf" href="{url[len(sources.SWD):]}">PDF版</a>')
        parts.append('<a href="/storage/asset/section/736/tc/notes.xlsx">xlsx</a>')
        parts.append('<a href="https://example.com/ignore.docx">doc</a>')
        parts.append(f'<a href="{PDFS[0]}">again</a>')
        found = voucher.pdf_links_from("".join(parts))
        self.assertEqual(found, PDFS)

    def test_units_and_duplicate_pdfs_are_not_extra_sources(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "voucher.json"
            path.write_text(json.dumps({
                "sourcePage": HUB_URL,
                "districts": [
                    {"id": "eastern", "label": "東區", "pdfUrl": EASTERN},
                    {"id": "eastern-again", "label": "東區重複", "pdfUrl": EASTERN},
                ],
                "units": [{"infoUrl": UNIT_INFO, "pdfUrl": REPLACEMENT}],
            }), encoding="utf-8")
            hub, loaded = voucher.load_catalogue(path)
        self.assertEqual(hub, HUB_URL)
        self.assertEqual([item["url"] for item in loaded], [EASTERN])
        self.assertNotIn(UNIT_INFO, json.dumps(loaded))
        self.assertNotIn(REPLACEMENT, [item["url"] for item in loaded])

    def test_public_script_uses_the_voucher_character(self) -> None:
        text = (ROOT / "scripts" / "check_voucher_sources.py").read_text(encoding="utf-8")
        self.assertIn("搵", text)
        self.assertEqual("搵".encode("utf-8"), "\u6435".encode("utf-8"))
        for character in "搜掃揀撿搐擠搕":
            self.assertNotIn(character, text)


class ClassifyTests(unittest.TestCase):
    def test_content_length_change_is_material(self) -> None:
        verdict = voucher.classify_headers(meta(WHEN, None, 10), meta(WHEN, None, 11))
        self.assertEqual(verdict["status"], "changed")
        self.assertTrue(verdict["material"])
        self.assertEqual(verdict["changes"][0]["field"], "contentLength")

    def test_last_modified_plus_size_change_is_material(self) -> None:
        verdict = voucher.classify_headers(meta(WHEN, None, 10), meta("Fri, 11 Dec 2026 08:14:36 GMT", None, 99))
        fields = {change["field"] for change in verdict["changes"]}
        self.assertEqual(fields, {"lastModified", "contentLength"})
        self.assertTrue(verdict["material"])

    def test_second_level_jitter_with_same_length_is_not_material(self) -> None:
        verdict = voucher.classify_headers(
            meta("Thu, 10 Dec 2026 08:14:36 GMT", None, 10),
            meta("Thu, 10 Dec 2026 08:15:35 GMT", None, 10),
        )
        self.assertEqual(verdict["status"], "jitter")
        self.assertFalse(verdict["material"])
        self.assertEqual(verdict["reason"], "last_modified_jitter")

    def test_last_modified_change_of_a_minute_or_more_stays_material(self) -> None:
        verdict = voucher.classify_headers(
            meta("Thu, 10 Dec 2026 08:14:36 GMT", None, 10),
            meta("Thu, 10 Dec 2026 08:15:36 GMT", None, 10),
        )
        self.assertEqual(verdict["status"], "changed")
        self.assertTrue(verdict["material"])

    def test_etag_change_is_not_hidden_by_jitter(self) -> None:
        verdict = voucher.classify_headers(
            meta("Thu, 10 Dec 2026 08:14:36 GMT", '"old"', 10),
            meta("Thu, 10 Dec 2026 08:14:37 GMT", '"new"', 10),
        )
        self.assertEqual(verdict["status"], "changed")
        self.assertTrue(verdict["material"])

    def test_response_without_comparable_headers_is_not_material(self) -> None:
        verdict = voucher.classify_headers(meta(), meta())
        self.assertEqual(verdict["status"], "skip")
        self.assertFalse(verdict["material"])

    def test_headers_that_disappear_are_material(self) -> None:
        verdict = voucher.classify_headers(meta(WHEN, None, 10), meta())
        self.assertEqual(verdict["status"], "headers_gone")
        self.assertTrue(verdict["material"])

    def test_new_404_after_usable_headers_is_material(self) -> None:
        verdict = voucher.classify_fetch(saved_district(), "HTTP 404")
        self.assertEqual(verdict["status"], "missing")
        self.assertTrue(verdict["material"])

    def test_repeated_block_without_usable_headers_is_not_material(self) -> None:
        saved = saved_district(lastModified=None, etag=None, contentLength=None, note="HEAD 失敗")
        verdict = voucher.classify_fetch(saved, "HEAD 失敗")
        self.assertEqual(verdict["status"], "skip")
        self.assertFalse(verdict["material"])
        self.assertEqual(verdict["reason"], "still_unavailable")

    def test_no_overlap_is_not_material(self) -> None:
        verdict = voucher.classify_headers(meta(etag='"only-old"'), meta(content_length=10))
        self.assertEqual(verdict["status"], "skip")
        self.assertEqual(verdict["reason"], "no_overlap")
        self.assertFalse(verdict["material"])


class Handler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def do_HEAD(self) -> None:
        self._respond(include_body=False)

    def do_GET(self) -> None:
        self._respond(include_body=True)

    def _respond(self, include_body: bool) -> None:
        path = urllib.parse.urlparse(self.path).path
        self.server.events.append((self.command, path, self.headers.get("User-Agent")))  # type: ignore[attr-defined]
        if path == "/ok":
            body = b"hello"
            self.send_response(200)
            self.send_header("Last-Modified", WHEN)
            self.send_header("ETag", '"abc"')
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            if include_body:
                self.wfile.write(body)
            return
        if path == "/no-head":
            if self.command == "HEAD":
                self.send_response(405)
                self.send_header("Content-Length", "0")
                self.end_headers()
                return
            self.send_response(200)
            self.send_header("Last-Modified", "Fri, 11 Dec 2026 00:00:00 GMT")
            self.send_header("ETag", '"from-get"')
            self.send_header("Content-Length", "999999")
            self.end_headers()
            time.sleep(2)
            try:
                self.wfile.write(b"x" * 100)
            except (BrokenPipeError, ConnectionResetError, OSError):
                return
            return
        if path == "/missing":
            self.send_response(404)
            self.send_header("Content-Length", "0")
            self.end_headers()
            return
        self.send_response(500)
        self.send_header("Content-Length", "0")
        self.end_headers()

    def log_message(self, fmt: str, *args) -> None:
        return


class HeaderReadTests(unittest.TestCase):
    def setUp(self) -> None:
        self.httpd = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
        self.httpd.daemon_threads = True
        self.httpd.events = []
        self.thread = threading.Thread(target=self.httpd.serve_forever, daemon=True)
        self.thread.start()
        self.base = f"http://127.0.0.1:{self.httpd.server_address[1]}"

    def tearDown(self) -> None:
        self.httpd.shutdown()
        self.httpd.server_close()

    def test_success_reuses_header_fetch_and_user_agent(self) -> None:
        parsed = voucher.read_headers(self.base + "/ok", timeout=5)
        self.assertEqual(parsed["contentLength"], 5)
        self.assertEqual(parsed["etag"], '"abc"')
        agents = {event[2] for event in self.httpd.events}
        self.assertEqual(agents, {sources.UA})
        self.assertIn("find-service/0.1", sources.UA)
        self.assertNotIn(("GET", "/ok"), [(event[0], event[1]) for event in self.httpd.events])

    def test_head_rejection_reads_get_headers_without_the_body(self) -> None:
        started = time.monotonic()
        parsed = voucher.read_headers(self.base + "/no-head", timeout=5)
        elapsed = time.monotonic() - started
        self.assertEqual(parsed["etag"], '"from-get"')
        self.assertEqual(parsed["contentLength"], 999999)
        self.assertLess(elapsed, 1.5)
        commands = [(event[0], event[1]) for event in self.httpd.events]
        self.assertIn(("HEAD", "/no-head"), commands)
        self.assertIn(("GET", "/no-head"), commands)

    def test_missing_file_raises_without_a_body_length(self) -> None:
        with self.assertRaises(sources.FetchError) as caught:
            voucher.read_headers(self.base + "/missing", timeout=5)
        self.assertIn("HTTP 404", caught.exception.reason)
        self.assertNotIn("Content-Length", caught.exception.reason)
        commands = [(event[0], event[1]) for event in self.httpd.events]
        self.assertIn(("HEAD", "/missing"), commands)
        self.assertNotIn(("GET", "/missing"), commands)


class ReportTests(unittest.TestCase):
    def setUp(self) -> None:
        self._tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self._tmp.cleanup)
        self.directory = Path(self._tmp.name)
        self.manifest = self.directory / "voucher-source-manifest.json"
        self.catalogue = self.directory / "voucher.json"
        self.protected = {
            ROOT / "scripts" / "source-manifest.json": None,
            ROOT / "scripts" / "mobility-source-manifest.json": None,
            ROOT / "src" / "data" / "voucher.json": None,
            ROOT / "src" / "data" / "directory.json": None,
            ROOT / "src" / "data" / "mobility.json": None,
        }
        for path in self.protected:
            self.protected[path] = path.read_bytes()

    def tearDown(self) -> None:
        for path, blob in self.protected.items():
            self.assertEqual(path.read_bytes(), blob)

    def _catalogue(self, pdfs: list[str] | None = None) -> None:
        rows = pdfs if pdfs is not None else [EASTERN]
        self.catalogue.write_text(json.dumps({
            "sourcePage": HUB_URL,
            "districts": [
                {"id": "eastern", "label": "東區", "pdfUrl": url} if index == 0 else {"id": f"d{index}", "label": f"區{index}", "pdfUrl": url}
                for index, url in enumerate(rows)
            ],
            "units": [{"infoUrl": UNIT_INFO, "pdfUrl": EASTERN}],
        }), encoding="utf-8")

    def _write_manifest(self, pdfs: list[str] | None = None, hub_overrides: dict | None = None) -> None:
        rows = pdfs if pdfs is not None else [EASTERN]
        districts = []
        for index, url in enumerate(rows):
            districts.append(saved_district(
                url,
                id="eastern" if index == 0 else f"d{index}",
                label="東區" if index == 0 else f"區{index}",
            ))
        payload = {"about": voucher.ABOUT, "hub": saved_hub(**(hub_overrides or {})), "districts": districts}
        self.manifest.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    def _run(
        self,
        argv: list[str],
        html: str | None = None,
        live: dict[str, dict] | None = None,
        errors: dict[str, str] | None = None,
        html_error: BaseException | None = None,
        manifest_path: Path | None = None,
        catalogue_path: Path | None = None,
        fetch_html=None,
    ) -> tuple[int, str]:
        errors = errors or {}
        seen: list[str] = []
        html_seen: list[str] = []

        def default_fetch_html(url: str) -> str:
            html_seen.append(url)
            if html_error is not None:
                raise html_error
            return html if html is not None else hub_html([EASTERN])

        def fetch_meta(url: str, timeout: float = 20, gate=None) -> dict:
            if gate is not None:
                gate.wait()
            seen.append(url)
            if url in errors:
                raise sources.FetchError(url, errors[url])
            return (live or {}).get(url, meta(WHEN, None, 10 if url != HUB_URL else 100))

        self.seen = seen
        self.html_seen = html_seen
        stdout = io.StringIO()
        with redirect_stdout(stdout):
            code = voucher.main(
                argv,
                fetch_html=fetch_html or default_fetch_html,
                fetch_meta=fetch_meta,
                manifest_path=manifest_path or self.manifest,
                catalogue_path=catalogue_path or self.catalogue,
                workers=2,
                interval=0,
            )
        return code, stdout.getvalue()

    def test_matching_links_and_headers_exit_zero(self) -> None:
        self._write_manifest()
        before = self.manifest.read_bytes()
        code, output = self._run([], hub_html([EASTERN]))
        self.assertEqual(code, 0, output)
        self.assertIn("PDF 連結沒有增刪", output)
        self.assertIn("PDF 連結同檔案標頭都與基準清單一致", output)
        self.assertNotIn("build_directory", output)
        self.assertNotIn(UNIT_INFO, self.seen)
        self.assertEqual(self.html_seen, [HUB_URL])
        self.assertEqual(set(self.seen), {HUB_URL, EASTERN})
        self.assertEqual(len(self.seen), 2)
        self.assertEqual(self.manifest.read_bytes(), before)

    def test_size_change_tells_operator_to_update_voucher_json(self) -> None:
        self._write_manifest()
        before = self.manifest.read_bytes()
        code, output = self._run([], hub_html([EASTERN]), {EASTERN: meta(WHEN, None, 99)})
        self.assertEqual(code, 1, output)
        self.assertIn("contentLength", output)
        self.assertIn("src/data/voucher.json", output)
        self.assertNotIn("build_directory", output)
        self.assertIn("不會自動修改", output)
        self.assertIn("不會部署", output)
        self.assertEqual(self.manifest.read_bytes(), before)

    def test_hub_header_change_is_material_when_pdf_links_match(self) -> None:
        self._write_manifest()
        code, output = self._run([], hub_html([EASTERN]), {HUB_URL: meta(WHEN, None, 250)})
        self.assertEqual(code, 1, output)
        self.assertIn(voucher.HUB_LABEL, output)
        self.assertIn("contentLength", output)
        self.assertIn("PDF 連結沒有增刪", output)
        self.assertIn("src/data/voucher.json", output)

    def test_jitter_exits_zero(self) -> None:
        self._write_manifest()
        code, output = self._run([], hub_html([EASTERN]), {EASTERN: meta("Thu, 10 Dec 2026 08:14:40 GMT", None, 10)})
        self.assertEqual(code, 0, output)
        self.assertIn("不當作有變動", output)
        self.assertNotIn("build_directory", output)

    def test_missing_headers_exit_zero_when_the_baseline_also_has_none(self) -> None:
        self._write_manifest()
        payload = json.loads(self.manifest.read_text(encoding="utf-8"))
        payload["districts"][0]["lastModified"] = None
        payload["districts"][0]["etag"] = None
        payload["districts"][0]["contentLength"] = None
        payload["districts"][0]["note"] = voucher.NO_HEADER_NOTE
        self.manifest.write_text(json.dumps(payload), encoding="utf-8")
        code, output = self._run([], hub_html([EASTERN]), {EASTERN: meta()})
        self.assertEqual(code, 0, output)
        self.assertIn("沒有可比較標頭，跳過", output)

    def test_disappeared_headers_exit_one(self) -> None:
        self._write_manifest()
        code, output = self._run([], hub_html([EASTERN]), {EASTERN: meta()})
        self.assertEqual(code, 1, output)
        self.assertIn("今次沒有可用標頭", output)
        self.assertIn("src/data/voucher.json", output)
        self.assertNotIn("build_directory", output)

    def test_fetch_error_and_404_are_material_after_a_usable_baseline(self) -> None:
        self._write_manifest()
        code, output = self._run([], hub_html([EASTERN]), errors={EASTERN: "HTTP 404"})
        self.assertEqual(code, 1, output)
        self.assertIn("HTTP 404", output)
        self.assertIn("src/data/voucher.json", output)

    def test_repeated_unavailable_is_not_material(self) -> None:
        self._write_manifest()
        payload = json.loads(self.manifest.read_text(encoding="utf-8"))
        payload["districts"][0]["lastModified"] = None
        payload["districts"][0]["etag"] = None
        payload["districts"][0]["contentLength"] = None
        payload["districts"][0]["note"] = "HEAD 失敗"
        self.manifest.write_text(json.dumps(payload), encoding="utf-8")
        code, output = self._run([], hub_html([EASTERN]), errors={EASTERN: "HEAD 失敗"})
        self.assertEqual(code, 0, output)
        self.assertIn("不當作有變動", output)

    def test_added_and_removed_pdf_links_are_material(self) -> None:
        self._write_manifest([EASTERN, PDFS[1]])
        code, output = self._run([], hub_html([EASTERN, REPLACEMENT]))
        self.assertEqual(code, 1, output)
        self.assertIn("新增", output)
        self.assertIn(REPLACEMENT, output)
        self.assertIn("消失", output)
        self.assertIn(PDFS[1], output)
        self.assertIn("src/data/voucher.json", output)
        self.assertNotIn("build_directory", output)
        self.assertNotIn(REPLACEMENT, self.seen)

    def test_hub_download_failure_does_not_pretend_every_pdf_disappeared(self) -> None:
        self._write_manifest()
        code, output = self._run([], html_error=OSError("timed out"))
        self.assertEqual(code, 1, output)
        self.assertIn("下載 hub 失敗", output)
        self.assertIn("不會比較 PDF 連結", output)
        self.assertNotIn("消失", output)
        self.assertIn("src/data/voucher.json", output)

    def test_write_does_not_rewrite_other_manifests_or_download_html(self) -> None:
        self._catalogue([EASTERN])
        swd_copy = self.directory / "source-manifest.json"
        mobility_copy = self.directory / "mobility-source-manifest.json"
        data_copy = self.directory / "directory.json"
        swd_copy.write_text('{"hubs": {"keep": true}, "links": {}, "files": {}}\n', encoding="utf-8")
        mobility_copy.write_text('{"about": "keep", "entries": []}\n', encoding="utf-8")
        data_copy.write_text("{}\n", encoding="utf-8")

        def boom_html(url: str) -> str:
            raise AssertionError("write must not download the hub page")

        for path in (swd_copy, mobility_copy, data_copy):
            before = path.read_text(encoding="utf-8")
            code, output = self._run(["--write-manifest"], manifest_path=path, fetch_html=boom_html)
            self.assertEqual(code, 1, output)
            self.assertIn("拒絕寫入", output)
            self.assertEqual(path.read_text(encoding="utf-8"), before)
        self.assertFalse(self.manifest.exists())

        code, output = self._run(
            ["--write-manifest"],
            live={HUB_URL: meta(WHEN, None, 100), EASTERN: meta(WHEN, '"pdf"', 10)},
            fetch_html=boom_html,
        )
        self.assertEqual(code, 0, output)
        self.assertNotIn("build_directory", output)
        self.assertEqual(self.html_seen, [])
        saved = json.loads(self.manifest.read_text(encoding="utf-8"))
        self.assertEqual(saved["hub"]["url"], HUB_URL)
        self.assertEqual(saved["hub"]["contentLength"], 100)
        self.assertEqual(saved["districts"][0]["url"], EASTERN)
        self.assertEqual(saved["districts"][0]["contentLength"], 10)
        self.assertEqual(saved["districts"][0]["etag"], '"pdf"')
        self.assertNotIn("hubs", saved)
        self.assertNotIn("entries", saved)
        self.assertNotIn(UNIT_INFO, json.dumps(saved))
        self.assertNotIn(REPLACEMENT, json.dumps(saved))

    def test_write_records_a_block_without_inventing_a_length(self) -> None:
        self._catalogue([EASTERN])

        def boom_html(url: str) -> str:
            raise AssertionError("write must not download the hub page")

        code, output = self._run(["--write-manifest"], errors={EASTERN: "HEAD HTTP 500；GET HTTP 500"}, fetch_html=boom_html)
        self.assertEqual(code, 0, output)
        saved = json.loads(self.manifest.read_text(encoding="utf-8"))
        entry = saved["districts"][0]
        self.assertEqual(entry["url"], EASTERN)
        self.assertIsNone(entry["contentLength"])
        self.assertIsNone(entry["lastModified"])
        self.assertIsNone(entry["etag"])
        self.assertIn("HTTP 500", entry["note"])

    def test_swd_dump_helper_is_not_used(self) -> None:
        self._catalogue([EASTERN])
        called = {"dump": 0}
        original = sources.dump_manifest

        def boom(*args, **kwargs):
            called["dump"] += 1
            raise AssertionError("SWD dump_manifest must not run")

        sources.dump_manifest = boom
        try:
            code, output = self._run(["--write-manifest"], {EASTERN: meta(content_length=10), HUB_URL: meta(content_length=100)})
        finally:
            sources.dump_manifest = original
        self.assertEqual(code, 0, output)
        self.assertEqual(called["dump"], 0)
        self.assertTrue(self.manifest.exists())
        with self.assertRaises(RuntimeError):
            voucher.dump_manifest(ROOT / "scripts" / "source-manifest.json", saved_hub(), [])
        with self.assertRaises(RuntimeError):
            voucher.dump_manifest(ROOT / "scripts" / "mobility-source-manifest.json", saved_hub(), [])
        with self.assertRaises(RuntimeError):
            voucher.dump_manifest(ROOT / "src" / "data" / "voucher.json", saved_hub(), [])

    def test_readme_describes_the_separate_check_and_not_the_evening_run(self) -> None:
        readme = (ROOT / "README.md").read_text(encoding="utf-8")
        self.assertNotIn("這批區份 PDF 不納入平日來源巡查", readme)
        start = readme.index("## 搵社區券服務")
        end = readme.index("## 限制")
        section = readme[start:end]
        self.assertIn("scripts/check_voucher_sources.py", section)
        self.assertIn("scripts/voucher-source-manifest.json", section)
        self.assertIn("不會自動更新", section)
        self.assertIn("Live", section)
        self.assertIn("尚未加入現時平日", section)
        self.assertIn("check_sources.py", section)
        self.assertIn("check_mobility_sources.py", section)
        for character in "搜掃揀撿搐擠搕":
            self.assertNotIn(character, section)
        self.assertIn("\u6435", section)
        patrol = readme[readme.index("## 平日來源巡查"):readme.index("## 搵輔助工具")]
        self.assertIn("check_voucher_sources.py", patrol)
        self.assertIn("還沒有跑這份腳本", patrol)
        self.assertIn("scripts/check_mobility_sources.py", patrol)


if __name__ == "__main__":
    unittest.main()
