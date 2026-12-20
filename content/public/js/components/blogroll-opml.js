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
  "/js/components/blogroll-opml.css",
];
stylesheets.forEach((href) => {
  const linkElement = document.createElement("link");
  linkElement.rel = "stylesheet";
  linkElement.href = href;
  document.head.appendChild(linkElement);
});

const CACHE_PREFIX = "blogroll-opml:";

/** Read an attribute, trimmed. Real feed exports carry stray whitespace. */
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
    return ["src", "sort", "max", "dormant-days"];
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
