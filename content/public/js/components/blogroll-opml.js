// <blogroll-opml src="https://…/blogroll.opml"> — fetch an OPML file and render
// a blogroll, with graceful fallback.
//
// The list is maintained in Linkding, not here: the OPML is published by the
// hourly linkding-to-opml job and this element only reads it. That is the whole
// point of the design — editing a bookmark updates the blogroll without
// rebuilding or redeploying the blog.
//
// Progressive enhancement, deliberately:
//   1. any light-DOM children are treated as a *baked* list and shown first,
//      so the list still works with no JS and is crawlable
//   2. the element fetches `src` and, on success, replaces them with the fresh
//      list (and caches the raw text for the next load)
//   3. on failure it keeps the best it has — last-good cache, else the baked
//      list, else nothing — and records why on data-state. It never blanks a
//      working list, and never replaces good content with an error.
//
// Self-contained on purpose: the OPML parser is inlined rather than split into
// a module, matching the other components in this directory. No dependencies,
// no framework, no shadow DOM — the markup stays plain and crawlable.

const stylesheets = [
  "/js/components/blogroll-opml.css?v=2",
];
stylesheets.forEach((href) => {
  const linkElement = document.createElement("link");
  linkElement.rel = "stylesheet";
  linkElement.href = href;
  document.head.appendChild(linkElement);
});

const CACHE_PREFIX = "blogroll-opml:";

// Where Linkding's favicons are served from. Overridable per-element so a
// preview or a second deployment can point elsewhere.
const FAVICON_ORIGIN = "https://links.lmorchard.com";

// Extensions tried in order. Linkding names the file from the response
// content-type, so the extension is NOT derivable — it has to be probed. These
// two cover every feed currently in the blogroll (134 png + 32 jpg); anything
// else falls back to the no-favicon rendering rather than showing a broken
// image.
const FAVICON_EXTENSIONS = ["png", "jpg"];

/**
 * Linkding's favicon filename for a URL.
 *
 * Mirrors favicon_loader._url_to_filename in the Linkding source:
 *
 *     re.sub(r"\W+", "_", f"{scheme}://{hostname}")
 *
 * `\W` is Python's and JS's "not a word character", so the two agree, and the
 * `+` matters: runs collapse to a SINGLE underscore. `https://a.b.com/x` is
 * `https_a_b_com`, not `https___a_b_com`. Note this is the scheme+host only —
 * the path is discarded, so every page on a domain shares one icon.
 *
 * @param {string} url
 * @returns {string} "" when no hostname can be read
 */
export function faviconBaseName(url) {
  if (!url) return "";
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    return "";
  }
  if (!parsed.hostname) return "";
  // \W+ -> _ over "scheme://host", exactly as Linkding does it.
  return `${parsed.protocol}//${parsed.hostname}`.replace(/[^A-Za-z0-9_]+/g, "_");
}

/**
 * SHA-256 of a string, lowercase hex.
 *
 * Hand-rolled, which needs justifying: the ONLY thing this feeds is
 * linkding-ssg's shard bucket, the first byte of sha256(filename). That has to
 * work on an INSECURE origin too. crypto.subtle exists only in secure
 * contexts, so a native-only implementation silently produces no shard -- and
 * therefore no favicons at all -- on a plain-http dev server (`make dev`, a LAN
 * preview). A blogroll that looks broken locally is far worse than forty lines
 * of arithmetic here.
 *
 * This is not security code. It computes a bucket index, so the threat model is
 * "did I get the algorithm right", not side channels. The bit-twiddling is
 * FIPS 180-4 verbatim and is checked against published vectors.
 */
const SHA256_K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1,
  0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3,
  0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786,
  0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147,
  0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13,
  0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b,
  0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a,
  0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208,
  0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

const rotr = (x, n) => ((x >>> n) | (x << (32 - n))) >>> 0;

