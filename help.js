/* "How to play", shared by every game. Each page keeps its own rules in
   <template id="rules">. */
/* The end of a game, floated over the board. A page opts in with data-result
   on its status line; data-again names the button that starts over. */
(function () {
  "use strict";

  var status = document.getElementById("status");
  if (!status || !status.hasAttribute("data-result") ||
      typeof window.HTMLDialogElement !== "function") {
    return;
  }

  function element(tag, className, text) {
    var node = document.createElement(tag);
    node.className = className;
    node.textContent = text || "";
    return node;
  }

  var dialog = element("dialog", "help result-sheet");
  dialog.setAttribute("aria-labelledby", "result-title");
  var title = element("h2", "help-title");
  title.id = "result-title";
  var detail = element("p", "result-detail");
  var again = element("button", "help-done", "Play again");
  again.type = "button";
  var close = element("button", "sheet-close", "Close");
  close.type = "button";
  [title, detail, again, close].forEach(function (node) { dialog.appendChild(node); });
  document.body.appendChild(dialog);

  var timer = 0;
  var shown = false;

  function check() {
    var over = status.classList.contains("finished") && Boolean(status.textContent);
    if (!over) {
      shown = false;
      window.clearTimeout(timer);
      if (dialog.open) {
        dialog.close();
      }
      return;
    }
    if (shown) {
      title.textContent = status.textContent;
      return;
    }
    shown = true;
    // Let the last move be seen first.
    timer = window.setTimeout(function () {
      if (document.querySelector("dialog[open]")) {
        return;
      }
      title.textContent = status.textContent;
      detail.textContent = status.dataset.detail || "";
      dialog.showModal();
      again.focus();
    }, 700);
  }

  again.addEventListener("click", function () {
    dialog.close();
    document.getElementById(status.dataset.again || "restart").click();
  });
  close.addEventListener("click", function () {
    dialog.close();
  });
  window.addEventListener("keydown", function (event) {
    if (dialog.open) {
      event.stopPropagation();
    }
  }, true);
  new MutationObserver(check).observe(status,
    { attributes: true, attributeFilter: ["class"], childList: true, characterData: true, subtree: true });
  check();
})();

(function () {
  "use strict";

  var rules = document.getElementById("rules");
  var toggle = document.getElementById("options-toggle");
  if (!rules || !toggle || typeof window.HTMLDialogElement !== "function") {
    return;
  }

  function element(tag, className, text) {
    var node = document.createElement(tag);
    node.className = className;
    node.textContent = text || "";
    return node;
  }

  var button = element("button", "help-toggle", "?");
  button.type = "button";
  button.setAttribute("aria-label", "How to play");
  button.setAttribute("aria-haspopup", "dialog");
  toggle.parentNode.classList.add("with-help");
  toggle.parentNode.insertBefore(button, toggle);

  var dialog = element("dialog", "help");
  dialog.setAttribute("aria-labelledby", "help-title");
  var title = element("h2", "help-title", "How to play");
  title.id = "help-title";
  var body = element("div", "help-body");
  body.tabIndex = 0;
  body.appendChild(rules.content.cloneNode(true));
  var done = element("button", "help-done", "Done");
  done.type = "button";
  dialog.appendChild(title);
  dialog.appendChild(body);
  dialog.appendChild(done);
  document.body.appendChild(dialog);

  button.addEventListener("click", function () {
    // Games in motion listen for this and pause.
    window.dispatchEvent(new CustomEvent("help-open"));
    dialog.showModal();
    body.scrollTop = 0;
    done.focus();
  });
  done.addEventListener("click", function () {
    dialog.close();
  });
  dialog.addEventListener("click", function (event) {
    // A click on the dialog itself, not its contents, is the backdrop.
    var box = dialog.getBoundingClientRect();
    if (event.target === dialog && (event.clientX < box.left || event.clientX > box.right ||
        event.clientY < box.top || event.clientY > box.bottom)) {
      dialog.close();
    }
  });
  // Keys pressed while reading must not play the game behind.
  window.addEventListener("keydown", function (event) {
    if (dialog.open) {
      event.stopPropagation();
    }
  }, true);
})();
