// <post-discussions url="https://blog.lmorchard.com/..."> — dynamically fetch
// and display cross-network discussion links and replies from Mastodon /
// GoToSocial (@blog@lmorchard.com), Lemmy (!lmorchard@lemmy.world + cross-posts),
// and Webmention.io above Remark42.
//
// Progressive enhancement:
//   - Light-DOM <nav class="discussion-venues"> (emitted from frontmatter)
//     works with zero JS.
//   - When activated by component-lazy-loader.js, queries CORS-enabled public
//     endpoints in parallel, updates the venue pill bar with discovered threads
//     and counts, and renders replies safely.
//   - If a post has no explicit venues, no discovered threads, and no
//     webmentions, the element stays hidden so archive posts remain untouched.

if (typeof document !== "undefined") {
  const href = "/js/components/post-discussions.css";
  if (!document.querySelector(`link[rel="stylesheet"][href="${href}"]`)) {
    const linkEl = document.createElement("link");
    linkEl.rel = "stylesheet";
    linkEl.href = href;
    document.head.appendChild(linkEl);
  }
}

const DEFAULT_LEMMY_INSTANCE = "https://lemmy.world";
const DEFAULT_WEBMENTION_API = "https://webmention.io/api/mentions.jf2";
const MAX_LEMMY_THREADS = 4;

const VENUE_LABELS = {
  mastodon: "Mastodon",
  fediverse: "Fediverse",
  gts: "GoToSocial",
  lemmy: "Lemmy",
  lobsters: "Lobste.rs",
  hackernews: "Hacker News",
  hn: "Hacker News",
  bluesky: "Bluesky",
  reddit: "Reddit",
  webmention: "Webmention",
};

/**
 * Normalize a URL for loose cross-network equality (ignores protocol, www.,
 * trailing slash, and fragment).
 * @param {string} raw
 * @returns {string}
 */