function sha256Hex(str) {
  const bytes = new TextEncoder().encode(str);
  const bitLen = bytes.length * 8;
  // Pad to 0x80, zeros, then the 64-bit big-endian bit length. Round UP to the
  // next whole 64-byte block -- the `+63` before the shift is load-bearing. A
  // plain `((len + 9) >> 6) + 1` over-allots a whole extra block for the exact
  // multiples (len = 55, 119, ...) where the length already fits: at len 55 the
  // message plus the 0x80 marker is 56 bytes and the length needs 8 more, which
  // is precisely 64.
  const total = ((bytes.length + 9 + 63) >> 6) << 6;
  const buf = new Uint8Array(total);
  buf.set(bytes);
  buf[bytes.length] = 0x80;
  const dv = new DataView(buf.buffer);
  dv.setUint32(total - 8, Math.floor(bitLen / 0x100000000), false);
  dv.setUint32(total - 4, bitLen >>> 0, false);

  let h0 = 0x6a09e667, h1 = 0xbb67ae85, h2 = 0x3c6ef372, h3 = 0xa54ff53a;
  let h4 = 0x510e527f, h5 = 0x9b05688c, h6 = 0x1f83d9ab, h7 = 0x5be0cd19;
  const w = new Uint32Array(64);

  for (let off = 0; off < total; off += 64) {
    for (let t = 0; t < 16; t++) w[t] = dv.getUint32(off + t * 4, false);
    for (let t = 16; t < 64; t++) {
      const x = w[t - 15], y = w[t - 2];
      const s0 = (rotr(x, 7) ^ rotr(x, 18) ^ (x >>> 3)) >>> 0;
      const s1 = (rotr(y, 17) ^ rotr(y, 19) ^ (y >>> 10)) >>> 0;
      w[t] = (w[t - 16] + s0 + w[t - 7] + s1) >>> 0;
    }
    let a = h0, b = h1, c = h2, d = h3, e = h4, f = h5, g = h6, h = h7;
    for (let t = 0; t < 64; t++) {
      const S1 = (rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25)) >>> 0;
      const ch = ((e & f) ^ (~e & g)) >>> 0;
      const t1 = (h + S1 + ch + SHA256_K[t] + w[t]) >>> 0;
      const S0 = (rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22)) >>> 0;
      const maj = ((a & b) ^ (a & c) ^ (b & c)) >>> 0;
      const t2 = (S0 + maj) >>> 0;
      h = g; g = f; f = e; e = (d + t1) >>> 0;
      d = c; c = b; b = a; a = (t1 + t2) >>> 0;
    }
    h0 = (h0 + a) >>> 0; h1 = (h1 + b) >>> 0; h2 = (h2 + c) >>> 0; h3 = (h3 + d) >>> 0;
    h4 = (h4 + e) >>> 0; h5 = (h5 + f) >>> 0; h6 = (h6 + g) >>> 0; h7 = (h7 + h) >>> 0;
  }
  return [h0, h1, h2, h3, h4, h5, h6, h7]
    .map((x) => x.toString(16).padStart(8, "0"))
    .join("");
}

/**
 * Shard directory for a favicon filename.
 *
 * linkding-ssg shards assets by the first byte of sha256(filename), hex
 * encoded (asset_path.go: ShardedAssetPath). The FILENAME is hashed, not the
 * URL: the URL-derived filename has already collapsed every page on a domain to
 * one name, so hashing the name preserves that grouping.
 *
 * Native crypto.subtle is preferred when present (it is faster and obviously
 * correct); the pure-JS path is the fallback that keeps insecure origins --
 * `make dev`, a plain-http preview -- working at all. Both paths are asserted
 * to agree in the tests.
 *
 * @param {string} filename
 * @returns {Promise<string>} two hex characters, or "" when unavailable
 */
export async function faviconShard(filename) {
  if (!filename) return "";
  const subtle = globalThis.crypto && globalThis.crypto.subtle;
  if (subtle) {
    try {
      const digest = await subtle.digest(
        "SHA-256",
        new TextEncoder().encode(filename),
      );
      return Array.from(new Uint8Array(digest).slice(0, 1))
        .map((b) => b.toString(16).padStart(2, "0"))
        .join("");
    } catch {
      // Fall through to the JS path rather than losing the icon.
    }
  }
  try {
    return sha256Hex(filename).slice(0, 2);
  } catch {
    return "";
  }
}

