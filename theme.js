(function () {
  "use strict";

  var STORAGE_KEY = "tictactoe.theme";
  var root = document.documentElement;
  var storedTheme = readStoredTheme();

  function readStoredTheme() {
    try {
      var stored = window.localStorage.getItem(STORAGE_KEY);
      return stored === "light" || stored === "dark" ? stored : "";
    } catch (error) {
      return "";
    }
  }

  function systemTheme() {
    try {
      return window.matchMedia &&
        window.matchMedia("(prefers-color-scheme: dark)").matches
        ? "dark"
        : "light";
    } catch (error) {
      return "light";
    }
  }

  function currentTheme() {
    var theme = root.getAttribute("data-theme");
    return theme === "light" || theme === "dark" ? theme : systemTheme();
  }

  function themeInputs() {
    if (typeof document.querySelectorAll !== "function") {
      return [];
    }
    return Array.prototype.slice.call(
      document.querySelectorAll('input[name="theme"]')
    );
  }

  function updateControls(theme) {
    themeInputs().forEach(function (input) {
      input.checked = input.value === theme;
    });

    var legacyToggle = document.getElementById("theme-toggle");
    if (!legacyToggle) {
      return;
    }

    var isDark = theme === "dark";
    legacyToggle.textContent = isDark ? "Theme: dark" : "Theme: light";
    legacyToggle.setAttribute("aria-pressed", isDark ? "true" : "false");
  }

  function applyTheme(theme) {
    root.setAttribute("data-theme", theme);
    // The phone's status bar follows the page colour.
    var bar = typeof document.querySelector === "function" &&
      document.querySelector('meta[name="theme-color"]');
    if (bar) {
      bar.setAttribute("content", theme === "dark" ? "#000000" : "#ffffff");
    }
    updateControls(theme);
  }

  function saveTheme(theme) {
    try {
      window.localStorage.setItem(STORAGE_KEY, theme);
    } catch (error) {
      return;
    }
  }

  function initControls() {
    var inputs = themeInputs();
    applyTheme(currentTheme());

    inputs.forEach(function (input) {
      input.addEventListener("change", function () {
        if (!input.checked) {
          return;
        }
        applyTheme(input.value);
        saveTheme(input.value);
      });
    });

    if (inputs.length > 0) {
      return;
    }

    var legacyToggle = document.getElementById("theme-toggle");
    if (!legacyToggle) {
      return;
    }

    legacyToggle.addEventListener("click", function () {
      var nextTheme = currentTheme() === "dark" ? "light" : "dark";
      applyTheme(nextTheme);
      saveTheme(nextTheme);
    });
  }

  applyTheme(storedTheme || systemTheme());

  // Pick up a choice made elsewhere: another tab, or a page restored by Back.
  function syncStoredTheme() {
    var theme = readStoredTheme();
    if (theme) {
      applyTheme(theme);
    }
  }

  if (typeof window.addEventListener === "function") {
    window.addEventListener("pageshow", syncStoredTheme);
    window.addEventListener("storage", syncStoredTheme);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initControls);
  } else {
    initControls();
  }
})();
