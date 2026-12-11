// The 10 PRINT maze as a page background.
//
//   10 PRINT CHR$(205.5+RND(1)); : GOTO 10
//
// CHR$(205) is "\" and CHR$(206) is "/" in PETSCII; printing one at random per
// character cell fills the screen with a maze. See http://10print.org/
//
// Rendered as independent document-positioned horizontal canvas strips
// (chunkRows * cell tall, e.g. 384px) inside <maze-background display: contents>
// rather than a single document-spanning layer or clipped container:
//
//   * A single full-document layer or clipped stacking context (~11,000px+ on
//     long posts, 22,000px+ device pixels on Retina) hits Firefox WebRender's
//     picture-cache surface limits and stops rendering partway down the page.
//     Independent <= 384px strips in the root stacking context stay well within
//     tile/texture limits at any document length.
//   * Because the strips are position: absolute inside the document, the
//     browser composites and scrolls them off the main thread with zero scroll
//     lag and zero per-frame scroll work (unlike a fixed viewport canvas).
//   * Each cell is a pure deterministic hash cellAt(col, row) from the seed, so
//     adjacent strips meet seamlessly corner-to-corner with no tiling period
//     and arbitrary vertical extent.
//   * Strips are lazily populated via IntersectionObserver and sweep in
//     left-to-right, top-to-bottom like a C64 print loop (honouring
//     prefers-reduced-motion), with a short-lived phosphor overlay that paints
//     newly drawn cells brighter in --theme-text and fades them down into
//     --pattern-ink.
//
// The ink colours are resolved from --pattern-ink and --theme-text, and
// install() watches both themechange and prefers-color-scheme to re-tint
// drawn strips on theme changes.

const LAST_SEEN_KEY = "mazeLastSeen";
const VISIT_WINDOW_MS = 24 * 60 * 60 * 1000; // 1 day

const DEFAULTS = {
  cell: 24, // px per PETSCII cell
  lineWidth: 1,
  chunkRows: 16, // rows per canvas strip (16 * 24 = 384px)
  rowMs: 120, // C64 scanline sweep duration per row in ms (~1.9s/strip, ~8-10 cells/frame)
  maxQueueMs: 2800, // cap total sweep time when many strips enter at once
  phosphorMs: 420, // phosphor decay duration for freshly drawn cells
  phosphorAlpha: 0.55, // peak overlay opacity in --theme-text before decaying to --pattern-ink
  initialFraction: null, // null = 0.75 on first visit or >1 day away, 1 within 1 day
  returningFraction: 1,
  firstVisitFraction: 0.75,
  seed: null, // null (the default) = fresh random maze per page load
};

export class MazeBackground {
  constructor(options = {}) {
    this.opts = { ...DEFAULTS, ...options };
    this.seed =
      this.opts.seed == null || Number.isNaN(this.opts.seed)
        ? (Math.random() * 0xffffffff) | 0
        : this.opts.seed | 0;
    this.container = this.opts.container ?? null;
    this.chunks = [];
    this.hotCells = [];
    this.glowCanvas = null;
    this.glowRows = 0;
    this.glowWidth = 0;
    this.glowDpr = 0;
    this.ink = null;
    this.hotInk = null;
    this.width = 0;
    this.height = 0;
    this.rafId = null;
    this.lastFrameTime = null;
    this.cellCarry = 0;
  }

  // Pure function of position, rather than Math.random() memoised in a Map.
  // Nothing can reshuffle on resize or scroll, every strip is reproducible
  // from the seed alone, and an arbitrarily long document costs no state.
  cellAt(col, row) {
    let h =
      (Math.imul(col | 0, 0x1f1f1f1f) ^ Math.imul(row | 0, 0x27220a95)) ^ this.seed;
    h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
    h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
    h ^= h >>> 15;
    return (h & 1) === 1;
  }

