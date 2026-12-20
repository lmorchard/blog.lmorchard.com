import test from "node:test";
import assert from "node:assert/strict";

import {
  normalizeUrl,
  safeHttpUrl,
  parseMastodonRssMatches,
  parseMastodonStatusUrl,
  extractLemmyPostRef,
  parseGtsThreadHtml,
  normalizeMastodonApiThread,
  normalizeLemmyComments,
  normalizeWebmentions,
  renderSafeMarkdown,
} from "./post-discussions.js";

test("normalizeUrl strips protocol, www, trailing slash, and fragment", () => {
  assert.equal(
    normalizeUrl("HTTPS://www.blog.lmorchard.com/2026/12/18/w51/#comments"),
    "blog.lmorchard.com/2026/12/18/w51"
  );
  assert.equal(
    normalizeUrl("http://blog.lmorchard.com/2026/12/18/w51"),
    "blog.lmorchard.com/2026/12/18/w51"
  );
  assert.equal(safeHttpUrl("javascript:alert(1)"), "");
  assert.equal(safeHttpUrl("https://lemmy.world/post/1"), "https://lemmy.world/post/1");
});

test("parseMastodonRssMatches matches @blog GoToSocial RSS items by post URL", () => {
  const rss = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:content="http://purl.org/rss/1.0/modules/content/">
  <channel>
    <item>
      <link>https://gts.lmorchard.com/@blog/statuses/01MA5WDXQXXB76QB7SXQH2V0D1</link>
      <content:encoded><![CDATA[<p>Week 51</p><p><a href="https://blog.lmorchard.com/2026/12/18/w51/">https://blog.lmorchard.com/2026/12/18/w51/</a></p>]]></content:encoded>
    </item>
    <item>
      <link>https://gts.lmorchard.com/@blog/statuses/01M9KSXZKYR6CDCN41QYCNWJ84</link>
      <content:encoded><![CDATA[<p>Week 50</p><p><a href="https://blog.lmorchard.com/2026/12/11/w50/">https://blog.lmorchard.com/2026/12/11/w50/</a></p>]]></content:encoded>
    </item>
  </channel>
</rss>`;

  assert.deepEqual(
    parseMastodonRssMatches(rss, "https://blog.lmorchard.com/2026/12/18/w51/"),
    ["https://gts.lmorchard.com/@blog/statuses/01MA5WDXQXXB76QB7SXQH2V0D1"]
  );
  assert.deepEqual(
    parseMastodonRssMatches(rss, "https://blog.lmorchard.com/2026/12/18/other/"),
    []
  );
});

test("parseMastodonStatusUrl and extractLemmyPostRef parse URLs safely", () => {
  assert.deepEqual(
    parseMastodonStatusUrl("https://gts.lmorchard.com/@blog/statuses/01MA5WDXQXXB76QB7SXQH2V0D1"),
    { origin: "https://gts.lmorchard.com", statusId: "01MA5WDXQXXB76QB7SXQH2V0D1" }
  );
  assert.deepEqual(
    extractLemmyPostRef("https://lemmy.world/post/55660180"),
    { origin: "https://lemmy.world", postId: "55660180" }
  );
  assert.equal(extractLemmyPostRef("https://lemmy.world/c/lmorchard"), null);
});

test("parseGtsThreadHtml extracts counts and reply articles from GoToSocial HTML", () => {
  const html = `
  <section class="thread thread-main">
    <article class="status expanded" id="01M14JQ99">
      <header class="status-header">
        <address class="p-author h-card">
          <span class="p-nickname">@blog</span>
        </address>
      </header>
      <aside class="status-info">
        <dl class="stats-grouping"><div class="stats-item" title="Replies"><dd>1</dd></div></dl>
        <dl class="stats-more-info-content">
          <div class="stats-item" title="Faves"><dd>3</dd></div>
          <div class="stats-item" title="Boosts"><dd>2</dd></div>
        </dl>
      </aside>
    </article>
  </section>
  <section class="thread thread-replies">
    <article class="status" id="01M14JQA2">
      <header class="status-header">
        <address class="p-author h-card">
          <a href="https://example.social/@alice" class="u-url u-uid">
            <img src="https://example.social/avatar.png" class="u-photo">
            <span class="p-name">Alice</span>
            <span class="p-nickname">@alice@example.social</span>
          </a>
        </address>
      </header>
      <div class="status-body"><div class="content e-content"><p>Nice post!</p></div></div>
      <aside class="status-info">
        <div class="stats-item published-at">
          <a href="https://example.social/@alice/1" class="u-url">
            <time class="dt-published" datetime="2026-12-20T12:00:00Z">Dec 20</time>
          </a>
        </div>
      </aside>
    </article>
  </section>`;

  const parsed = parseGtsThreadHtml(html, "https://gts.lmorchard.com/@blog/statuses/01M14JQ99");
  assert.equal(parsed.venue.label, "Mastodon (@blog)");
  assert.equal(parsed.venue.repliesCount, 1);
  assert.equal(parsed.venue.favsCount, 3);
  assert.equal(parsed.venue.boostsCount, 2);
  assert.equal(parsed.comments.length, 1);
  assert.equal(parsed.comments[0].authorName, "Alice");
  assert.equal(parsed.comments[0].authorHandle, "@alice@example.social");
  assert.equal(parsed.comments[0].url, "https://example.social/@alice/1");
});

test("normalizeMastodonApiThread computes reply depth and formats counts", () => {
  const status = {
    id: "100",
    url: "https://mastodon.social/@user/100",
    replies_count: 2,
    favourites_count: 5,
    reblogs_count: 1,
    account: { acct: "user@mastodon.social" },
  };
  const context = {
    descendants: [
      {
        id: "101",
        in_reply_to_id: "100",
        url: "https://mastodon.social/@bob/101",
        created_at: "2026-12-20T10:00:00Z",
        content: "<p>Top reply</p>",
        account: { username: "bob", display_name: "Bob", acct: "bob", url: "https://mastodon.social/@bob" },
      },
      {
        id: "102",
        in_reply_to_id: "101",
        url: "https://mastodon.social/@user/102",
        created_at: "2026-12-20T10:05:00Z",
        content: "<p>Nested reply</p>",
        account: { username: "user", display_name: "User", acct: "user", url: "https://mastodon.social/@user" },
      },
    ],
  };
  const out = normalizeMastodonApiThread(status, context);
  assert.equal(out.venue.favsCount, 5);
  assert.equal(out.comments.length, 2);
  assert.equal(out.comments[0].depth, 0);
  assert.equal(out.comments[1].depth, 1);
});

test("normalizeLemmyComments sorts by path tree, skips deleted, and escapes HTML in markdown", () => {
  const payload = {
    comments: [
      {
        comment: { id: 2, content: "Reply to 1 <script>alert(1)</script>", path: "0.1.2", deleted: false, removed: false, published: "2026-12-20T02:00:00Z", ap_id: "https://lemmy.world/comment/2" },
        creator: { name: "alice", actor_id: "https://lemmy.world/u/alice" },
      },
      {
        comment: { id: 1, content: "Root **bold** [link](https://example.com)", path: "0.1", deleted: false, removed: false, published: "2026-12-20T01:00:00Z", ap_id: "https://lemmy.world/comment/1" },
        creator: { name: "bob", actor_id: "https://lemmy.world/u/bob" },
      },
      {
        comment: { id: 3, content: "Deleted", path: "0.3", deleted: true, removed: false },
        creator: { name: "eve" },
      },
    ],
  };

  const out = normalizeLemmyComments(payload, { communityName: "lmorchard", postUrl: "https://lemmy.world/post/10" });
  assert.equal(out.length, 2);
  assert.equal(out[0].id, "lemmy:1");
  assert.equal(out[0].depth, 0);
  assert.equal(out[0].sourceLabel, "!lmorchard");
  assert.match(out[0].html, /<strong>bold<\/strong>/);
  assert.match(out[0].html, /href="https:\/\/example\.com\/"/);
  assert.equal(out[1].id, "lemmy:2");
  assert.equal(out[1].depth, 1);
  assert.doesNotMatch(out[1].html, /<script>/);
  assert.match(out[1].html, /&lt;script&gt;/);
});

test("normalizeWebmentions separates reactions from replies", () => {
  const jf2 = {
    children: [
      { "wm-id": 1, "wm-property": "like-of", author: { name: "A", photo: "https://a.example/1.png", url: "https://a.example" } },
      { "wm-id": 2, "wm-property": "repost-of", author: { name: "B", url: "https://b.example" } },
      {
        "wm-id": 3,
        "wm-property": "mention-of",
        url: "https://makoism.com/espresso-shots/",
        "wm-received": "2026-12-13T12:13:29Z",
        author: { name: "Mako" },
        content: { text: "Great post!" },
      },
    ],
  };
  const out = normalizeWebmentions(jf2);
  assert.equal(out.reactions.likes, 1);
  assert.equal(out.reactions.reposts, 1);
  assert.equal(out.reactions.avatars.length, 1);
  assert.equal(out.comments.length, 1);
  assert.equal(out.comments[0].authorName, "Mako");
  assert.match(out.comments[0].html, /Great post!/);
});

test("renderSafeMarkdown rejects javascript: links", () => {
  const html = renderSafeMarkdown("[click](javascript:alert(1))");
  assert.doesNotMatch(html, /href=/);
});
