#!/usr/bin/env python3
"""Offline checks for the 搵輔助工具 official-URL patrol."""

from __future__ import annotations

import io
import json
import tempfile
import threading
import unittest
import urllib.parse
from contextlib import redirect_stdout
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

import check_mobility_sources as mobility
import check_sources as sources

ROOT = Path(__file__).resolve().parents[1]
GUIDE = "https://hk.ulifestyle.com.hk/topic/detail/20120345"

# Exact hrefs from src/data/mobility.json sources[] on the seeded commit.
EXPECTED = (
    "https://www.redcross.org.hk/tc/community_healthcare/mobility_equip/intro_me.html",
    "https://www.redcross.org.hk/tc/community_healthcare/mobility_equip/door_to_door.html",
    "https://www.redcross.org.hk/tc/community_healthcare/mobility_equip/location.html",
    "https://ageathome.hk/rental-target-users-service-inquiry/",
    "https://ageathome.hk/wp-content/uploads/2024/09/20261021_%E5%99%A8%E6%9D%90%E6%9C%88%E7%A7%9F%E5%83%B9%E7%9B%AE%E8%A1%A8.pdf",
    "https://www.hkwheelchair.org.hk/services?pid=33",
    "https://www.hkwheelchair.org.hk/services?pid=91",
    "https://seating.sahk1963.org.hk/b5_service.php?id=8",
    "https://seating.sahk1963.org.hk/uploads/form/_%E6%96%B0_4_RS_%E7%A7%9F%E9%87%91%E6%94%B6%E8%B2%BB%E8%A1%A8_2026.01_c.pdf",
    "https://hkphab.org.hk/wp-content/uploads/2021/05/wheelchair_app_t.pdf",
    "https://sws.caritas.org.hk/carer/",
    "https://www.emv.org.hk/service/detail/11/",
    "https://www.hkrehabright.org/en/%E5%89%AF%E6%9C%AC-%E5%BE%A9%E5%BA%B7%E5%99%A8%E6%9D%90%E7%A7%9F%E5%80%9F%E7%94%B3%E8%AB%8B",
    "https://www.hkrehabright.org/_files/ugd/fb7b96_9dd068738e1349a0b96adffb401fb891.pdf",
    "https://4limb.org/%E7%B0%A1%E4%BB%8B/%E6%9C%8D%E5%8B%99/rehabilitationresources/",
    "https://www.healthyhkec.org/resources/tips/wheelchair/",
    "https://www.healthyhkec.org/resources/tips/wheelchair/wheelchair.pdf",
    "https://www.healthyhkec.org/resources/tips/equipment/",
    "https://www.healthyhkec.org/resources/tips/equipment/equipment.pdf",
)

PDF = EXPECTED[4]
OTHER = "https://ageathome.hk/wp-content/uploads/2024/09/replacement-fee.pdf"


def meta(last_modified=None, etag=None, content_length=None) -> dict:
    return {"lastModified": last_modified, "etag": etag, "contentLength": content_length}


def saved_entry(url: str = PDF, **overrides) -> dict:
    record = {
        "id": "ahome-fee",
        "org": "賽馬會 a 家",
        "title": "賽馬會 a 家器材月租價目表（檔名 2026-10-21）",
        "url": url,
        "lastModified": "Wed, 15 Oct 2025 02:07:47 GMT",
        "etag": None,
        "contentLength": 10,
        "note": None,
    }
    record.update(overrides)
    return record