export function normalizeUrl(raw) {
  if (!raw || typeof raw !== "string") return "";
  let parsed;
  try {
    parsed = new URL(raw.trim());
  } catch {
    return "";
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return "";
  const host = parsed.hostname.toLowerCase().replace(/^www\./, "");
  let pathname = parsed.pathname || "/";
  if (pathname.length > 1) {
    pathname = pathname.replace(/\/+$/, "");
  }
  return `${host}${pathname}${parsed.search}`;
}

/**
 * Validate an external HTTP(S) URL. Returns "" for javascript:, data:, etc.
 * @param {string} raw
 * @returns {string}
 */
export function safeHttpUrl(raw) {
  if (!raw || typeof raw !== "string") return "";
  try {
    const parsed = new URL(raw.trim());
    if (parsed.protocol === "http:" || parsed.protocol === "https:") {
      return parsed.href;
    }
  } catch {
    return "";
  }
  return "";
}

export function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function decodeXmlEntities(str) {
  return String(str ?? "")
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#xA;/gi, "\n")
    .replace(/&#10;/g, "\n")
    .replace(/&amp;/g, "&");
}

function stripTags(html) {
  return String(html ?? "").replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
}

/**
 * Parse a Mastodon / GoToSocial RSS feed and return status URLs matching targetUrl.
 * Works in both browsers and Node without DOM dependencies.
 * @param {string} xmlText
 * @param {string} targetUrl
 * @returns {string[]}
 */
export function parseMastodonRssMatches(xmlText, targetUrl) {
  const targetNorm = normalizeUrl(targetUrl);
  if (!xmlText || !targetNorm) return [];

  const matches = [];
  const seen = new Set();
  const itemRe = /<item\b[^>]*>([\s\S]*?)<\/item>/gi;
  let itemMatch;
  while ((itemMatch = itemRe.exec(xmlText)) !== null) {
    const block = itemMatch[1];
    const linkMatch = block.match(/<link>([\s\S]*?)<\/link>/i);
    const statusUrl = safeHttpUrl(decodeXmlEntities(linkMatch ? linkMatch[1] : "").trim());
    if (!statusUrl || seen.has(statusUrl)) continue;

    // Collect URLs referenced inside content:encoded, description, or title.
    const decodedBlock = decodeXmlEntities(block);
    const urlMatches = decodedBlock.match(/https?:\/\/[^\s"'<>()]+/gi) || [];
    const hitsTarget = urlMatches.some((candidate) => {
      const cleaned = candidate.replace(/[.,;!?]+$/, "");
      return normalizeUrl(cleaned) === targetNorm;
    });

    if (hitsTarget) {
      seen.add(statusUrl);
      matches.push(statusUrl);
    }
  }
  return matches;
}

/**
 * Parse a Mastodon / GoToSocial status URL into { origin, statusId }.
 * Supports:
 *   - https://gts.lmorchard.com/@blog/statuses/<id>
 *   - https://mastodon.social/@user/<id>
 *   - https://example.com/users/alice/statuses/<id>
 * @param {string} statusUrl
 * @returns {{ origin: string, statusId: string } | null}
 */
export function parseMastodonStatusUrl(statusUrl) {
  const safe = safeHttpUrl(statusUrl);
  if (!safe) return null;
  const u = new URL(safe);
  const parts = u.pathname.split("/").filter(Boolean);
  if (parts.length < 2) return null;
  const last = parts[parts.length - 1];
  if (!last) return null;
  return {
    origin: u.origin,
    statusId: last,
  };
}

/**
 * Extract numeric Lemmy post ID from a Lemmy post URL (e.g. https://lemmy.world/post/55660180).
 * @param {string} lemmyUrl
 * @returns {{ origin: string, postId: string } | null}
 */
export function extractLemmyPostRef(lemmyUrl) {
  const safe = safeHttpUrl(lemmyUrl);
  if (!safe) return null;
  const u = new URL(safe);
  const m = u.pathname.match(/^\/post\/(\d+)(?:\/|$)/);
  if (!m) return null;
  return { origin: u.origin, postId: m[1] };
}

/**
 * Sanitize untrusted HTML using an allowlist. Uses DOMParser in browsers,
 * with a conservative text fallback if DOMParser is unavailable.
 * @param {string} rawHtml
 * @returns {string}
 */
export function sanitizeHtml(rawHtml) {
  if (!rawHtml) return "";
  if (typeof DOMParser === "undefined") {
    return `<p>${escapeHtml(stripTags(rawHtml))}</p>`;
  }

  const allowedTags = new Set([
    "P", "BR", "A", "EM", "I", "STRONG", "B", "CODE", "PRE",
    "BLOCKQUOTE", "UL", "OL", "LI", "SPAN", "DEL",
  ]);
  const allowedClasses = new Set(["mention", "hashtag", "h-card", "u-url", "invisible", "ellipsis"]);

  const doc = new DOMParser().parseFromString(String(rawHtml), "text/html");

  function cleanNode(node) {
    if (node.nodeType === 3 /* TEXT_NODE */) {
      return document.createTextNode(node.nodeValue || "");
    }
    if (node.nodeType !== 1 /* ELEMENT_NODE */) {
      return null;
    }
    const tag = node.tagName.toUpperCase();
    if (tag === "SCRIPT" || tag === "STYLE" || tag === "IFRAME" || tag === "OBJECT" || tag === "EMBED") {
      return null;
    }
    if (!allowedTags.has(tag)) {
      const frag = document.createDocumentFragment();
      for (const child of Array.from(node.childNodes)) {
        const cleaned = cleanNode(child);
        if (cleaned) frag.appendChild(cleaned);
      }
      return frag;
    }

    const el = document.createElement(tag.toLowerCase());
    if (tag === "A") {
      const href = safeHttpUrl(node.getAttribute("href") || "");
      if (href) {
        el.setAttribute("href", href);
        el.setAttribute("rel", "nofollow noopener ugc");
        el.setAttribute("target", "_blank");
      }
    }
    if (node.classList && node.classList.length > 0) {
      const kept = Array.from(node.classList).filter((c) => allowedClasses.has(c));
      if (kept.length > 0) {
        el.setAttribute("class", kept.join(" "));
      }
    }
    for (const child of Array.from(node.childNodes)) {
      const cleaned = cleanNode(child);
      if (cleaned) el.appendChild(cleaned);
    }
    return el;
  }

  const container = document.createElement("div");
  for (const child of Array.from(doc.body.childNodes)) {
    const cleaned = cleanNode(child);
    if (cleaned) container.appendChild(cleaned);
  }
  return container.innerHTML;
}

/**
 * Render simple Markdown (used for Lemmy comments) into safe HTML without raw HTML passthrough.
 * @param {string} md
 * @returns {string}
 */
export function renderSafeMarkdown(md) {
  const raw = String(md ?? "").replace(/\r\n/g, "\n").trim();
  if (!raw) return "";

  function renderInline(line) {
    let out = "";
    let idx = 0;
    const tokenRe = /`([^`\n]+)`|\*\*([^*]+)\*\*|\*([^*\n]+)\*|\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)|(https?:\/\/[^\s<>"')]+)/g;
    let m;
    while ((m = tokenRe.exec(line)) !== null) {
      if (m.index > idx) {
        out += escapeHtml(line.slice(idx, m.index));
      }
      if (m[1] !== undefined) {
        out += `<code>${escapeHtml(m[1])}</code>`;
      } else if (m[2] !== undefined) {
        out += `<strong>${escapeHtml(m[2])}</strong>`;
      } else if (m[3] !== undefined) {
        out += `<em>${escapeHtml(m[3])}</em>`;
      } else if (m[4] !== undefined && m[5] !== undefined) {
        const href = safeHttpUrl(m[5]);
        out += href
          ? `<a href="${escapeHtml(href)}" rel="nofollow noopener ugc" target="_blank">${escapeHtml(m[4])}</a>`
          : escapeHtml(m[0]);
      } else if (m[6] !== undefined) {
        const cleaned = m[6].replace(/[.,;!?]+$/, "");
        const trailing = m[6].slice(cleaned.length);
        const href = safeHttpUrl(cleaned);
        out += href
          ? `<a href="${escapeHtml(href)}" rel="nofollow noopener ugc" target="_blank">${escapeHtml(cleaned)}</a>${escapeHtml(trailing)}`
          : escapeHtml(m[6]);
      }
      idx = m.index + m[0].length;
    }
    if (idx < line.length) {
      out += escapeHtml(line.slice(idx));
    }
    return out;
  }

  const blocks = raw.split(/\n{2,}/);
  return blocks
    .map((block) => {
      const lines = block.split("\n");
      if (lines.every((l) => l.trimStart().startsWith(">"))) {
        const inner = lines
          .map((l) => renderInline(l.replace(/^\s*>\s?/, "")))
          .join("<br>");
        return `<blockquote><p>${inner}</p></blockquote>`;
      }
      return `<p>${lines.map(renderInline).join("<br>")}</p>`;
    })
    .join("");
}

/**
 * Normalize Mastodon API status + context JSON into { venue, comments }.
 */
export function normalizeMastodonApiThread(statusJson, contextJson, fallbackUrl) {
  const statusUrl = safeHttpUrl(statusJson?.url || fallbackUrl);
  const descendants = Array.isArray(contextJson?.descendants) ? contextJson.descendants : [];
  const rootId = String(statusJson?.id || "");
  const depthById = new Map();
  if (rootId) depthById.set(rootId, -1);

  const comments = descendants.map((item) => {
    const id = String(item?.id || "");
    const parentId = String(item?.in_reply_to_id || "");
    const parentDepth = depthById.has(parentId) ? depthById.get(parentId) : -1;
    const depth = Math.max(0, parentDepth + 1);
    if (id) depthById.set(id, depth);

    const acct = item?.account?.acct || item?.account?.username || "";
    const handle = acct ? (acct.startsWith("@") ? acct : `@${acct}`) : "";

    return {
      id: `mastodon:${id || item?.url}`,
      source: "mastodon",
      sourceLabel: "Mastodon",
      authorName: item?.account?.display_name || item?.account?.username || handle || "Someone",
      authorHandle: handle,
      authorUrl: safeHttpUrl(item?.account?.url || ""),
      avatar: safeHttpUrl(item?.account?.avatar_static || item?.account?.avatar || ""),
      url: safeHttpUrl(item?.url || statusUrl),
      published: item?.created_at || "",
      html: sanitizeHtml(item?.content || ""),
      depth,
    };
  });

  const repliesCount = Number(statusJson?.replies_count ?? comments.length) || comments.length;
  const favsCount = Number(statusJson?.favourites_count ?? 0) || 0;
  const boostsCount = Number(statusJson?.reblogs_count ?? 0) || 0;
  const acct = statusJson?.account?.acct || statusJson?.account?.username || "";

  return {
    venue: {
      key: "mastodon",
      label: acct ? `Mastodon (@${acct.replace(/^@/, "")})` : "Mastodon",
      url: statusUrl,
      repliesCount,
      favsCount,
      boostsCount,
    },
    comments,
  };
}

/**
 * Parse a GoToSocial public thread HTML page into { venue, comments }.
 * Works with DOMParser in browsers; falls back to lightweight regex extraction in Node.
 */
export function parseGtsThreadHtml(html, statusUrl) {
  const safeUrl = safeHttpUrl(statusUrl);
  if (!html) {
    return {
      venue: { key: "mastodon", label: "Mastodon", url: safeUrl, repliesCount: 0, favsCount: 0, boostsCount: 0 },
      comments: [],
    };
  }

  function extractStatCount(sectionHtml, titleName) {
    const re = new RegExp(`title=["']${titleName}["'][^>]*>[\\s\\S]*?<dd[^>]*>(\\d+)<\\/dd>`, "i");
    const m = sectionHtml.match(re);
    return m ? Number(m[1]) || 0 : 0;
  }

  const mainMatch = html.match(/<section[^>]*class="[^"]*thread-main[^"]*"[^>]*>([\s\S]*?)<\/section>/i);
  const mainHtml = mainMatch ? mainMatch[1] : html;
  const repliesCount = extractStatCount(mainHtml, "Replies");
  const favsCount = extractStatCount(mainHtml, "Faves");
  const boostsCount = extractStatCount(mainHtml, "Boosts");

  const handleMatch = mainHtml.match(/class="[^"]*p-nickname[^"]*"[^>]*>([^<]+)<\/span>/i);
  const handle = handleMatch ? decodeXmlEntities(handleMatch[1]).trim() : "";

  const repliesSectionMatch = html.match(/<section[^>]*class="[^"]*thread-replies[^"]*"[^>]*>([\s\S]*?)<\/section>/i);
  const comments = [];

  if (repliesSectionMatch) {
    const repliesHtml = repliesSectionMatch[1];
    const articleRe = /<article\b[^>]*class="[^"]*\bstatus\b[^"]*"[^>]*id="([^"]*)"[^>]*>([\s\S]*?)<\/article>/gi;
    let am;
    while ((am = articleRe.exec(repliesHtml)) !== null) {
      const id = am[1];
      const block = am[2];

      if (typeof DOMParser !== "undefined") {
        const doc = new DOMParser().parseFromString(`<article>${block}</article>`, "text/html");
        const art = doc.body.firstElementChild;
        const authorLink = art.querySelector("header .p-author a.u-url");
        const nameEl = art.querySelector("header .p-name");
        const nickEl = art.querySelector("header .p-nickname");
        const imgEl = art.querySelector("header img.u-photo");
        const contentEl = art.querySelector(".content.e-content");
        const timeLink = art.querySelector("aside .published-at a.u-url");
        const timeEl = art.querySelector("time.dt-published");

        comments.push({
          id: `gts:${id}`,
          source: "mastodon",
          sourceLabel: "Fediverse",
          authorName: (nameEl?.textContent || nickEl?.textContent || "Someone").trim(),
          authorHandle: (nickEl?.textContent || "").trim(),
          authorUrl: safeHttpUrl(authorLink?.getAttribute("href") || ""),
          avatar: safeHttpUrl(imgEl?.getAttribute("src") || ""),
          url: safeHttpUrl(timeLink?.getAttribute("href") || safeUrl),
          published: timeEl?.getAttribute("datetime") || "",
          html: sanitizeHtml(contentEl?.innerHTML || ""),
          depth: 0,
        });
      } else {
        const authorUrlM = block.match(/<address[^>]*class="[^"]*p-author[^"]*"[^>]*>[\s\S]*?<a[^>]*href="([^"]+)"/i);
        const nameM = block.match(/class="[^"]*p-name[^"]*"[^>]*>([^<]*)<\/span>/i);
        const nickM = block.match(/class="[^"]*p-nickname[^"]*"[^>]*>([^<]*)<\/span>/i);
        const imgM = block.match(/<img[^>]*src="([^"]+)"[^>]*class="[^"]*u-photo[^"]*"/i)
          || block.match(/<img[^>]*class="[^"]*u-photo[^"]*"[^>]*src="([^"]+)"/i);
        const contentM = block.match(/<div[^>]*class="[^"]*e-content[^"]*"[^>]*>([\s\S]*?)<\/div>/i);
        const timeUrlM = block.match(/class="[^"]*published-at[^"]*"[\s\S]*?<a[^>]*href="([^"]+)"/i);
        const timeM = block.match(/<time[^>]*datetime="([^"]+)"/i);

        comments.push({
          id: `gts:${id}`,
          source: "mastodon",
          sourceLabel: "Fediverse",
          authorName: decodeXmlEntities((nameM?.[1] || nickM?.[1] || "Someone")).trim(),
          authorHandle: decodeXmlEntities(nickM?.[1] || "").trim(),
          authorUrl: safeHttpUrl(authorUrlM?.[1] || ""),
          avatar: safeHttpUrl(imgM?.[1] || ""),
          url: safeHttpUrl(timeUrlM?.[1] || safeUrl),
          published: timeM?.[1] || "",
          html: sanitizeHtml(contentM?.[1] || ""),
          depth: 0,
        });
      }
    }
  }

  return {
    venue: {
      key: "mastodon",
      label: handle ? `Mastodon (${handle})` : "Mastodon",
      url: safeUrl,
      repliesCount: Math.max(repliesCount, comments.length),
      favsCount,
      boostsCount,
    },
    comments,
  };
}

