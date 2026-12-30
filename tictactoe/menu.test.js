"use strict";

var test = require("node:test");
var assert = require("node:assert/strict");

function createElement() {
  var attributes = {};
  var listeners = {};
  var element = {
    hidden: false,
    focused: false,
    parentNode: null,
    listeners: listeners,
    addEventListener: function (type, listener) {
      listeners[type] = listener;
    },
    getAttribute: function (name) {
      return attributes[name];
    },
    setAttribute: function (name, value) {
      attributes[name] = String(value);
    },
    focus: function () {
      if (typeof global.document !== "undefined" && global.document.activeElement) {
        global.document.activeElement.focused = false;
      }
      element.focused = true;
      if (typeof global.document !== "undefined") {
        global.document.activeElement = element;
      }
    }
  };
  return element;
}

function loadMenu() {
  var toggle = createElement();
  var panel = createElement();
  var legend = createElement();
  var wrapper = createElement();
  var outside = createElement();
  var documentListeners = {};

  toggle.parentNode = wrapper;
  panel.parentNode = wrapper;
  legend.parentNode = panel;
  panel.hidden = true;
  toggle.setAttribute("aria-expanded", "false");
  wrapper.contains = function (node) {
    return node === wrapper || node === toggle || node === panel || node === legend;
  };

  var documentObject = {
    activeElement: null,
    listeners: documentListeners,
    addEventListener: function (type, listener) {
      documentListeners[type] = listener;
    },
    getElementById: function (id) {
      if (id === "options-toggle") {
        return toggle;
      }
      if (id === "options-panel") {
        return panel;
      }
      return null;
    }
  };

  global.document = documentObject;
  delete require.cache[require.resolve("../menu")];
  require("../menu");

  return {
    document: documentObject,
    legend: legend,
    outside: outside,
    panel: panel,
    toggle: toggle,
    wrapper: wrapper,
    isOpen: function () {
      return toggle.getAttribute("aria-expanded") === "true";
    },
    open: function () {
      toggle.listeners.click();
    }
  };
}

test("non-focusable content inside the panel keeps the disclosure open", function () {
  var menu = loadMenu();
  menu.open();
  assert.equal(menu.isOpen(), true);

  menu.document.listeners.pointerdown({ target: menu.legend });
  assert.equal(menu.isOpen(), true, "legend pointerdown does not close the panel");
  menu.wrapper.listeners.focusout({ relatedTarget: null });
  assert.equal(menu.isOpen(), true, "legend focusout without a related target keeps the panel open");

  menu.document.listeners.pointerdown({ target: menu.panel });
  assert.equal(menu.isOpen(), true, "panel padding pointerdown does not close the panel");
  menu.wrapper.listeners.focusout({ relatedTarget: null });
  assert.equal(menu.isOpen(), true, "panel padding focusout without a related target keeps the panel open");
  assert.equal(menu.panel.hidden, false);
});

test("Tab out, outside pointerdown, and Escape still close the disclosure", function () {
  var menu = loadMenu();
  menu.open();
  menu.wrapper.listeners.focusout({ relatedTarget: menu.outside });
  assert.equal(menu.isOpen(), false, "Tab out closes the panel");
  assert.equal(menu.panel.hidden, true);

  menu.open();
  menu.document.listeners.pointerdown({ target: menu.outside });
  assert.equal(menu.isOpen(), false, "outside pointerdown closes the panel");

  menu.open();
  menu.document.activeElement = menu.panel;
  menu.document.listeners.keydown({ key: "Escape" });
  assert.equal(menu.isOpen(), false, "Escape closes the panel");
  assert.equal(menu.document.activeElement, menu.toggle, "Escape restores focus to the Options button");
  assert.equal(menu.toggle.focused, true);
});