  // --pattern-ink is a color-mix(), and reading a custom property back gives the
  // unresolved token rather than a colour. Assigning it to a real `color`
  // property on a throwaway element and reading the computed value is what
  // resolves it — and it resolves against wherever the probe sits in the tree,
  // so it picks up the current theme with no knowledge of how themes are
  // implemented.
  resolveCssColor(value) {
    const probe = document.createElement("div");
    probe.style.color = value;
    probe.style.display = "none";
    document.documentElement.appendChild(probe);
    const resolved = getComputedStyle(probe).color;
    probe.remove();
    return resolved;
  }

  resolveInk() {
    return this.resolveCssColor("var(--pattern-ink)");
  }

  resolveHotInk() {
    return this.resolveCssColor("var(--theme-text)");
  }

  prefersReducedMotion() {
    return this.reducedMotionQuery?.matches ?? false;
  }

  currentDpr() {
    return Math.min(window.devicePixelRatio || 1, 3);
  }

  prepareCanvas(chunk, width, stripH, dpr) {
    const { cell } = this.opts;
    const canvas = chunk.canvas;
    const pxW = Math.ceil(width * dpr);
    const pxH = Math.ceil(stripH * dpr);
    if (canvas.width !== pxW) canvas.width = pxW;
    if (canvas.height !== pxH) canvas.height = pxH;
    canvas.style.width = `${width}px`;
    canvas.style.height = `${stripH}px`;
    chunk.width = width;
    chunk.stripH = stripH;
    chunk.cols = Math.ceil(width / cell);
    chunk.rows = Math.ceil(stripH / cell);
    chunk.dpr = dpr;
  }

  drawRange(chunk, fromIdx, toIdx, hotList = null, now = 0) {
    if (toIdx <= fromIdx) return;
    const { cell, lineWidth } = this.opts;
    const cols = chunk.cols;
    const dpr = chunk.dpr;
    const ctx = chunk.canvas.getContext("2d");
    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.strokeStyle = this.ink;
    ctx.lineWidth = lineWidth;
    ctx.beginPath();
    for (let idx = fromIdx; idx < toIdx; idx++) {
      const r = Math.floor(idx / cols);
      const col = idx - r * cols;
      const x = col * cell;
      const y = r * cell;
      const globalRow = chunk.rowStart + r;
      if (this.cellAt(col, globalRow)) {
        ctx.moveTo(x, y);
        ctx.lineTo(x + cell, y + cell);
      } else {
        ctx.moveTo(x, y + cell);
        ctx.lineTo(x + cell, y);
      }
      if (hotList) {
        hotList.push({ col, globalRow, bornAt: now });
      }
    }
    ctx.stroke();
    ctx.restore();
  }

  hideGlow() {
    if (!this.glowCanvas) return;
    this.glowCanvas.style.display = "none";
    this.glowCanvas.width = 0;
    this.glowCanvas.height = 0;
    this.glowRows = 0;
    this.glowWidth = 0;
    this.glowDpr = 0;
  }

  renderGlow(now) {
    const { cell, lineWidth, phosphorMs, phosphorAlpha } = this.opts;
    if (!this.container || phosphorMs <= 0 || phosphorAlpha <= 0) {
      this.hotCells.length = 0;
      this.hideGlow();
      return;
    }

    // Prune decayed cells and compute the active vertical row span
    let write = 0;
    let minRow = Infinity;
    let maxRow = -Infinity;
    for (let i = 0; i < this.hotCells.length; i++) {
      const item = this.hotCells[i];
      if (now - item.bornAt < phosphorMs) {
        this.hotCells[write++] = item;
        if (item.globalRow < minRow) minRow = item.globalRow;
        if (item.globalRow > maxRow) maxRow = item.globalRow;
      }
    }
    this.hotCells.length = write;

    if (write === 0) {
      this.hideGlow();
      return;
    }

    // Keep the overlay bounded to a small window so it never creates a tall surface
    const maxOverlayRows = this.opts.chunkRows;
    if (maxRow - minRow + 1 > maxOverlayRows) {
      minRow = maxRow - maxOverlayRows + 1;
    }

    const topPx = minRow * cell;
    const rowsSpan = maxRow - minRow + 1;
    const neededH = Math.max(1, Math.min(rowsSpan * cell, this.height - topPx));
    if (neededH <= 0) {
      this.hideGlow();
      return;
    }

    if (!this.glowCanvas) {
      this.glowCanvas = document.createElement("canvas");
      this.glowCanvas.dataset.mazeGlow = "true";
      this.container.appendChild(this.glowCanvas);
    }

    const dpr = this.currentDpr();
    const width = this.width;
    const pxW = Math.ceil(width * dpr);
    const pxH = Math.ceil(neededH * dpr);

    if (
      this.glowCanvas.width !== pxW ||
      this.glowCanvas.height !== pxH ||
      this.glowWidth !== width ||
      this.glowDpr !== dpr
    ) {
      this.glowCanvas.width = pxW;
      this.glowCanvas.height = pxH;
      this.glowCanvas.style.width = `${width}px`;
      this.glowCanvas.style.height = `${neededH}px`;
      this.glowWidth = width;
      this.glowRows = rowsSpan;
      this.glowDpr = dpr;
    }

    this.glowCanvas.style.top = `${topPx}px`;
    if (this.glowCanvas.style.display === "none") {
      this.glowCanvas.style.display = "";
    }

    const ctx = this.glowCanvas.getContext("2d");
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, this.glowCanvas.width, this.glowCanvas.height);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.strokeStyle = this.hotInk;
    ctx.lineWidth = lineWidth;

