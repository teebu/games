(function () {
  "use strict";

  var logic = window.Minefield;
  var BEST_KEY = "minefield.best";
  var LEVEL_KEY = "minefield.level";
  var HOLD_MS = 320;

  var field = document.getElementById("field");
  var status = document.getElementById("status");
  var flagButton = document.getElementById("flag-mode");
  var soundToggle = document.getElementById("sound-toggle");
  var reset = document.getElementById("score-reset");
  var levelInputs = document.querySelectorAll('input[name="level"]');
  var sound = window.GameSound.createSoundEngine(window);

  var board, level, started, clock, flagging = false;
  var hold = 0;
  var handled = false; // a long press or right click already placed the flag
  var press = null;

  function read(key) {
    try {
      return window.localStorage.getItem(key);
    } catch (error) {
      return null;
    }
  }

  function write(key, value) {
    try {
      window.localStorage.setItem(key, value);
    } catch (error) {
      // Still counts for this visit.
    }
  }

  var best = {};
  try {
    best = JSON.parse(read(BEST_KEY)) || {};
  } catch (error) {
    best = {};
  }

  function elapsed() {
    return started ? Math.floor((Date.now() - started) / 1000) : 0;
  }

  function showNumbers() {
    var flags = board.state.filter(function (s) { return s === "flag"; }).length;
    document.getElementById("mines").textContent = logic.won(board) ? 0 : board.count - flags;
    document.getElementById("best").textContent = best[level] >= 0 ? best[level] : "–";
    reset.setAttribute("aria-disabled", Object.keys(best).length ? "false" : "true");
  }

  function render() {
    var over = logic.won(board) || logic.lost(board);
    Array.prototype.forEach.call(field.children, function (cell, i) {
      var state = board.state[i];
      var shown = state;
      var count = state === "open" ? logic.around(board, i) : 0;
      if (over && board.mines[i] && state === "hidden") {
        shown = logic.won(board) ? "flag" : "mine";
      } else if (logic.lost(board) && state === "flag" && !board.mines[i]) {
        shown = "wrong";
      }
      cell.dataset.state = shown;
      cell.dataset.count = count || "";
      cell.textContent = count || (shown === "wrong" ? "✕" : "");
      cell.setAttribute("aria-label", "Row " + (Math.floor(i / board.columns) + 1) +
        ", column " + (i % board.columns + 1) + ", " +
        (shown === "open" ? (count ? count + " mines nearby" : "clear") : shown));
    });
    field.parentNode.classList.toggle("over", over);
    showNumbers();
  }

  function newGame() {
    window.clearInterval(clock);
    level = document.querySelector('input[name="level"]:checked').value;
    board = logic.newBoard(level);
    started = 0;
    document.getElementById("time").textContent = "0";
    field.textContent = "";
    field.style.setProperty("--columns", board.columns);
    field.dataset.level = level;
    board.state.forEach(function (_, i) {
      var cell = document.createElement("button");
      cell.type = "button";
      cell.className = "plot";
      cell.dataset.index = i;
      cell.tabIndex = i ? -1 : 0;
      field.appendChild(cell);
    });
    status.textContent = "Dig anywhere to start.";
    status.classList.remove("finished");
    render();
  }

  function finish(win) {
    window.clearInterval(clock);
    var time = elapsed();
    // The last tick may be a second behind the time being recorded.
    document.getElementById("time").textContent = time;
    if (win && !(best[level] <= time)) {
      best[level] = time;
      write(BEST_KEY, JSON.stringify(best));
    }
    status.textContent = win ? "You cleared it" : "Boom. You hit a mine";
    status.classList.add("finished");
    sound.play(win ? "win" : "sunk");
  }

  function toggleFlag(index) {
    if (logic.flag(board, index)) {
      sound.play("move");
      render();
    }
  }

  function act(index) {
    var changed;
    if (board.state[index] === "open") {
      changed = logic.chord(board, index);
    } else if (flagging) {
      toggleFlag(index);
      return;
    } else {
      changed = logic.dig(board, index);
    }
    if (!changed) {
      return;
    }
    if (!started) {
      started = Date.now();
      status.textContent = window.matchMedia("(pointer: coarse)").matches
        ? "Hold a square to flag it." : "Right-click a square to flag it.";
      clock = window.setInterval(function () {
        document.getElementById("time").textContent = elapsed();
      }, 250);
    }
    var won = logic.won(board);
    if (won || logic.lost(board)) {
      finish(won);
    } else {
      sound.play("move");
    }
    render();
  }

  function indexOf(event) {
    var index = event.target.dataset.index;
    return index === undefined ? -1 : Number(index);
  }

  function cancelHold() {
    window.clearTimeout(hold);
    press = null;
  }

  field.addEventListener("pointerdown", function (event) {
    var index = indexOf(event);
    cancelHold();
    handled = false;
    if (index < 0 || event.button > 0) {
      return;
    }
    press = { x: event.clientX, y: event.clientY };
    hold = window.setTimeout(function () {
      handled = true;
      toggleFlag(index);
    }, HOLD_MS);
  });
  field.addEventListener("pointermove", function (event) {
    // A finger that travels is scrolling, not holding.
    if (press && Math.abs(event.clientX - press.x) + Math.abs(event.clientY - press.y) > 10) {
      cancelHold();
    }
  });
  field.addEventListener("pointerup", cancelHold);
  field.addEventListener("pointercancel", cancelHold);
  field.addEventListener("contextmenu", function (event) {
    var index = indexOf(event);
    event.preventDefault();
    cancelHold();
    if (index >= 0 && !handled) {
      handled = true;
      toggleFlag(index);
    }
  });
  field.addEventListener("click", function (event) {
    var index = indexOf(event);
    // detail 0 is the keyboard, which is never the tail of a long press.
    if (index >= 0 && !(handled && event.detail > 0)) {
      act(index);
    }
    handled = false;
  });
  field.addEventListener("keydown", function (event) {
    var from = indexOf(event);
    if (from < 0) {
      return;
    }
    if (event.key === "f" || event.key === "F") {
      toggleFlag(from);
      return;
    }
    var steps = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -board.columns, ArrowDown: board.columns };
    var step = steps[event.key];
    if (!step) {
      return;
    }
    event.preventDefault();
    var to = from + step;
    var sameRow = Math.floor(to / board.columns) === Math.floor(from / board.columns);
    if (to < 0 || to >= board.state.length || (Math.abs(step) === 1 && !sameRow)) {
      return;
    }
    field.children[from].tabIndex = -1;
    field.children[to].tabIndex = 0;
    field.children[to].focus();
  });

  flagButton.addEventListener("click", function () {
    flagging = !flagging;
    flagButton.setAttribute("aria-pressed", flagging ? "true" : "false");
  });
  document.getElementById("restart").addEventListener("click", newGame);
  soundToggle.addEventListener("click", function () {
    var muted = !sound.isMuted();
    sound.setMuted(muted);
    soundToggle.setAttribute("aria-checked", muted ? "false" : "true");
  });
  reset.addEventListener("click", function () {
    best = {};
    write(BEST_KEY, "{}");
    showNumbers();
  });
  Array.prototype.forEach.call(levelInputs, function (input) {
    if (input.value === read(LEVEL_KEY)) {
      input.checked = true;
    }
    input.addEventListener("change", function () {
      write(LEVEL_KEY, input.value);
      newGame();
    });
  });
  newGame();
})();
