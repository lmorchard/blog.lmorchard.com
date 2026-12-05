---
title: tools.lmorchard.com joins the chat
date: 2026-12-01 12:00:00 -0800
draft: false
tags:
  - golang
  - webdev
  - tools
  - side-projects
  - linkding
  - outposts
type: entry
layout: post
thumbnail: barn-images-t5YUoHW6zRo-unsplash-dithered.png
---

TL;DR: Inspired by Simon Willison's tool clearinghouse, I launched tools.lmorchard.com—a hybrid Go static site generator that hosts standalone in-browser widgets directly while crawling Linkding bookmarks to build a curated catalog of personal utilities.

<!--more-->

<figure class="wide">

![Assorted handheld tools arranged in a wooden workshop tool rack](./barn-images-t5YUoHW6zRo-unsplash-dithered.png)
<figcaption>Photo by <a href="https://unsplash.com/@barnimages?utm_source=unsplash&amp;utm_medium=referral&amp;utm_content=creditCopyText">Barn Images</a> on <a href="https://unsplash.com/photos/assorted-handheld-tools-in-tool-rack-t5YUoHW6zRo?utm_source=unsplash&amp;utm_medium=referral&amp;utm_content=creditCopyText">Unsplash</a></figcaption>
</figure>

<nav role="navigation" class="table-of-contents"></nav>

I have a recurring habit of building little single-purpose tools that sit in odd corners of the internet. Over the years, they tend to scatter everywhere: single-file HTML scratchpads, one-off CLI scripts in forgotten git checkouts, CodePens, Gists, and snippets buried inside old blog posts.

A lot of these little utilities are too small to justify their own full-blown repository with continuous integration, issue trackers, and release ceremony. But without a dedicated home, they rot in scratch folders or vanish into chat scrollback.

## Simon Willison inspiration

For a while now, I've admired [Simon Willison's tool site](https://tools.simonwillison.net/). He set up a dedicated subdomain to collect miscellaneous HTML+JavaScript tools—mostly small, prompt-driven experiments in browser APIs, audio toys, calculators, and visualizers.

<figure>

![Screenshot of tools.simonwillison.net showing recent additions and library filters](tools-simonwillison-net.png)
<figcaption>Simon Willison's tool clearinghouse at tools.simonwillison.net</figcaption>
</figure>

What makes Simon's setup great is the sheer lack of friction. If you have an idea for a simple web utility, you drop an HTML file into a repo, and it's immediately live on the web under your own domain name. It treats the web browser as the ultimate runtime environment: zero installation, client-side execution, and URLs that just work.

I wanted something similar, but with a twist tailored to how I work.

## Enter, tools.lmorchard.com

This week I finally built [tools.lmorchard.com](https://tools.lmorchard.com/) ([source on GitHub](https://github.com/lmorchard/tools.lmorchard.com)).

<figure>

![Screenshot of tools.lmorchard.com showing kind facets (In-Browser Widget, Repository, CLI Tool) and tag navigation](tools-lmorchard-com.png)
<figcaption>tools.lmorchard.com: combining local hosted widgets with curated Linkding bookmarks</figcaption>
</figure>

Rather than splitting the project into separate repositories—one for the site and others for each widget—I structured it as a single, self-contained Go static site generator that handles two distinct jobs at the same time:

1. **Hosted In-Browser Widgets**: Raw, client-side HTML/JS tools live directly in the `tools/` directory of the repository (like [codenamer](https://tools.lmorchard.com/codenamer/), a codename generator). These are zero-dependency, framework-free files that run perfectly if you double-click them in a local file manager. The static generator copies them verbatim to the build output root so they are served directly at clean URLs.

2. **A Curated Catalog Directory**: In addition to hosting local widgets, the generator queries my self-hosted [Linkding](https://github.com/sissbruecker/linkding) bookmark archive for anything tagged with `tools.lmorchard.com`. This pulls my external CLI utilities (like `me-to-markdown`, `wideboi`, and `feedspool-go`), GitHub repositories, and web tools into a single browsable index without maintaining a separate database.

## Lowering activation energy

When creating a new tool only requires creating a single HTML file—or bookmarking a repo in Linkding with a single tag—the threshold to tinker drops to near zero. It gives small, single-purpose software a permanent place to live on my own domain.

We'll see if that actually helps me, or if this just kind of hangs around as a stale archive. Either way, a nice thing is that this is a static site, so it's made to be neglected or updated as much as strikes my fancy.