/**
 * Candidate favicon URLs for a base name, most likely first.
 *
 * The extension cannot be derived -- Linkding names the file from the response
 * content-type -- so both are offered and the browser picks whichever resolves.
 * The shard is recomputed per extension because it is derived from the full
 * filename, extension included.
 *
 * @returns {Promise<string[]>} possibly empty when no digest is available
 */
async function faviconCandidates(baseName, origin) {
  const urls = [];
  for (const ext of FAVICON_EXTENSIONS) {
    const filename = `${baseName}.${ext}`;
    const shard = await faviconShard(filename);
    if (!shard) break; // no digest (should not happen now) -- offer nothing
    urls.push(`${origin}/static/assets/${shard}/${filename}`);
  }
  return urls;
}

/**
 * Load the first candidate that resolves, or "" if none do.
 *
 * Uses an <img>, NOT fetch. This is not an optimisation -- it is the whole
 * correction. An image is not CORS-governed: `links.lmorchard.com` serves
 * /static/assets/** with no Access-Control-Allow-Origin (only the *.opml rule
 * carries one), so a `fetch` probe threw an opaque TypeError on EVERY entry and
 * every icon was silently discarded. Displaying an image needs no such header,
 * so the load cannot be blocked by the missing one.
 *
 * The cost of that choice: a failed image gives no status. When all candidates
 * fail, "404" and "blocked" are indistinguishable, so the diagnosis is reported
 * as "not loaded" rather than guessed. That trade is worth taking -- the
 * previous design could tell them apart and used that precision to conclude,
 * wrongly, that no icons existed.
 *
 * onerror on a real <img> is also exactly one request per candidate, which is
 * what the browser does anyway. The earlier objection to an onerror "cascade"
 * assumed the element would be left in the DOM to retry; it is not.
 */
function loadFavicon(urls, signal) {
  if (!urls.length) return Promise.resolve("");
  return new Promise((resolve) => {
    let i = 0;
    const tryNext = () => {
      if (signal && signal.aborted) return resolve("");
      if (i >= urls.length) return resolve("");
      const url = urls[i++];
      const img = new Image();
      img.onload = () => resolve(url);
      img.onerror = tryNext;
      img.referrerPolicy = "no-referrer";
      img.src = url;
    };
    tryNext();
  });
}

// Resolved `${origin}|${baseName}` -> url, with "" meaning "none of the
// candidates loaded". Shared so a re-render or a second element on the page
// does not re-issue the same image requests.
//
// A negative entry IS cached here, unlike under the old fetch-probe design. With
// an <img> there is no "blocked" state to confuse with "missing" -- a failed
// image is a failed image -- so caching the outcome is sound, and the earlier
// objection (do not cache a transient header fault) no longer applies.
const faviconCache = new Map();

function emptyDiagnostics() {
  return {
    attempted: 0, // base names considered
    loaded: 0, // icons that resolved
    missing: 0, // base names where no candidate loaded
    cached: 0, // base names answered from the cache
    candidates: 0, // <img> requests issued
    sample: [], // a few URLs, for inspecting what was actually attempted
  };
}

/**
 * Attach faviconUrl to each entry.
 *
 * Cached base names are applied without touching the network at all, so the
 * very first render on a page bears the requests and later ones are free.
 */
async function annotateFavicons(entries, origin, signal, diag) {
  if (!origin) return entries;
  const bases = [
    ...new Set(entries.map((e) => faviconBaseName(e.htmlUrl)).filter(Boolean)),
  ];

  const resolved = await Promise.all(
    bases.map(async (base) => {
      const key = `${origin}|${base}`;
      diag.attempted++;
      if (faviconCache.has(key)) {
        diag.cached++;
        const hit = faviconCache.get(key);
        if (hit) diag.loaded++;
        else diag.missing++;
        return [base, hit];
      }
      const urls = await faviconCandidates(base, origin);
      diag.candidates += urls.length;
      if (urls.length && diag.sample.length < 3) diag.sample.push(urls[0]);
      const found = await loadFavicon(urls, signal);
      if (signal && signal.aborted) return [base, ""];
      faviconCache.set(key, found);
      if (found) diag.loaded++;
      else diag.missing++;
      return [base, found];
    }),
  );

  const byBase = new Map(resolved);
  for (const e of entries) {
    e.faviconUrl = byBase.get(faviconBaseName(e.htmlUrl)) || "";
  }
  return entries;
}