/**
 * Normalize Lemmy `/api/v3/comment/list` response into sorted comment items.
 */
export function normalizeLemmyComments(commentListJson, threadMeta = {}) {
  const raw = Array.isArray(commentListJson?.comments) ? commentListJson.comments : [];
  const visible = raw.filter((entry) => {
    const c = entry?.comment;
    return c && !c.deleted && !c.removed;
  });

  // Sort by materialized tree path ("0.123.456") so replies stay beneath parents.
  visible.sort((a, b) => {
    const pa = String(a?.comment?.path || "").split(".").map(Number);
    const pb = String(b?.comment?.path || "").split(".").map(Number);
    const len = Math.max(pa.length, pb.length);
    for (let i = 0; i < len; i++) {
      const va = pa[i] ?? -1;
      const vb = pb[i] ?? -1;
      if (va !== vb) return va - vb;
    }
    return 0;
  });

  const community = threadMeta.communityName ? `!${threadMeta.communityName}` : "Lemmy";
  const postUrl = safeHttpUrl(threadMeta.postUrl || "");

  return visible.map((entry) => {
    const c = entry.comment;
    const creator = entry.creator || {};
    const pathParts = String(c.path || "0").split(".").filter(Boolean);
    const depth = Math.max(0, pathParts.length - 2);
    const actorUrl = safeHttpUrl(creator.actor_id || "");
    let host = "";
    try {
      host = actorUrl ? new URL(actorUrl).hostname : "";
    } catch {
      host = "";
    }
    const handle = creator.name
      ? host ? `@${creator.name}@${host}` : `@${creator.name}`
      : "";

    const commentUrl = safeHttpUrl(
      c.ap_id || (postUrl ? `${postUrl}/comment/${c.id}` : "")
    );

    return {
      id: `lemmy:${c.id}`,
      source: "lemmy",
      sourceLabel: community,
      authorName: creator.display_name || creator.name || handle || "Someone",
      authorHandle: handle,
      authorUrl: actorUrl,
      avatar: safeHttpUrl(creator.avatar || ""),
      url: commentUrl,
      published: c.published || "",
      html: renderSafeMarkdown(c.content || ""),
      depth,
    };
  });
}

