import test from "node:test";
import assert from "node:assert/strict";
import { isSafeUrl, safeHref, getDownloadUrl } from "../src/shared/lib/safeUrl.ts";

test("isSafeUrl allows http, https, mailto and tel URLs", () => {
  for (const url of ["http://example.com", "https://example.com/a", "mailto:a@b.com", "tel:+123"]) {
    assert.equal(isSafeUrl(url), true, url);
  }
});

test("isSafeUrl rejects dangerous schemes case-insensitively", () => {
  for (const url of [
    "javascript:alert(1)",
    " JavaScript:alert(1)",
    "data:text/html,<h1>x</h1>",
    "vbscript:msgbox(1)",
    "file:///etc/passwd",
    "blob:https://example.com/id",
  ]) {
    assert.equal(isSafeUrl(url), false, url);
  }
});

test("isSafeUrl rejects empty, whitespace and non-string values", () => {
  assert.equal(isSafeUrl(""), false);
  assert.equal(isSafeUrl("   "), false);
  assert.equal(isSafeUrl(null), false);
  assert.equal(isSafeUrl(42), false);
});

test("isSafeUrl allows relative paths and hash links", () => {
  assert.equal(isSafeUrl("/competitions/1"), true);
  assert.equal(isSafeUrl("#section"), true);
  assert.equal(isSafeUrl("../page?x=1"), true);
});

test("safeHref returns fallback for unsafe URLs", () => {
  assert.equal(safeHref("javascript:alert(1)"), "#");
  assert.equal(safeHref("javascript:alert(1)", "/fallback"), "/fallback");
});

test("safeHref returns the original URL when safe", () => {
  assert.equal(safeHref("https://example.com"), "https://example.com");
});

test("getDownloadUrl preserves data URLs", () => {
  assert.equal(getDownloadUrl("data:image/png;base64,AAAA"), "data:image/png;base64,AAAA");
});

test("getDownloadUrl rewrites own-host upload URLs to relative API path", () => {
  assert.equal(
    getDownloadUrl("https://competitions.exoquest.dev/api/uploads/file%201.pdf"),
    "/api/uploads/file%201.pdf"
  );
  assert.equal(
    getDownloadUrl("https://localhost:3002/uploads/challenge.zip"),
    "/api/uploads/challenge.zip"
  );
});

test("getDownloadUrl leaves external URLs untouched", () => {
  assert.equal(
    getDownloadUrl("https://drive.google.com/file/d/abc/view"),
    "https://drive.google.com/file/d/abc/view"
  );
});

test("getDownloadUrl builds upload path from bare filename", () => {
  assert.equal(getDownloadUrl("my file.txt"), "/api/uploads/my%20file.txt");
});

test("getDownloadUrl returns hash for empty input", () => {
  assert.equal(getDownloadUrl(""), "#");
});