/**
 * Read an attribute, trimmed. Real feed exports carry stray whitespace.
 */
function attr(el, name) {
  const v = el.getAttribute && el.getAttribute(name);
  return v == null ? "" : String(v).trim();
}

/**
 * Turn a parsed OPML Document into blogroll entries.
 *
 * Outlines without an xmlUrl are containers/groupings rather than feeds, so
 * they are skipped. Uses getElementsByTagName rather than querySelectorAll so a
 * minimal DOM can drive this without a selector engine.
 *
 * @param {Document} doc
 * @returns {{title: string, xmlUrl: string, htmlUrl: string, categories: string[]}[]}
 */
export function parseOutlines(doc) {
  const entries = [];
  const outlines = doc.getElementsByTagName("outline");
  for (let i = 0; i < outlines.length; i++) {
    const o = outlines[i];
    // Trim defensively: at least one live FeedLand export carried
    // xmlUrl=" https://example.com/feed" (leading space), which a naive reader
    // rejects as "first path segment in URL cannot contain colon".
    const xmlUrl = attr(o, "xmlUrl");
    if (!xmlUrl) continue;

    entries.push({
      title: attr(o, "title") || attr(o, "text") || xmlUrl,
      xmlUrl,
      htmlUrl: attr(o, "htmlUrl"),
      categories: attr(o, "category")
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean),
      // Absent on an OPML from any other producer; "" means "unknown".
      lastPost: freshnessAttr(o, "lastPost"),
      errorCount: freshnessAttr(o, "errorCount"),
    });
  }
  return entries;
}

/**
 * Parse raw OPML text with the native DOMParser.
 * @param {string} text
 */
export function parseOpml(text) {
  const doc = new DOMParser().parseFromString(text, "text/xml");
  const errors = doc.getElementsByTagName("parsererror");
  if (errors && errors.length) {
    throw new Error(`invalid OPML: ${errors[0].textContent || "parse error"}`);
  }
  return parseOutlines(doc);
}

/**
 * Drop synthetic list-level labels. FeedLand stamps `all` on nearly every
 * outline to mean "don't filter" — it is not a real grouping, so showing it as
 * a tag would be noise on every single entry.
 * @param {string[]} categories
 */
export function realCategories(categories) {
  return categories.filter((c) => c.toLowerCase() !== "all");
}

// Freshness annotations are namespaced because they are foreign to OPML 2.0.
// Any OPML from another producer simply lacks them and everything below is
// inert: no sort key, no age label, no namespace. That is what keeps the
// feedspool integration optional at this end too.
const FEEDSPOOL_NS = "https://feedspool.lmorchard.com/xmlns/freshness";

/**
 * Read a freshness attribute, preferring the resolved namespace lookup.
 *
 * The producer always declares the namespace, so getAttributeNS is the correct
 * path. The qualified-name fallback covers a document that emitted the prefix
 * without a declaration, or a parser that did not resolve it — in both cases a
 * miss is harmless, since absent freshness just means "no sort key".
 */
function freshnessAttr(el, localName) {
  if (el.getAttributeNS) {
    const value = el.getAttributeNS(FEEDSPOOL_NS, localName);
    if (value != null && value !== "") return String(value).trim();
  }
  return attr(el, `feedspool:${localName}`);
}

/**
 * Render a timestamp as a coarse relative age: "3d", "2h", "just now".
 *
 * Deliberately coarse. A blogroll wants "is this alive", not a precise
 * interval, and a rounded value is what makes the label calm enough to sit
 * beside a link without competing with it.
 *
 * @param {string} iso RFC3339 timestamp
 * @param {number} [now] milliseconds since epoch, injectable for tests
 * @returns {string} "" when the value is absent or unparseable
 */