/**
 * Parse webmention.io JF2 feed into { reactions, comments }.
 */
export function normalizeWebmentions(jf2Json) {
  const children = Array.isArray(jf2Json?.children) ? jf2Json.children : [];
  const reactions = { likes: 0, reposts: 0, bookmarks: 0, avatars: [] };
  const comments = [];
  const seenAvatars = new Set();

  for (const item of children) {
    const prop = item?.["wm-property"] || "";
    const authorName = item?.author?.name || "";
    const authorUrl = safeHttpUrl(item?.author?.url || item?.url || "");
    const avatar = safeHttpUrl(item?.author?.photo || "");
    const itemUrl = safeHttpUrl(item?.url || item?.["wm-source"] || "");

    if (prop === "like-of" || prop === "repost-of" || prop === "bookmark-of") {
      if (prop === "like-of") reactions.likes += 1;
      if (prop === "repost-of") reactions.reposts += 1;
      if (prop === "bookmark-of") reactions.bookmarks += 1;
      if (avatar && !seenAvatars.has(avatar) && reactions.avatars.length < 16) {
        seenAvatars.add(avatar);
        reactions.avatars.push({ name: authorName, url: authorUrl || itemUrl, avatar });
      }
      continue;
    }

    const rawHtml = item?.content?.html || "";
    const rawText = item?.content?.text || "";
    let bodyHtml = "";
    if (rawHtml) {
      bodyHtml = sanitizeHtml(rawHtml);
    } else if (rawText) {
      bodyHtml = `<p>${escapeHtml(rawText)}</p>`;
    } else if (itemUrl) {
      bodyHtml = `<p>Mentioned this post at <a href="${escapeHtml(itemUrl)}" rel="nofollow noopener ugc" target="_blank">${escapeHtml(itemUrl)}</a>.</p>`;
    }

    let host = "";
    try {
      host = itemUrl ? new URL(itemUrl).hostname.replace(/^www\./, "") : "";
    } catch {
      host = "";
    }

    comments.push({
      id: `wm:${item?.["wm-id"] || itemUrl}`,
      source: "webmention",
      sourceLabel: "Webmention",
      authorName: authorName || host || "Webmention",
      authorHandle: host && authorName ? host : "",
      authorUrl: authorUrl || itemUrl,
      avatar,
      url: itemUrl,
      published: item?.published || item?.["wm-received"] || "",
      html: bodyHtml,
      depth: 0,
    });
  }

  return { reactions, comments };
}

