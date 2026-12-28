const DEFAULT_SRC = "/build-info.json";

/**
 * Parse a build-info document. Throws when the timestamp is missing or not a
 * valid date so the caller can fall back to showing nothing.
 *
 * @param {unknown} data
 * @returns {Date}
 */
export function parseBuildInfo(data) {
  if (!data || typeof data !== "object") {
    throw new Error("build info is not an object");
  }
  const builtAt = /** @type {{builtAt?: unknown}} */ (data).builtAt;
  if (typeof builtAt !== "string" || builtAt === "") {
    throw new Error("build info has no builtAt string");
  }
  const date = new Date(builtAt);
  if (Number.isNaN(date.getTime())) {
    throw new Error(`build info builtAt is not a date: ${builtAt}`);
  }
  return date;
}

/**
 * Human-readable label for the footer, in the reader's local time.
 *
 * @param {Date} date
 * @returns {string}
 */
export function formatTimestamp(date) {
  const formatted = new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
  return `Deployed ${formatted}`;
}

// Defined only in the browser so the pure helpers above stay importable from
// node's test runner.
if (typeof customElements !== "undefined" && typeof HTMLElement !== "undefined") {
  class BuildTimestamp extends HTMLElement {
    async connectedCallback() {
      const src = this.getAttribute("src") || DEFAULT_SRC;
      try {
        const response = await fetch(src, { cache: "no-store" });
        if (!response.ok) {
          throw new Error(`${response.status} ${response.statusText}`);
        }
        const date = parseBuildInfo(await response.json());
        this.render(date);
      } catch (err) {
        // Never break the footer over a missing or malformed build-info.json.
        console.warn("build-timestamp: could not load", src, err);
        this.setAttribute("data-state", "unavailable");
        this.hidden = true;
      }
    }

    /**
     * @param {Date} date
     */
    render(date) {
      const time = document.createElement("time");
      time.setAttribute("datetime", date.toISOString());
      time.textContent = formatTimestamp(date);
      this.replaceChildren(time);
      this.setAttribute("data-state", "ready");
    }
  }

  if (!customElements.get("build-timestamp")) {
    customElements.define("build-timestamp", BuildTimestamp);
  }
}