export function relativeAge(iso, now = Date.now()) {
  if (!iso) return "";
  const then = Date.parse(iso);
  if (Number.isNaN(then)) return "";

  const seconds = (now - then) / 1000;
  // A future date is a data error, but it must not render as "-3d". The
  // producer caps item dates at generation time; anything still ahead of us is
  // close enough to "now" to say so.
  if (seconds < 60) return "just now";
  const minutes = seconds / 60;
  if (minutes < 60) return `${Math.floor(minutes)}m`;
  const hours = minutes / 60;
  if (hours < 24) return `${Math.floor(hours)}h`;
  const days = hours / 24;
  if (days < 30) return `${Math.floor(days)}d`;
  const months = days / 30.44;
  if (months < 12) return `${Math.floor(months)}mo`;
  return `${Math.floor(days / 365.25)}y`;
}

/**
 * Age of a timestamp in days, or null when it is absent or unparseable.
 * @param {string} iso
 * @returns {number|null}
 */
export function ageInDays(iso) {
  if (!iso) return null;
  const then = Date.parse(iso);
  if (Number.isNaN(then)) return null;
  return (Date.now() - then) / 86400000;
}

/**
 * Order by last-post time.
 *
 * Entries with no date sink to the end in BOTH directions rather than sorting
 * first under `staleness`: "unknown" is not the same claim as "oldest", and
 * putting a feed we know nothing about at the top of a staleness list would
 * present a guess as a finding.
 *
 * @param {object[]} list
 * @param {boolean} stalestFirst
 */
function sortByFreshness(list, stalestFirst) {
  const time = (e) => {
    const parsed = Date.parse(e.lastPost);
    return Number.isNaN(parsed) ? null : parsed;
  };
  return [...list].sort((a, b) => {
    const at = time(a);
    const bt = time(b);
    if (at === null && bt === null) return a.title.localeCompare(b.title);
    if (at === null) return 1;
    if (bt === null) return -1;
    return stalestFirst ? at - bt : bt - at;
  });
}

export class BlogrollOpml extends HTMLElement {
  static get observedAttributes() {
    return ["src", "sort", "max", "dormant-days", "favicons", "favicon-origin"];
  }

  connectedCallback() {
    this._load();
  }

  attributeChangedCallback(_name, oldValue, newValue) {
    if (oldValue !== newValue && this.isConnected) this._load();
  }

  get _src() {
    return (this.getAttribute("src") || "").trim();
  }

  /**
   * Report how many entries a dormancy filter removed.
   *
   * Counted and exposed rather than silent: a filtered list gives no hint that
   * anything is missing, and the deadline that decides it is a judgement call.
   * An operator should be able to see that three feeds were dropped, and the
   * count makes it testable that filtering happened at all.
   */
  _setDormantCount(removed) {
    this.dormantRemoved = removed;
    if (removed > 0) {
      this.setAttribute("data-dormant-removed", String(removed));
    } else {
      this.removeAttribute("data-dormant-removed");
    }
  }

  async _load() {
    // With no src there is nothing to fetch. Any baked children stay as they
    // are, so the element degrades to a plain static list.
    const src = this._src;
    if (!src) return;

    // Read the baked children once, before we touch the DOM.
    const baked = this._readBaked();

    this._setState("loading");
    try {
      const text = await this._fetch(src);
      const entries = parseOpml(text);
      this._writeCache(src, text);
      this._render(entries);
      this._setState(entries.length ? "ready" : "empty");
    } catch (err) {
      const cached = this._readCache(src);
      if (cached) {
        this._render(cached);
        this._setState("stale", err);
      } else if (baked.length) {
        // Keep whatever was baked in at build time; report quietly.
        this._setState("stale", err);
      } else {
        this._render([]);
        this._setState("error", err);
      }
    }
  }

  async _fetch(src) {
    const res = await fetch(src, {
      // The OPML host is a different origin from the blog, so this depends on a
      // CORS header there. Ask for text explicitly to avoid a JSON accept.
      headers: { accept: "text/xml, application/xml, text/plain" },
    });
    if (!res.ok) throw new Error(`HTTP ${res.status} fetching ${src}`);
    return res.text();
  }

