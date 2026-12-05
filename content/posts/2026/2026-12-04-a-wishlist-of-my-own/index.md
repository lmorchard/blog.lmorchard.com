---
title: A Wishlist of My Own
date: 2026-12-04T12:00:00-08:00
draft: false
thumbnail: wishlist-grid-view.png
tags:
  - linkding
  - golang
  - ssg
  - webdev
  - scraping
  - projects
layout: post
type: entry
---

**TL;DR**: I turned a pile of Linkding bookmarks into [wishlist.lmorchard.com](https://wishlist.lmorchard.com) using [linkding-wishlist-ssg](https://github.com/lmorchard/linkding-wishlist-ssg)—a Go-based static site generator with an Airtable-like wishlist explorer that scrapes prices with headless Chrome and rebuilds quietly from a machine in my basement.

<!--more-->

## The itch

The holidays are coming, so of course that got me thinking about wishlists, and somehow that turned into a new website, [wishlist.lmorchard.com](https://wishlist.lmorchard.com), and a new git repository, [linkding-wishlist-ssg](https://github.com/lmorchard/linkding-wishlist-ssg).

Because wishlists are handy, I have some history here. Twenty-two years ago, I wrote about hacking together an automated [Wish-of-the-Month Club](/2004/06/16/wishofthemonthclub1/) using Amazon's then-brand-new XML API and `xsltproc`. 

Back in 2004, you could just politely ask Amazon for your wishlist data with a free developer token. But, alas, today the [mashups of Web 2.0](https://en.wikipedia.org/wiki/Mashup_(web_application_hybrid)) are long gone. Amazon dropped that XML API, their wishlists stopped supporting external sites, third-party wishlist apps are clunky commercial silos, and pulling product data means dodging bot-detection walls.

<figure class="image-figure">
<img src="aa4ac305e016.png" alt="Product photo of a USB-A microphone with a push-to-talk button and four programmable keys, marketed for American Truck Simulator"><figcaption>Exhibit A: a USB CB radio microphone I do not need. But I want it.</figcaption>
</figure>

I had an idea, though: I've been getting really cozy with my personal Linkding server lately. I can just tag a bunch of things `wishlist` and do whatever I want. You know, like render them as a shopping list.

At first, I thought of this as just another flavor of listing out bookmarks—basically [linkding-ssg](https://github.com/lmorchard/linkding-ssg) with a different coat of paint, churning out links in reverse-chronological order. 

But looking at what I actually wanted to *do* with a wishlist—filter by price range, check what's on sale or out of stock, cluster by store to plan a neighborhood shopping walk, pivot across tags—I realized this isn't just an archive feed. It works much better as an Airtable-like data explorer. 

Yeah, that's nerd-shit, but it has a lot going for it: One bookmark per want, every item becomes a first-class tabular record. Store grouping falls out of the URL hostname. Tags are pivots. Fun stuff abounds.

<image-gallery class="wide">

  <img src="wishlist-table-view.png" alt="wishlist.lmorchard.com dense table view showing item titles, store domains, extracted prices, tag chips, and availability status" />

  <img src="wishlist-grid-view.png" alt="wishlist.lmorchard.com grid card view showing product cards with locally cached thumbnail images, prices, and direct links" />

</image-gallery>

## The Go sprint

Once the [initial spec](https://github.com/lmorchard/linkding-wishlist-ssg/blob/main/docs/SPEC.md) stopped wriggling, it went fast—[eighteen small PRs](https://github.com/lmorchard/linkding-wishlist-ssg/pulls?q=is%3Apr+is%3Aclosed) over a long weekend:

* **v0.1 through v0.6 in one evening:** Started with a naive list in static HTML, added a local SQLite store for [price history](https://github.com/lmorchard/linkding-wishlist-ssg/commit/734fd98), wired up [`dead`](https://github.com/lmorchard/linkding-wishlist-ssg/pull/5) and [`unavailable`](https://github.com/lmorchard/linkding-wishlist-ssg/pull/6) states, and ended with the browser-backed Amazon scraper.

* **Fail-open price extraction:** [JSON-LD `Offer`](https://jsonld.com/product/) first, OpenGraph second, per-site adapters third, and manual overrides in bookmark notes last. If it can't find a price, it renders without one.

* **CDP scraping for Amazon:** Amazon hates bots, but I'm not a bot—it's my wishlist and I want it now, damn it. The tool [drives a real Chrome instance over CDP](https://github.com/lmorchard/linkding-wishlist-ssg/pull/7) to view source, throttled to a few polite requests per hour so my house doesn't get banned from Amazon shopping.

* **One JSON blob instead of hundreds of HTML pages:** Ditching the sprawling pile of pre-baked store, tag, and archive pages for a [single embedded JSON manifest](https://github.com/lmorchard/linkding-wishlist-ssg/pull/11). Even with 1,500+ items, a text payload of a few hundred kilobytes is orders of magnitude smaller than the product images sitting next to it.

* **In-memory data explorer:** Hand that JSON to a modest slice of vanilla JS, and suddenly you have [tag facet chips](https://github.com/lmorchard/linkding-wishlist-ssg/pull/15), [price-bucket slicing](https://github.com/lmorchard/linkding-wishlist-ssg/pull/17), [priority sorting](https://github.com/lmorchard/linkding-wishlist-ssg/pull/19), search, and a [table/grid view toggle](https://github.com/lmorchard/linkding-wishlist-ssg/pull/11). Zero latency, zero page reloads.

* **Local thumbnail caching:** [Caching images locally](https://github.com/lmorchard/linkding-wishlist-ssg/pull/14) so the browser never hammers remote CDNs on load.

## Built to be neglected

Now this thing runs from a cron job in my homelab. Nobody watches it. It just happens, hourly, and the site is incrementally more correct than it was an hour ago.

That's most of what I want out of software, honestly: small, self-contained, home-cooked tools that quietly mind their own business.

And also, now you know what I want for Christmas. If you happen to use Linkding, or can get folks you know using Linkding, this thingy might help you out too.
