import "./js/components/index.js?v=2";
// import "./js/disqus-lazy-loader.js";
// import "./js/media-lazy-loader.js";
import "./js/remark42-loader.js";
import "./js/toc.js";
import "./js/reading-progress.js";
import "./js/linkable-headings.js";
import "./js/sticky-title.js";
import "./js/fit-nav.js";
import "./js/fit-tagline.js";

import { init as componentLazyLoaderInit } from "./js/component-lazy-loader.js?v=3";
import { init as searchInit } from "./js/search.js";
import { init as highlightInit } from "./js/highlight-loader.js";

async function main() {
  await componentLazyLoaderInit();
  await searchInit();
  await highlightInit();

  console.log("READY.");
}

main().catch((err) => console.error(err));

// Close open outpost menus on click outside or Escape
document.addEventListener("click", (e) => {
  document.querySelectorAll("details.outpost-menu[open]").forEach((menu) => {
    if (!menu.contains(e.target)) {
      menu.removeAttribute("open");
    }
  });
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") {
    document.querySelectorAll("details.outpost-menu[open]").forEach((menu) => {
      menu.removeAttribute("open");
    });
  }
});