function formatShortDate(iso) {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
}

if (typeof HTMLElement !== "undefined") {
  class PostDiscussionsElement extends HTMLElement {
    constructor() {
      super();
      this.diagnostics = { state: "idle", sources: {} };
    }

    connectedCallback() {
      if (this._initialized) return;
      this._initialized = true;
      this.load().catch((err) => {
        console.warn("post-discussions error:", err);
        this.diagnostics.error = String(err?.message || err);
        this.setAttribute("data-state", "error");
      });
    }

    getExplicitVenues() {
      const venues = [];
      for (const attr of Array.from(this.attributes)) {
        if (!attr.name.startsWith("data-venue-")) continue;
        const key = attr.name.slice("data-venue-".length).toLowerCase();
        const url = safeHttpUrl(attr.value);
        if (!key || !url) continue;
        venues.push({
          key,
          label: VENUE_LABELS[key] || (key.charAt(0).toUpperCase() + key.slice(1)),
          url,
          explicit: true,
        });
      }
      return venues;
    }

    async fetchMastodonThread(statusUrl) {
      const parsed = parseMastodonStatusUrl(statusUrl);
      if (!parsed) return null;
      const { origin, statusId } = parsed;

      // Numeric IDs belong to Mastodon/Pleroma/Akkoma JSON APIs; alphanumeric
      // ULIDs belong to GoToSocial, which locks /api/v1/* with 401 and exposes
      // CORS-enabled public HTML threads instead.
      if (/^\d+$/.test(statusId)) {
        try {
          const statusResp = await fetch(`${origin}/api/v1/statuses/${encodeURIComponent(statusId)}`);
          if (statusResp.ok) {
            const statusJson = await statusResp.json();
            let contextJson = { descendants: [] };
            try {
              const ctxResp = await fetch(`${origin}/api/v1/statuses/${encodeURIComponent(statusId)}/context`);
              if (ctxResp.ok) contextJson = await ctxResp.json();
            } catch {
              // Keep status card even if context fails.
            }
            return normalizeMastodonApiThread(statusJson, contextJson, statusUrl);
          }
        } catch {
          // Fall through to HTML thread fetch.
        }
      }

      const htmlResp = await fetch(statusUrl);
      if (!htmlResp.ok) return null;
      const html = await htmlResp.text();
      return parseGtsThreadHtml(html, statusUrl);
    }

    async fetchMastodonData(postUrl, explicitVenues) {
      const statusUrls = [];
      const seen = new Set();
      const addUrl = (u) => {
        const safe = safeHttpUrl(u);
        if (safe && !seen.has(safe)) {
          seen.add(safe);
          statusUrls.push(safe);
        }
      };

      for (const v of explicitVenues) {
        if (v.key === "mastodon" || v.key === "fediverse" || v.key === "gts") {
          addUrl(v.url);
        }
      }

      const feedUrl = safeHttpUrl(this.getAttribute("data-mastodon-feed") || "");
      if (feedUrl && postUrl) {
        try {
          const resp = await fetch(feedUrl);
          if (resp.ok) {
            const xmlText = await resp.text();
            for (const matchedUrl of parseMastodonRssMatches(xmlText, postUrl)) {
              addUrl(matchedUrl);
            }
          }
        } catch (err) {
          this.diagnostics.sources.mastodonFeedError = String(err?.message || err);
        }
      }

      if (statusUrls.length === 0) {
        return { venues: [], comments: [] };
      }

      const results = await Promise.allSettled(
        statusUrls.map((u) => this.fetchMastodonThread(u))
      );
      const venues = [];
      const comments = [];
      for (const res of results) {
        if (res.status !== "fulfilled" || !res.value) continue;
        venues.push(res.value.venue);
        comments.push(...res.value.comments);
      }
      return { venues, comments };
    }

    async fetchLemmyData(postUrl, explicitVenues) {
      const lemmyInstance = (this.getAttribute("data-lemmy-instance") || DEFAULT_LEMMY_INSTANCE).replace(/\/+$/, "");
      const postNorm = normalizeUrl(postUrl);
      const threads = new Map();

      if (postUrl) {
        try {
          const searchUrl = `${lemmyInstance}/api/v3/search?q=${encodeURIComponent(postUrl)}&type_=Url`;
          const resp = await fetch(searchUrl);
          if (resp.ok) {
            const data = await resp.json();
            for (const item of data?.posts || []) {
              const p = item?.post;
              if (!p?.id || normalizeUrl(p.url) !== postNorm) continue;
              const commName = item?.community?.name || "";
              const origin = lemmyInstance;
              const link = safeHttpUrl(`${origin}/post/${p.id}`) || safeHttpUrl(p.ap_id);
              threads.set(String(p.id), {
                origin,
                postId: String(p.id),
                communityName: commName,
                postUrl: link,
                commentsCount: Number(item?.counts?.comments || 0),
                score: Number(item?.counts?.score || 0),
                isOwn: commName.toLowerCase() === "lmorchard",
              });
            }
          }
        } catch (err) {
          this.diagnostics.sources.lemmySearchError = String(err?.message || err);
        }
      }

      for (const v of explicitVenues) {
        if (v.key !== "lemmy") continue;
        const ref = extractLemmyPostRef(v.url);
        if (ref && !threads.has(ref.postId)) {
          threads.set(ref.postId, {
            origin: ref.origin,
            postId: ref.postId,
            communityName: "",
            postUrl: v.url,
            commentsCount: 1, // Probe comments even if count unknown
            score: 0,
            isOwn: false,
          });
        }
      }

      const ordered = Array.from(threads.values()).sort((a, b) => {
        if (a.isOwn !== b.isOwn) return a.isOwn ? -1 : 1;
        return b.commentsCount - a.commentsCount;
      });

      const comments = [];
      const toFetch = ordered.filter((t) => t.commentsCount > 0).slice(0, MAX_LEMMY_THREADS);
      const commentResults = await Promise.allSettled(
        toFetch.map(async (t) => {
          const r = await fetch(`${t.origin}/api/v3/comment/list?post_id=${encodeURIComponent(t.postId)}&sort=Old&limit=50`);
          if (!r.ok) return { thread: t, list: [] };
          const json = await r.json();
          if (!t.communityName && json?.comments?.[0]?.community?.name) {
            t.communityName = json.comments[0].community.name;
          }
          return {
            thread: t,
            list: normalizeLemmyComments(json, t),
          };
        })
      );

      for (const res of commentResults) {
        if (res.status !== "fulfilled") continue;
        const { thread, list } = res.value;
        thread.commentsCount = Math.max(thread.commentsCount, list.length);
        comments.push(...list);
      }

      const venues = ordered.map((t) => ({
        key: "lemmy",
        label: t.communityName ? `Lemmy (!${t.communityName})` : "Lemmy",
        url: t.postUrl,
        repliesCount: t.commentsCount,
        score: t.score,
      }));

      return { venues, comments };
    }

    async fetchWebmentionsData(postUrl) {
      if (!postUrl) return { reactions: { likes: 0, reposts: 0, bookmarks: 0, avatars: [] }, comments: [] };
      try {
        const resp = await fetch(`${DEFAULT_WEBMENTION_API}?target=${encodeURIComponent(postUrl)}`);
        if (!resp.ok) return { reactions: { likes: 0, reposts: 0, bookmarks: 0, avatars: [] }, comments: [] };
        const json = await resp.json();
        return normalizeWebmentions(json);
      } catch (err) {
        this.diagnostics.sources.webmentionError = String(err?.message || err);
        return { reactions: { likes: 0, reposts: 0, bookmarks: 0, avatars: [] }, comments: [] };
      }
    }

    async load() {
      const postUrl = safeHttpUrl(this.getAttribute("url") || (typeof location !== "undefined" ? location.href : ""));
      const explicitVenues = this.getExplicitVenues();

      this.setAttribute("data-state", "loading");
      this.diagnostics = { state: "loading", postUrl, sources: {} };

      const [mastoRes, lemmyRes, wmRes] = await Promise.allSettled([
        this.fetchMastodonData(postUrl, explicitVenues),
        this.fetchLemmyData(postUrl, explicitVenues),
        this.fetchWebmentionsData(postUrl),
      ]);

      const masto = mastoRes.status === "fulfilled" ? mastoRes.value : { venues: [], comments: [] };
      const lemmy = lemmyRes.status === "fulfilled" ? lemmyRes.value : { venues: [], comments: [] };
      const wm = wmRes.status === "fulfilled"
        ? wmRes.value
        : { reactions: { likes: 0, reposts: 0, bookmarks: 0, avatars: [] }, comments: [] };

      // Merge explicit + discovered venues, deduping by normalized URL while
      // keeping discovered stats (replies/favs/boosts/score).
      const venueMap = new Map();
      for (const v of [...masto.venues, ...lemmy.venues, ...explicitVenues]) {
        const norm = normalizeUrl(v.url) || v.url;
        if (!norm) continue;
        const existing = venueMap.get(norm);
        if (!existing) {
          venueMap.set(norm, { ...v });
        } else {
          venueMap.set(norm, {
            ...existing,
            ...v,
            repliesCount: v.repliesCount ?? existing.repliesCount,
            favsCount: v.favsCount ?? existing.favsCount,
            boostsCount: v.boostsCount ?? existing.boostsCount,
            score: v.score ?? existing.score,
          });
        }
      }

      const venues = Array.from(venueMap.values());
      const comments = [...masto.comments, ...lemmy.comments, ...wm.comments];
      const reactionTotal = wm.reactions.likes + wm.reactions.reposts + wm.reactions.bookmarks;

      this.diagnostics.sources = {
        mastodonVenues: masto.venues.length,
        mastodonComments: masto.comments.length,
        lemmyVenues: lemmy.venues.length,
        lemmyComments: lemmy.comments.length,
        webmentions: wm.comments.length + reactionTotal,
      };
      this.diagnostics.totalResponses = comments.length + reactionTotal;
      this.setAttribute("data-total-responses", String(this.diagnostics.totalResponses));

      if (venues.length === 0 && comments.length === 0 && reactionTotal === 0) {
        this.hidden = true;
        this.diagnostics.state = "empty";
        this.setAttribute("data-state", "empty");
        return;
      }

      this.hidden = false;
      this.render({ venues, reactions: wm.reactions, comments });
      this.diagnostics.state = "ready";
      this.setAttribute("data-state", "ready");
    }

    render({ venues, reactions, comments }) {
      this.replaceChildren();

      const header = document.createElement("div");
      header.className = "pd-header";
      const h3 = document.createElement("h3");
      h3.className = "pd-title";
      h3.textContent = "Fediverse & Web Discussions";
      header.appendChild(h3);

      const status = document.createElement("span");
      status.className = "pd-status";
      status.textContent = comments.length > 0
        ? `${comments.length} ${comments.length === 1 ? "response" : "responses"}`
        : "Open threads";
      header.appendChild(status);
      this.appendChild(header);

      if (venues.length > 0) {
        const nav = document.createElement("nav");
        nav.className = "discussion-venues";
        nav.setAttribute("aria-label", "Discuss elsewhere");

        const label = document.createElement("span");
        label.className = "discussion-venues-label";
        label.textContent = "Discuss on:";
        nav.appendChild(label);

        for (const v of venues) {
          const a = document.createElement("a");
          a.className = "discussion-venue-link";
          a.href = v.url;
          a.rel = "nofollow noopener";
          a.target = "_blank";

          const titleSpan = document.createElement("span");
          titleSpan.textContent = v.label;
          a.appendChild(titleSpan);

          const stats = [];
          if (v.repliesCount > 0) stats.push(`${v.repliesCount} ${v.repliesCount === 1 ? "reply" : "replies"}`);
          if (v.favsCount > 0) stats.push(`${v.favsCount} fav`);
          if (v.boostsCount > 0) stats.push(`${v.boostsCount} boost`);
          if (v.score > 0 && v.key === "lemmy") stats.push(`${v.score} pts`);
          if (stats.length > 0) {
            const meta = document.createElement("span");
            meta.className = "pd-venue-meta";
            meta.textContent = `(${stats.join(", ")})`;
            a.appendChild(meta);
          }

          nav.appendChild(a);
        }
        this.appendChild(nav);
      }

      const reactionParts = [];
      if (reactions.likes > 0) reactionParts.push(`${reactions.likes} ${reactions.likes === 1 ? "like" : "likes"}`);
      if (reactions.reposts > 0) reactionParts.push(`${reactions.reposts} ${reactions.reposts === 1 ? "repost" : "reposts"}`);
      if (reactions.bookmarks > 0) reactionParts.push(`${reactions.bookmarks} ${reactions.bookmarks === 1 ? "bookmark" : "bookmarks"}`);

      if (reactionParts.length > 0) {
        const bar = document.createElement("div");
        bar.className = "pd-reactions";
        const text = document.createElement("span");
        text.textContent = `Webmentions: ${reactionParts.join(" · ")}`;
        bar.appendChild(text);

        if (reactions.avatars.length > 0) {
          const avWrap = document.createElement("span");
          avWrap.className = "pd-reaction-avatars";
          for (const av of reactions.avatars) {
            const link = document.createElement("a");
            link.href = av.url || "#";
            link.title = av.name || "Webmention";
            link.rel = "nofollow noopener ugc";
            link.target = "_blank";
            const img = document.createElement("img");
            img.src = av.avatar;
            img.alt = av.name || "";
            img.loading = "lazy";
            link.appendChild(img);
            avWrap.appendChild(link);
          }
          bar.appendChild(avWrap);
        }
        this.appendChild(bar);
      }

      if (comments.length > 0) {
        const list = document.createElement("ol");
        list.className = "pd-list";

        for (const c of comments) {
          const li = document.createElement("li");
          li.className = "pd-item";
          if (c.source) {
            li.dataset.source = c.source;
          }
          if (c.depth > 0) {
            li.style.setProperty("--pd-depth", String(c.depth));
          }

          const head = document.createElement("div");
          head.className = "pd-item-head";

          if (c.avatar) {
            const img = document.createElement("img");
            img.className = "pd-avatar";
            img.src = c.avatar;
            img.alt = "";
            img.loading = "lazy";
            head.appendChild(img);
          }

          const authorEl = document.createElement(c.authorUrl ? "a" : "span");
          authorEl.className = "pd-author";
          authorEl.textContent = c.authorName;
          if (c.authorUrl) {
            authorEl.href = c.authorUrl;
            authorEl.rel = "nofollow noopener ugc";
            authorEl.target = "_blank";
          }
          head.appendChild(authorEl);

          if (c.authorHandle) {
            const handleEl = document.createElement("span");
            handleEl.className = "pd-handle";
            handleEl.textContent = c.authorHandle;
            handleEl.title = c.authorHandle;
            head.appendChild(handleEl);
          }

          const badge = document.createElement("span");
          badge.className = "pd-source-badge";
          badge.textContent = c.sourceLabel;
          head.appendChild(badge);

          const dateLabel = formatShortDate(c.published);
          if (c.url || dateLabel) {
            const timeEl = document.createElement(c.url ? "a" : "span");
            timeEl.className = "pd-time";
            timeEl.textContent = dateLabel || "link";
            if (c.url) {
              timeEl.href = c.url;
              timeEl.rel = "nofollow noopener ugc";
              timeEl.target = "_blank";
            }
            head.appendChild(timeEl);
          }

          li.appendChild(head);

          const body = document.createElement("div");
          body.className = "pd-body";
          body.innerHTML = c.html;
          li.appendChild(body);

          list.appendChild(li);
        }

        this.appendChild(list);
      }
    }
  }

  if (typeof customElements !== "undefined" && !customElements.get("post-discussions")) {
    customElements.define("post-discussions", PostDiscussionsElement);
  }
}
