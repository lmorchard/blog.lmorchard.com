import test from "node:test";
import assert from "node:assert/strict";

import { normalizeAttributeAmpersands } from "./html-normalize.js";

test("decodes &amp; inside a double-quoted attribute value", () => {
  assert.equal(
    normalizeAttributeAmpersands('<div class="callout"><a href="https://example.com/q?a=1&amp;b=2">x</a></div>'),
    '<div class="callout"><a href="https://example.com/q?a=1&b=2">x</a></div>',
  );
});

test("decodes &amp; inside a single-quoted attribute value", () => {
  assert.equal(
    normalizeAttributeAmpersands("<a href='https://example.com/?a=1&amp;b=2'>x</a>"),
    "<a href='https://example.com/?a=1&b=2'>x</a>",
  );
});

test("leaves text nodes alone", () => {
  assert.equal(
    normalizeAttributeAmpersands('<p title="a&amp;b">Tom &amp; Jerry</p>'),
    '<p title="a&b">Tom &amp; Jerry</p>',
  );
});

test("leaves comments alone", () => {
  assert.equal(
    normalizeAttributeAmpersands('<!-- <a href="?a=1&amp;b=2"> --><b>x</b>'),
    '<!-- <a href="?a=1&amp;b=2"> --><b>x</b>',
  );
});

test("leaves script and style content alone", () => {
  assert.equal(
    normalizeAttributeAmpersands('<script type="text/x">var s = "a&amp;b";</script>'),
    '<script type="text/x">var s = "a&amp;b";</script>',
  );
  assert.equal(
    normalizeAttributeAmpersands('<style media="all">a[href*="?a=1&amp;b=2"]{}</style>'),
    '<style media="all">a[href*="?a=1&amp;b=2"]{}</style>',
  );
});

test("decodes several attributes on one tag and nested tags", () => {
  assert.equal(
    normalizeAttributeAmpersands('<video poster="p&amp;q.jpg" class="wide"><source src="a&amp;b.webm"></video>'),
    '<video poster="p&q.jpg" class="wide"><source src="a&b.webm"></video>',
  );
});

test("handles '>' inside an attribute value", () => {
  assert.equal(
    normalizeAttributeAmpersands('<div data-note="a > b&amp;c">x</div>'),
    '<div data-note="a > b&c">x</div>',
  );
});

test("is idempotent and leaves plain & untouched", () => {
  const once = normalizeAttributeAmpersands('<a href="?a=1&amp;b=2">x</a>');
  assert.equal(once, '<a href="?a=1&b=2">x</a>');
  assert.equal(normalizeAttributeAmpersands(once), once);
});

test("passes through empty and non-markup input", () => {
  assert.equal(normalizeAttributeAmpersands(''), '');
  assert.equal(normalizeAttributeAmpersands('plain text &amp; more'), 'plain text &amp; more');
  assert.equal(normalizeAttributeAmpersands('<3 no tag'), '<3 no tag');
});

test("keeps self-closing raw-text tags out of the raw-text path", () => {
  assert.equal(
    normalizeAttributeAmpersands('<div><script src="a&amp;b.js" /></div>'),
    '<div><script src="a&b.js" /></div>',
  );
});