  /** Treat any link already in the light DOM as part of a baked list. */
  _readBaked() {
    return Array.from(this.querySelectorAll("a[href]")).map((a) => ({
      title: a.textContent.trim() || a.href,
      htmlUrl: a.href,
      xmlUrl: "",
      categories: [],
    }));
  }

  _render(entries) {
    const max = parseInt(this.getAttribute("max") || "0", 10);
    let list = entries.filter((e) => e.title);
    const sort = this.getAttribute("sort") || "";

    // Sorts and filters that depend on freshness are only meaningful when the
    // document carried it. Asking for `freshness` over an OPML with no
    // annotations would silently emit an arbitrary order, and applying a
    // dormancy filter with no dates would drop every entry -- so both fall back
    // to the unannotated behaviour instead. Degrading to "show everything" is
    // the only safe direction: an empty blogroll is a worse failure than a
    // stale one.
    const hasFreshness = list.some((e) => e.lastPost);
    const wantsFreshness = sort === "freshness" || sort === "staleness";
    const effectiveSort = wantsFreshness && !hasFreshness ? "title" : sort;

    // Filter dormant entries out entirely, rather than merely sorting them
    // last. On the standalone page the point is a list worth reading, and a
    // feed that has published nothing for years is not part of that.
    const dormantDays = parseInt(this.getAttribute("dormant-days") || "0", 10);
    let dormantRemoved = 0;
    if (hasFreshness && Number.isFinite(dormantDays) && dormantDays > 0) {
      const kept = [];
      for (const e of list) {
        // An entry with no date is kept: "unknown" is not "dormant", and
        // dropping it would hide a live feed just because its date is missing.
        const age = ageInDays(e.lastPost);
        if (age !== null && age >= dormantDays) {
          dormantRemoved++;
          continue;
        }
        kept.push(e);
      }
      list = kept;
    }
    this._setDormantCount(dormantRemoved);

    if (effectiveSort === "title") {
      list = [...list].sort((a, b) => a.title.localeCompare(b.title));
    } else if (effectiveSort === "freshness") {
      list = sortByFreshness(list, false);
    } else if (effectiveSort === "staleness") {
      list = sortByFreshness(list, true);
    }

    // Sliced after sorting, so `max` takes the top N of the requested order and
    // not the first N of an unsorted one.
    if (Number.isFinite(max) && max > 0) list = list.slice(0, max);

    if (!list.length) {
      this.replaceChildren();
      return;
    }

    const ul = document.createElement("ul");
    ul.className = "blogroll";
    for (const e of list) {
      const li = document.createElement("li");

      // The favicon precedes the link so it reads as a bullet for the entry.
      // Rendered only when a probe confirmed the file exists, so there is never
      // a broken-image placeholder.
      if (e.faviconUrl) {
        const img = document.createElement("img");
        img.className = "blogroll-favicon";
        img.setAttribute("src", e.faviconUrl);
        // Decorative: the title carries the meaning, so an empty alt keeps it
        // out of the accessibility tree rather than doubling every name.
        img.setAttribute("alt", "");
        img.setAttribute("width", "16");
        img.setAttribute("height", "16");
        img.setAttribute("loading", "lazy");
        // The icon may be waiting on a late probe; decode off the main thread.
        img.setAttribute("decoding", "async");
        li.appendChild(img);
      }

      const a = document.createElement("a");
      // setAttribute rather than the reflected .href/.rel properties, so the
      // markup is exactly what was asked for and does not depend on property
      // reflection.
      a.setAttribute("href", e.htmlUrl || e.xmlUrl);
      a.setAttribute("rel", "friend colleague"); // a blogroll entry is XFN "friend"
      a.textContent = e.title;
      li.appendChild(a);

      const cats = realCategories(e.categories);
      if (cats.length) {
        const span = document.createElement("span");
        span.className = "blogroll-tags";
        span.textContent = cats.join(", ");
        li.appendChild(span);
      }

      // Shown only for freshness-ordered lists. In a title-sorted list the age
      // is noise: it does not explain the position, and 166 of them read as
      // clutter. In a freshness-sorted list it is the reason for the order.
      const age = effectiveSort === "title" ? "" : relativeAge(e.lastPost);
      if (age) {
        const span = document.createElement("span");
        span.className = "blogroll-age";
        span.textContent = age;
        li.appendChild(span);
      }

      ul.appendChild(li);
    }

    this.replaceChildren(ul);

    // Icons are added AFTER the list is on screen, on purpose: the list is the
    // content and must not wait on 166 probe round-trips. Each icon is prepended
    // to its own <li> once its URL resolves, so entries appear immediately and
    // gain a bullet a moment later. A probe that finds nothing leaves the entry
    // exactly as it was.
    this._addFavicons(list, ul);
  }

