const stylesheets = [
  "/js/components/theme-selector.css",
];
stylesheets.forEach((href) => {
  const linkElement = document.createElement("link");
  linkElement.rel = "stylesheet";
  linkElement.href = href;
  document.head.appendChild(linkElement);
});

// adapted from https://stackoverflow.com/questions/56300132/how-to-override-css-prefers-color-scheme-setting/75124760#75124760
class ThemeSelector extends HTMLElement {
  connectedCallback() {
    const scheme = this.getPreferredColorScheme();
    this.applyPreferredColorScheme(scheme);

    const checkbox = this.querySelector("input[type=checkbox]");
    if (checkbox) {
      checkbox.checked = scheme === "light";
      checkbox.addEventListener("change", (ev) =>
        this.changeColorScheme(ev.target.checked ? "light" : "dark")
      );
    }
  }

  changeColorScheme(newScheme) {
    this.applyPreferredColorScheme(newScheme);
    this.savePreferredColorScheme(newScheme);
  }

  getPreferredColorScheme() {
    const saved = localStorage.getItem("theme") || localStorage.getItem("scheme");
    if (saved) return saved;
    return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  }

  savePreferredColorScheme(scheme) {
    const systemScheme = window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
    if (systemScheme === scheme) {
      localStorage.removeItem("theme");
      localStorage.removeItem("scheme");
    } else {
      localStorage.setItem("theme", scheme);
      localStorage.setItem("scheme", scheme);
    }
  }

  applyPreferredColorScheme(scheme) {
    document.documentElement.setAttribute("data-theme", scheme);
    document.body.classList[scheme === "light" ? "add" : "remove"]("theme-light");
    document.body.classList[scheme === "dark" ? "add" : "remove"]("theme-dark");

    // Dispatch a custom event to notify other components (e.g. maze-background)
    window.dispatchEvent(
      new CustomEvent("themechange", {
        detail: { scheme },
      })
    );
  }
}

customElements.define("theme-selector", ThemeSelector);
