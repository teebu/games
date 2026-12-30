(function () {
  "use strict";

  var toggle = document.getElementById("options-toggle");
  var panel = document.getElementById("options-panel");
  if (!toggle || !panel) {
    return;
  }

  var wrapper = toggle.parentNode;

  function isOpen() {
    return toggle.getAttribute("aria-expanded") === "true";
  }

  function setOpen(open) {
    toggle.setAttribute("aria-expanded", open ? "true" : "false");
    panel.hidden = !open;
  }

  function contains(node) {
    return Boolean(node && wrapper && typeof wrapper.contains === "function" &&
      wrapper.contains(node));
  }

  // Online brings up the invite card, which the open panel would cover.
  panel.addEventListener("change", function (event) {
    if (event.target.name === "mode" && event.target.value === "online") {
      setOpen(false);
    }
  });

  toggle.addEventListener("click", function () {
    setOpen(!isOpen());
  });

  document.addEventListener("pointerdown", function (event) {
    if (isOpen() && !contains(event.target)) {
      setOpen(false);
    }
  });

  document.addEventListener("keydown", function (event) {
    if (event.key === "Escape" && isOpen()) {
      setOpen(false);
      if (typeof toggle.focus === "function") {
        toggle.focus();
      }
    }
  });

  wrapper.addEventListener("focusout", function (event) {
    if (!isOpen() || !event.relatedTarget || contains(event.relatedTarget)) {
      return;
    }
    setOpen(false);
  });
})();
