/* Consistent theme manager for PaisaLens (/ and /dashboard) */
(() => {
  const STORAGE_KEY = "paisaLensTheme";

  function getCurrentTheme() {
    return document.documentElement.dataset.theme === "dark" ? "dark" : "light";
  }

  function applyTheme(theme) {
    const resolved = theme === "dark" ? "dark" : "light";
    document.documentElement.dataset.theme = resolved;
    try {
      localStorage.setItem(STORAGE_KEY, resolved);
    } catch {
      // Ignore storage errors in restricted contexts
    }
    syncToggleButtons(resolved);
    window.dispatchEvent(
      new CustomEvent("paisaLensThemeChange", { detail: { theme: resolved } })
    );
  }

  function syncToggleButtons(theme) {
    const isDark = theme === "dark";
    document.querySelectorAll("[data-theme-toggle]").forEach((btn) => {
      btn.setAttribute("aria-pressed", isDark ? "true" : "false");
      btn.setAttribute(
        "aria-label",
        isDark ? "Switch to light mode" : "Switch to dark mode"
      );
      btn.title = isDark ? "Switch to light mode" : "Switch to dark mode";
      const sun = btn.querySelector(".icon-sun");
      const moon = btn.querySelector(".icon-moon");
      if (sun && moon) {
        sun.classList.toggle("is-hidden", !isDark);
        moon.classList.toggle("is-hidden", isDark);
      }
    });
  }

  document.addEventListener("DOMContentLoaded", () => {
    syncToggleButtons(getCurrentTheme());
    document.querySelectorAll("[data-theme-toggle]").forEach((btn) => {
      btn.addEventListener("click", () => {
        applyTheme(getCurrentTheme() === "dark" ? "light" : "dark");
      });
    });
  });
})();