    // Quantise fade into 16 alpha buckets so each frame needs at most 16 strokes
    const BUCKETS = 16;
    const buckets = Array.from({ length: BUCKETS }, () => []);
    for (let i = 0; i < write; i++) {
      const item = this.hotCells[i];
      if (item.globalRow < minRow) continue;
      const t = Math.max(0, Math.min(1, (now - item.bornAt) / phosphorMs));
      const strength = (1 - t) * (1 - t);
      const bucket = Math.min(BUCKETS - 1, Math.floor(strength * BUCKETS));
      if (bucket > 0) buckets[bucket].push(item);
    }

    for (let b = 1; b < BUCKETS; b++) {
      const list = buckets[b];
      if (list.length === 0) continue;
      ctx.globalAlpha = ((b + 0.5) / BUCKETS) * phosphorAlpha;
      ctx.beginPath();
      for (let i = 0; i < list.length; i++) {
        const { col, globalRow } = list[i];
        const x = col * cell;
        const y = (globalRow - minRow) * cell;
        if (this.cellAt(col, globalRow)) {
          ctx.moveTo(x, y);
          ctx.lineTo(x + cell, y + cell);
        } else {
          ctx.moveTo(x, y + cell);
          ctx.lineTo(x + cell, y);
        }
      }
      ctx.stroke();
    }