  /**
   * Patch resolved favicons into an already-rendered list, without re-ordering
   * or re-building anything. Failures are dropped: no icon is not an error --
   * but the reason is recorded, because "none exist" and "all were blocked"
   * look identical otherwise.
   */
  async _addFavicons(list, ul) {
    if (attr(this, "favicons") === "off") {
      this._setFaviconDiagnostics(emptyDiagnostics(), "off");
      return;
    }
    const origin = attr(this, "favicon-origin") || FAVICON_ORIGIN;

    // A re-render must not have two passes racing to insert icons into the same
    // <li>. Abort the previous pass rather than letting it land late.
    if (this._faviconPass) this._faviconPass.abort();
    const ac = typeof AbortController === "function" ? new AbortController() : null;
    this._faviconPass = ac;

    const diag = emptyDiagnostics();
    try {
      await annotateFavicons(list, origin, ac ? ac.signal : undefined, diag);
    } catch {
      return; // nothing to add; the list stands
    }
    if (ac && ac.signal.aborted) return; // superseded by a newer render

    const items = ul.children;
    let inserted = 0;
    for (let i = 0; i < list.length && i < items.length; i++) {
      const url = list[i].faviconUrl;
      if (!url) continue;
      const li = items[i];
      // Guard against a second pass (an attribute change re-rendering) adding a
      // duplicate icon to the same item.
      if (li.querySelector && li.querySelector(".blogroll-favicon")) continue;
      const img = document.createElement("img");
      img.className = "blogroll-favicon";
      img.setAttribute("src", url);
      img.setAttribute("alt", "");
      img.setAttribute("width", "16");
      img.setAttribute("height", "16");
      img.setAttribute("loading", "lazy");
      img.setAttribute("decoding", "async");
      li.insertBefore(img, li.firstChild);
      inserted++;
    }
    this._setFaviconDiagnostics(diag, inserted ? "ready" : "none");
  }

  /**
   * Publish the outcome of the last favicon pass.
   *
   * On the element (for a console or a script) and as data attributes (for a
   * quick `document.querySelector`). This is the affordance that was missing:
   * a page of icon-less entries previously gave no way to tell a failed icon
   * load from a blogroll whose sites genuinely have no icons.
   */
  _setFaviconDiagnostics(diag, state) {
    this.faviconDiagnostics = { ...diag, state };
    this.setAttribute("data-favicons", state);
    this.setAttribute("data-favicons-loaded", String(diag.loaded ?? 0));
    this.setAttribute("data-favicons-missing", String(diag.missing ?? 0));
  }

  _setState(state, err) {
    this.setAttribute("data-state", state);
    // Surface the reason on the element for debugging, but never as visible
    // text — a failed refresh should be invisible to a reader.
    if (err) this.setAttribute("title", String(err.message || err));
  }

  _readCache(src) {
    try {
      const text = localStorage.getItem(CACHE_PREFIX + src);
      return text ? parseOpml(text) : null;
    } catch {
      return null; // storage disabled or a corrupt entry: just fetch fresh
    }
  }

  _writeCache(src, text) {
    try {
      localStorage.setItem(CACHE_PREFIX + src, text);
    } catch {
      /* storage disabled — fine */
    }
  }
}

if (
  typeof customElements !== "undefined" &&
  !customElements.get("blogroll-opml")
) {
  customElements.define("blogroll-opml", BlogrollOpml);
}