class OfficialUrlTests(unittest.TestCase):
    def test_nineteen_official_urls_are_the_catalogue_sources(self) -> None:
        catalogue = json.loads((ROOT / "src" / "data" / "mobility.json").read_text(encoding="utf-8"))
        hrefs = [item["href"] for item in catalogue["sources"]]
        self.assertEqual(hrefs, list(EXPECTED))
        self.assertEqual(len(EXPECTED), 19)
        self.assertEqual(len(set(EXPECTED)), 19)
        loaded = mobility.load_official_sources()
        self.assertEqual([item["url"] for item in loaded], list(EXPECTED))
        self.assertNotIn(GUIDE, hrefs)
        self.assertNotIn(GUIDE, [item["url"] for item in loaded])
        self.assertNotIn("ulifestyle", json.dumps(loaded).lower())

    def test_committed_manifest_lists_those_urls_and_not_the_guide(self) -> None:
        text = (ROOT / "scripts" / "mobility-source-manifest.json").read_text(encoding="utf-8")
        manifest = json.loads(text)
        urls = [item["url"] for item in manifest["entries"]]
        self.assertEqual(urls, list(EXPECTED))
        self.assertNotIn("hubs", manifest)
        self.assertNotIn("links", manifest)
        self.assertNotIn("files", manifest)
        self.assertNotIn(GUIDE, urls)
        self.assertNotIn(GUIDE, text)
        for entry in manifest["entries"]:
            self.assertIn("lastModified", entry)
            self.assertIn("etag", entry)
            self.assertIn("contentLength", entry)
            self.assertIn("org", entry)

    def test_guide_url_is_excluded_even_if_copied_into_sources(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "mobility.json"
            path.write_text(json.dumps({
                "guideUrl": GUIDE,
                "guideLabel": "參考攻略",
                "sources": [
                    {"id": "ahome-fee", "title": "價目表", "href": PDF},
                    {"id": "guide", "title": "參考攻略", "href": GUIDE},
                ],
            }), encoding="utf-8")
            loaded = mobility.load_official_sources(path)
        self.assertEqual([item["url"] for item in loaded], [PDF])


class ClassifyTests(unittest.TestCase):
    def test_content_length_change_is_material(self) -> None:
        verdict = mobility.classify_headers(
            meta("Wed, 15 Oct 2025 02:07:47 GMT", None, 10),
            meta("Wed, 15 Oct 2025 02:07:47 GMT", None, 11),
        )
        self.assertEqual(verdict["status"], "changed")
        self.assertTrue(verdict["material"])
        self.assertEqual(verdict["changes"][0]["field"], "contentLength")

    def test_last_modified_plus_size_change_is_material(self) -> None:
        verdict = mobility.classify_headers(
            meta("Wed, 15 Oct 2025 02:07:47 GMT", None, 10),
            meta("Thu, 16 Oct 2025 02:07:47 GMT", None, 99),
        )
        fields = {change["field"] for change in verdict["changes"]}
        self.assertEqual(fields, {"lastModified", "contentLength"})
        self.assertTrue(verdict["material"])

    def test_second_level_jitter_without_content_length_is_not_material(self) -> None:
        verdict = mobility.classify_headers(
            meta("Wed, 15 Oct 2025 02:07:47 GMT", None, None),
            meta("Wed, 15 Oct 2025 02:07:48 GMT", None, None),
        )
        self.assertEqual(verdict["status"], "jitter")
        self.assertFalse(verdict["material"])

    def test_larger_last_modified_move_without_content_length_is_material(self) -> None:
        verdict = mobility.classify_headers(
            meta("Wed, 15 Oct 2025 02:07:47 GMT", None, None),
            meta("Wed, 15 Oct 2025 03:07:47 GMT", None, None),
        )
        self.assertEqual(verdict["status"], "changed")
        self.assertTrue(verdict["material"])

    def test_second_level_jitter_with_same_length_is_not_material(self) -> None:
        verdict = mobility.classify_headers(
            meta("Wed, 15 Oct 2025 02:07:47 GMT", None, 10),
            meta("Wed, 15 Oct 2025 02:08:46 GMT", None, 10),
        )
        self.assertEqual(verdict["status"], "jitter")
        self.assertFalse(verdict["material"])
        self.assertEqual(verdict["reason"], "last_modified_jitter")

    def test_last_modified_change_of_a_minute_or_more_stays_material(self) -> None:
        verdict = mobility.classify_headers(
            meta("Wed, 15 Oct 2025 02:07:47 GMT", None, 10),
            meta("Wed, 15 Oct 2025 02:08:47 GMT", None, 10),
        )
        self.assertEqual(verdict["status"], "changed")
        self.assertTrue(verdict["material"])

    def test_etag_change_is_not_hidden_by_jitter(self) -> None:
        verdict = mobility.classify_headers(
            meta("Wed, 15 Oct 2025 02:07:47 GMT", '"old"', 10),
            meta("Wed, 15 Oct 2025 02:07:48 GMT", '"new"', 10),
        )
        self.assertEqual(verdict["status"], "changed")
        self.assertTrue(verdict["material"])

    def test_html_without_comparable_headers_is_not_material(self) -> None:
        verdict = mobility.classify_headers(meta(), meta())
        self.assertEqual(verdict["status"], "skip")
        self.assertFalse(verdict["material"])

    def test_headers_that_disappear_are_material(self) -> None:
        verdict = mobility.classify_headers(meta("Wed, 15 Oct 2025 02:07:47 GMT", None, 10), meta())
        self.assertEqual(verdict["status"], "headers_gone")
        self.assertTrue(verdict["material"])

    def test_new_404_after_usable_headers_is_material(self) -> None:
        verdict = mobility.classify_fetch(saved_entry(), "HTTP 404")
        self.assertEqual(verdict["status"], "missing")
        self.assertTrue(verdict["material"])

    def test_repeated_block_without_usable_headers_is_not_material(self) -> None:
        saved = saved_entry(lastModified=None, etag=None, contentLength=None, note=mobility.CHALLENGE_NOTE)
        verdict = mobility.classify_fetch(saved, mobility.CHALLENGE_NOTE)
        self.assertEqual(verdict["status"], "skip")
        self.assertFalse(verdict["material"])
        self.assertNotIn("12345", mobility.CHALLENGE_NOTE)

    def test_no_overlap_is_not_material(self) -> None:
        verdict = mobility.classify_headers(meta(etag='"only-old"'), meta(content_length=10))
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
            self.send_header("Last-Modified", "Wed, 15 Oct 2025 02:07:47 GMT")
            self.send_header("ETag", '"abc"')
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            if include_body:
                self.wfile.write(body)
            return
        if path == "/challenge":
            self.send_response(403)
            self.send_header("cf-mitigated", "challenge")
            self.send_header("Content-Length", "12345")
            self.send_header("Content-Type", "text/html")
            self.end_headers()
            if include_body:
                self.wfile.write(b"<html>challenge</html>")
            return
        if path == "/challenge-ok":
            self.send_response(200)
            self.send_header("cf-mitigated", "challenge")
            self.send_header("Content-Length", "54321")
            self.send_header("Content-Type", "text/html")
            self.end_headers()
            if include_body:
                self.wfile.write(b"<html>challenge</html>")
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
        parsed = mobility.read_headers(self.base + "/ok", timeout=5)
        self.assertEqual(parsed["contentLength"], 5)
        self.assertEqual(parsed["etag"], '"abc"')
        agents = {event[2] for event in self.httpd.events}
        self.assertEqual(agents, {sources.UA})
        self.assertIn("find-service/0.1", sources.UA)
        self.assertNotIn(("GET", "/ok"), [(event[0], event[1]) for event in self.httpd.events])

    def test_challenge_page_size_is_not_returned(self) -> None:
        for path in ("/challenge", "/challenge-ok"):
            with self.subTest(path=path):
                with self.assertRaises(sources.FetchError) as caught:
                    mobility.read_headers(self.base + path, timeout=5)
                self.assertIn("Cloudflare challenge", caught.exception.reason)
                self.assertNotIn("12345", caught.exception.reason)
                self.assertNotIn("54321", caught.exception.reason)

    def test_missing_file_raises_without_a_body_length(self) -> None:
        with self.assertRaises(sources.FetchError) as caught:
            mobility.read_headers(self.base + "/missing", timeout=5)
        self.assertIn("HTTP 404", caught.exception.reason)
        self.assertNotIn("Content-Length", caught.exception.reason)


class ReportTests(unittest.TestCase):
    def setUp(self) -> None:
        self._tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self._tmp.cleanup)
        self.directory = Path(self._tmp.name)
        self.manifest = self.directory / "mobility-source-manifest.json"
        self.catalogue = self.directory / "mobility.json"
        self.swd = ROOT / "scripts" / "source-manifest.json"
        self.swd_before = self.swd.read_bytes()

    def tearDown(self) -> None:
        self.assertEqual(self.swd.read_bytes(), self.swd_before)

    def _catalogue(self, hrefs: list[str], extra: list[dict] | None = None) -> None:
        sources_list = [{"id": "ahome-fee", "title": "價目表", "href": href} for href in hrefs]
        if extra:
            sources_list.extend(extra)
        self.catalogue.write_text(json.dumps({
            "guideUrl": GUIDE,
            "guideLabel": "參考攻略",
            "sources": sources_list,
        }), encoding="utf-8")

    def _run(
        self,
        argv: list[str],
        live: dict[str, dict] | None = None,
        errors: dict[str, str] | None = None,
        manifest_path: Path | None = None,
    ) -> tuple[int, str]:
        errors = errors or {}
        seen: list[str] = []

        def fetch_meta(url: str, timeout: float = 20, gate=None) -> dict:
            if gate is not None:
                gate.wait()
            seen.append(url)
            if url in errors:
                raise sources.FetchError(url, errors[url])
            return (live or {}).get(url, meta("Wed, 15 Oct 2025 02:07:47 GMT", None, 10))

        self.seen = seen
        stdout = io.StringIO()
        with redirect_stdout(stdout):
            code = mobility.main(
                argv,
                fetch_meta=fetch_meta,
                manifest_path=manifest_path or self.manifest,
                catalogue_path=self.catalogue,
                workers=2,
                interval=0,
            )
        return code, stdout.getvalue()

    def test_matching_headers_exit_zero(self) -> None:
        self._catalogue([PDF])
        self.manifest.write_text(json.dumps({"entries": [saved_entry()]}), encoding="utf-8")
        code, output = self._run([])
        self.assertEqual(code, 0, output)
        self.assertIn("官方網址同檔案標頭都與基準清單一致", output)
        self.assertNotIn(GUIDE, self.seen)

    def test_size_change_tells_operator_to_update_mobility_json(self) -> None:
        self._catalogue([PDF])
        self.manifest.write_text(json.dumps({"entries": [saved_entry()]}), encoding="utf-8")
        code, output = self._run([], {PDF: meta("Wed, 15 Oct 2025 02:07:47 GMT", None, 99)})
        self.assertEqual(code, 1, output)
        self.assertIn("contentLength", output)
        self.assertIn("src/data/mobility.json", output)
        self.assertNotIn("build_directory", output)

    def test_jitter_exits_zero(self) -> None:
        self._catalogue([PDF])
        self.manifest.write_text(json.dumps({"entries": [saved_entry()]}), encoding="utf-8")
        code, output = self._run([], {PDF: meta("Wed, 15 Oct 2025 02:07:50 GMT", None, 10)})
        self.assertEqual(code, 0, output)
        self.assertIn("不當作有變動", output)
        self.assertNotIn("build_directory", output)

    def test_missing_headers_on_html_exit_zero(self) -> None:
        page = EXPECTED[0]
        self._catalogue([page])
        entry = saved_entry(page, lastModified=None, etag=None, contentLength=None, note=mobility.NO_HEADER_NOTE)
        self.manifest.write_text(json.dumps({"entries": [entry]}), encoding="utf-8")
        code, output = self._run([], {page: meta()})
        self.assertEqual(code, 0, output)
        self.assertIn("沒有可比較標頭，跳過", output)

    def test_disappeared_headers_exit_one(self) -> None:
        self._catalogue([PDF])
        self.manifest.write_text(json.dumps({"entries": [saved_entry()]}), encoding="utf-8")
        code, output = self._run([], {PDF: meta()})
        self.assertEqual(code, 1, output)
        self.assertIn("今次沒有可用標頭", output)
        self.assertIn("src/data/mobility.json", output)
        self.assertNotIn("build_directory", output)

    def test_fetch_error_and_404_are_material_after_a_usable_baseline(self) -> None:
        self._catalogue([PDF])
        self.manifest.write_text(json.dumps({"entries": [saved_entry()]}), encoding="utf-8")
        code, output = self._run([], errors={PDF: "HTTP 404"})
        self.assertEqual(code, 1, output)
        self.assertIn("HTTP 404", output)
        self.assertIn("src/data/mobility.json", output)

    def test_repeated_challenge_is_not_material(self) -> None:
        page = EXPECTED[0]
        self._catalogue([page])
        entry = saved_entry(page, lastModified=None, etag=None, contentLength=None, note=mobility.CHALLENGE_NOTE)
        self.manifest.write_text(json.dumps({"entries": [entry]}), encoding="utf-8")
        code, output = self._run([], errors={page: mobility.CHALLENGE_NOTE})
        self.assertEqual(code, 0, output)
        self.assertIn("不當作有變動", output)
        self.assertNotIn("12345", output)

    def test_added_and_removed_urls_are_material(self) -> None:
        self._catalogue([PDF, OTHER])
        self.manifest.write_text(json.dumps({"entries": [saved_entry(), saved_entry(EXPECTED[9])]}), encoding="utf-8")
        code, output = self._run([])
        self.assertEqual(code, 1, output)
        self.assertIn("新增", output)
        self.assertIn(OTHER, output)
        self.assertIn("消失", output)
        self.assertIn(EXPECTED[9], output)
        self.assertIn("src/data/mobility.json", output)
        self.assertNotIn("build_directory", output)

    def test_write_does_not_rewrite_swd_manifest(self) -> None:
        self._catalogue([PDF])
        swd_copy = self.directory / "source-manifest.json"
        swd_copy.write_text('{"hubs": {"keep": true}, "links": {}, "files": {}}\n', encoding="utf-8")
        code, output = self._run(["--write-manifest"], manifest_path=swd_copy)
        self.assertEqual(code, 1, output)
        self.assertIn("拒絕寫入", output)
        self.assertEqual(swd_copy.read_text(encoding="utf-8"), '{"hubs": {"keep": true}, "links": {}, "files": {}}\n')
        self.assertFalse(self.manifest.exists())

        code, output = self._run(
            ["--write-manifest"],
            {PDF: meta("Wed, 15 Oct 2025 02:07:47 GMT", None, 10)},
            errors={},
        )
        self.assertEqual(code, 0, output)
        self.assertNotIn("build_directory", output)
        saved = json.loads(self.manifest.read_text(encoding="utf-8"))
        self.assertEqual(saved["entries"][0]["url"], PDF)
        self.assertEqual(saved["entries"][0]["contentLength"], 10)
        self.assertNotIn("hubs", saved)
        self.assertNotIn(GUIDE, [item["url"] for item in saved["entries"]])
        self.assertEqual(self.swd.read_bytes(), self.swd_before)
        with self.assertRaises(RuntimeError):
            mobility.dump_manifest(self.swd, [])
        self.assertEqual(self.swd.read_bytes(), self.swd_before)

    def test_write_records_a_block_without_a_challenge_length(self) -> None:
        page = EXPECTED[0]
        self._catalogue([page])
        code, output = self._run(["--write-manifest"], errors={page: mobility.CHALLENGE_NOTE})
        self.assertEqual(code, 0, output)
        saved = json.loads(self.manifest.read_text(encoding="utf-8"))
        entry = saved["entries"][0]
        self.assertEqual(entry["url"], page)
        self.assertIsNone(entry["contentLength"])
        self.assertIsNone(entry["lastModified"])
        self.assertIsNone(entry["etag"])
        self.assertEqual(entry["note"], mobility.CHALLENGE_NOTE)
        self.assertNotIn("12345", json.dumps(saved))

    def test_swd_dump_helper_is_not_used_for_mobility_write(self) -> None:
        self._catalogue([PDF])
        called = {"dump": 0}
        original = sources.dump_manifest

        def boom(*args, **kwargs):
            called["dump"] += 1
            raise AssertionError("SWD dump_manifest must not run")

        sources.dump_manifest = boom
        try:
            code, output = self._run(["--write-manifest"], {PDF: meta(content_length=10)})
        finally:
            sources.dump_manifest = original
        self.assertEqual(code, 0, output)
        self.assertEqual(called["dump"], 0)
        self.assertTrue(self.manifest.exists())


if __name__ == "__main__":
    unittest.main()