    ctx.restore();
  }

  redrawChunk(chunk) {
    if (chunk.state === "idle" || chunk.drawnCells === 0) return;
    const ctx = chunk.canvas.getContext("2d");
    ctx.clearRect(0, 0, chunk.canvas.width, chunk.canvas.height);
    this.drawRange(chunk, 0, chunk.drawnCells);
  }

  drawFull(chunk) {
    this.prepareCanvas(chunk, this.width, chunk.targetH, this.currentDpr());
    const total = chunk.cols * chunk.rows;
    this.drawRange(chunk, 0, total);
    chunk.drawnCells = total;
    chunk.state = "done";
  }

  flushChunk(chunk) {
    if (chunk.state === "done") return;
    if (chunk.state === "idle") {
      this.drawFull(chunk);
      return;
    }
    const total = chunk.cols * chunk.rows;
    if (chunk.drawnCells < total) {
      this.drawRange(chunk, chunk.drawnCells, total);
      chunk.drawnCells = total;
    }
    chunk.state = "done";
  }

  documentHeight() {
    const doc = document.documentElement;
    return Math.max(
      1,
      Math.ceil(doc.getBoundingClientRect().height),
      doc.offsetHeight,
      doc.clientHeight
    );
  }

  syncLayout() {
    if (!this.container) return;
    const { cell, chunkRows } = this.opts;
    const chunkHeight = chunkRows * cell;
    const width = Math.max(1, document.documentElement.clientWidth);
    const height = this.documentHeight();
    const cols = Math.ceil(width / cell);
    const dpr = this.currentDpr();
    const needed = Math.max(1, Math.ceil(height / chunkHeight));

    this.width = width;
    this.height = height;

    // Remove excess chunks if document shrank
    while (this.chunks.length > needed) {
      const removed = this.chunks.pop();
      this.intersectionObserver?.unobserve(removed.canvas);
      removed.canvas.remove();
    }

    // Update existing chunks (width, DPR, or last strip height growth)
    for (let i = 0; i < this.chunks.length; i++) {
      const chunk = this.chunks[i];
      const stripH = Math.max(1, Math.min(chunkHeight, height - i * chunkHeight));
      chunk.targetH = stripH;
      const rows = Math.ceil(stripH / cell);

      if (chunk.state === "idle") {
        chunk.canvas.style.width = `${width}px`;
        chunk.canvas.style.height = `${stripH}px`;
        continue;
      }

      if (width !== chunk.width || stripH !== chunk.stripH || dpr !== chunk.dpr) {
        const prevCols = chunk.cols;
        if (chunk.state === "done") {
          chunk.drawnCells = cols * rows;
        } else if (prevCols > 0) {
          const rowsDone = Math.floor(chunk.drawnCells / prevCols);
          chunk.drawnCells = Math.min(rowsDone * cols, cols * rows);
        }
        this.prepareCanvas(chunk, width, stripH, dpr);
        this.redrawChunk(chunk);
      }
    }

    // Add newly needed chunks at the bottom (before glowCanvas so glow stays on top)
    while (this.chunks.length < needed) {
      const index = this.chunks.length;
      const stripH = Math.max(1, Math.min(chunkHeight, height - index * chunkHeight));
      const canvas = document.createElement("canvas");
      canvas.dataset.chunk = String(index);
      canvas.width = 0;
      canvas.height = 0;
      canvas.style.top = `${index * chunkHeight}px`;
      canvas.style.width = `${width}px`;
      canvas.style.height = `${stripH}px`;
      this.container.insertBefore(canvas, this.glowCanvas ?? null);

      const chunk = {
        index,
        rowStart: index * chunkRows,
        targetH: stripH,
        canvas,
        state: "idle",
        visible: false,
        drawnCells: 0,
        width: 0,
        stripH: 0,
        cols: 0,
        rows: 0,
        dpr: 0,
      };
      this.chunks.push(chunk);
      this.intersectionObserver?.observe(canvas);
    }
  }

  onIntersect(entries) {
    if (this.documentHeight() !== this.height) {
      this.syncLayout();
    }
    let needsTick = false;
    for (const entry of entries) {
      const idx = Number(entry.target.dataset.chunk);
      const chunk = this.chunks[idx];
      if (!chunk) continue;

      chunk.visible = entry.isIntersecting;

      if (entry.isIntersecting) {
        if (chunk.state === "idle") {
          if (this.prefersReducedMotion()) {
            this.drawFull(chunk);
          } else {
            chunk.state = "queued";
            needsTick = true;
          }
        }
      } else {
        if (chunk.state === "animating") {
          this.flushChunk(chunk);
        } else if (chunk.state === "queued") {
          chunk.state = "idle";
        }
      }
    }
    if (needsTick) this.scheduleTick();
  }

  scheduleTick() {
    if (this.rafId != null) return;
    this.lastFrameTime = null;
    this.rafId = requestAnimationFrame((now) => this.tick(now));
  }

  nextActiveChunk() {
    for (const chunk of this.chunks) {
      if (chunk.state === "animating") return chunk;
    }
    for (const chunk of this.chunks) {
      if (chunk.state === "queued") {
        this.prepareCanvas(chunk, this.width, chunk.targetH, this.currentDpr());
        chunk.drawnCells = 0;
        chunk.state = "animating";
        return chunk;
      }
    }
    return null;
  }

  tick(now) {
    this.rafId = null;

    const dt =
      this.lastFrameTime == null ? 16.67 : Math.min(now - this.lastFrameTime, 250);
    this.lastFrameTime = now;

    const pendingCount = this.chunks.reduce(
      (n, c) => (c.state === "queued" || c.state === "animating" ? n + 1 : n),
      0
    );

    if (pendingCount > 0) {
      const { rowMs, maxQueueMs } = this.opts;
      let chunk = this.nextActiveChunk();
      if (chunk) {
        const baseChunkMs = chunk.rows * rowMs;
        const effectiveChunkMs =
          pendingCount > 2
            ? Math.min(baseChunkMs, maxQueueMs / pendingCount)
            : baseChunkMs;

        const totalCells = chunk.cols * chunk.rows;
        const cellsPerMs = totalCells / Math.max(16, effectiveChunkMs);
        this.cellCarry += dt * cellsPerMs;
        let budget = Math.max(1, Math.floor(this.cellCarry));
        this.cellCarry -= budget;

        while (budget > 0 && chunk) {
          const chunkTotal = chunk.cols * chunk.rows;
          const remaining = chunkTotal - chunk.drawnCells;
          const step = Math.min(budget, remaining);
          const nextEnd = chunk.drawnCells + step;
          this.drawRange(chunk, chunk.drawnCells, nextEnd, this.hotCells, now);
          chunk.drawnCells = nextEnd;
          budget -= step;

          if (chunk.drawnCells >= chunkTotal) {
            chunk.state = "done";
            chunk = budget > 0 ? this.nextActiveChunk() : null;
          }
        }
      }
    }

    this.renderGlow(now);

    const morePending = this.chunks.some(
      (c) => c.state === "queued" || c.state === "animating"
    );
    if (morePending || this.hotCells.length > 0) {
      this.rafId = requestAnimationFrame((t) => this.tick(t));
    } else {
      this.lastFrameTime = null;
      this.cellCarry = 0;
    }
  }

  // Re-tint already-drawn chunks when the theme changes. The seed is held on
  // the instance, so a theme change re-tints the SAME maze rather than
  // reshuffling it.
  render() {
    const ink = this.resolveInk();
    const hotInk = this.resolveHotInk();
    if (ink === this.ink && hotInk === this.hotInk) return;
    this.ink = ink;
    this.hotInk = hotInk;
    for (const chunk of this.chunks) {
      this.redrawChunk(chunk);
    }
    if (this.hotCells.length > 0) {
      this.renderGlow(performance.now());
    }
  }

  resolveInitialFraction() {
    if (this.opts.initialFraction != null && !Number.isNaN(this.opts.initialFraction)) {
      return this.opts.initialFraction;
    }
    const now = Date.now();
    let lastSeen = NaN;
    try {
      const raw = localStorage.getItem(LAST_SEEN_KEY);
      if (raw != null && raw !== "") lastSeen = Number(raw);
      localStorage.setItem(LAST_SEEN_KEY, String(now));
    } catch {
      return this.opts.firstVisitFraction;
    }
    if (!Number.isFinite(lastSeen) || now - lastSeen > VISIT_WINDOW_MS) {
      return this.opts.firstVisitFraction;
    }
    return this.opts.returningFraction;
  }

  prefillInitial() {
    const frac = this.resolveInitialFraction();
    if (!(frac > 0) || this.prefersReducedMotion()) return;
    const { cell, chunkRows } = this.opts;
    const chunkHeight = chunkRows * cell;
    const viewTop = window.scrollY;
    const viewBottom = Math.min(this.height, viewTop + window.innerHeight);
    if (viewBottom <= viewTop) return;

    const prefillY = viewTop + (viewBottom - viewTop) * Math.min(1, frac);
    const dpr = this.currentDpr();
    let needsTick = false;

    for (const chunk of this.chunks) {
      const chunkTop = chunk.index * chunkHeight;
      const chunkBottom = chunkTop + chunk.targetH;
      if (chunkBottom <= viewTop) continue;
      if (chunkTop >= prefillY) break;

      if (frac >= 1 || chunkBottom <= prefillY) {
        this.drawFull(chunk);
      } else {
        this.prepareCanvas(chunk, this.width, chunk.targetH, dpr);
        const prefillRows = Math.floor((prefillY - chunkTop) / cell);
        if (prefillRows >= chunk.rows) {
          const total = chunk.cols * chunk.rows;
          this.drawRange(chunk, 0, total);
          chunk.drawnCells = total;
          chunk.state = "done";
        } else if (prefillRows > 0) {
          const cells = prefillRows * chunk.cols;
          this.drawRange(chunk, 0, cells);
          chunk.drawnCells = cells;
          chunk.state = "animating";
          needsTick = true;
        }
      }
    }

    if (needsTick) this.scheduleTick();
  }

  install() {
    if (!this.container) {
      this.container = document.querySelector("maze-background");
    }
    this.ink = this.resolveInk();
    this.hotInk = this.resolveHotInk();
    // Gates both the pattern layer and the sheet in background-pattern.css.
    // Without JS neither renders, and the page falls back to a flat background.
    document.documentElement.classList.add("maze-ready");

    this.reducedMotionQuery = matchMedia("(prefers-reduced-motion: reduce)");
    this.intersectionObserver = new IntersectionObserver(
      (entries) => this.onIntersect(entries),
      { rootMargin: "0px" }
    );

    this.onResize = () => this.syncLayout();
    this.onScroll = () => {
      if (this.documentHeight() !== this.height) this.syncLayout();
    };
    this.resizeObserver = new ResizeObserver(this.onResize);
    this.resizeObserver.observe(document.body);
    this.resizeObserver.observe(document.documentElement);
    addEventListener("resize", this.onResize);
    addEventListener("load", this.onResize);
    addEventListener("scroll", this.onScroll, { passive: true });

    this.syncLayout();
    this.prefillInitial();

    // Two independent ways the theme can change under us, and the pattern goes
    // stale for both:
    //
    //   * the reader picks one. theme-selector.js dispatches `themechange` on
    //     window once it has finished rewriting the prefers-color-scheme media
    //     rules, which is the same seam mermaid-diagram.js and remark42-loader.js
    //     already use. Listening for it rather than watching body's class matters
    //     for ordering: the class is toggled BEFORE those rules are rewritten, so
    //     the ink is not yet current at that point.
    //   * the OS flips and no override is stored, in which case the media query
    //     switches with no JavaScript involved at all and no event is dispatched.
    //
    // Both land in render(), which compares the resolved ink and returns
    // immediately when nothing actually changed.
    this.onThemeChange = () => this.render();
    addEventListener("themechange", this.onThemeChange);
    this.scheme = matchMedia("(prefers-color-scheme: dark)");
    this.scheme.addEventListener("change", this.onThemeChange);
  }

  destroy() {
    if (this.rafId != null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.intersectionObserver?.disconnect();
    this.resizeObserver?.disconnect();
    removeEventListener("resize", this.onResize);
    removeEventListener("load", this.onResize);
    removeEventListener("scroll", this.onScroll);
    removeEventListener("themechange", this.onThemeChange);
    this.scheme?.removeEventListener("change", this.onThemeChange);

    for (const chunk of this.chunks) {
      chunk.canvas.remove();
    }
    this.chunks = [];
    this.hotCells = [];
    this.glowCanvas?.remove();
    this.glowCanvas = null;
    document.documentElement.classList.remove("maze-ready");
  }
}

class MazeBackgroundElement extends HTMLElement {
  connectedCallback() {
    const num = (name) => {
      const v = this.getAttribute(name);
      return v == null || v === "" ? undefined : Number(v);
    };
    this.maze = new MazeBackground({
      container: this,
      cell: num("cell") ?? DEFAULTS.cell,
      chunkRows: num("chunk-rows") ?? DEFAULTS.chunkRows,
      rowMs: num("row-ms") ?? DEFAULTS.rowMs,
      phosphorMs: num("phosphor-ms") ?? DEFAULTS.phosphorMs,
      initialFraction: num("initial-fraction") ?? DEFAULTS.initialFraction,
      seed: num("seed") ?? null,
    });
    this.maze.install();
  }

  disconnectedCallback() {
    this.maze?.destroy();
  }
}

customElements.define("maze-background", MazeBackgroundElement);
