(function () {
  "use strict";

  var logic = window.Sudoku;
  var BEST_KEY = "sudoku.best";
  var LEVEL_KEY = "sudoku.level";
  var SOUND_KEY = "sudoku.sound";
  var GAME_KEY = "sudoku.game."; // one saved game for each level

  var boardElement = document.getElementById("board");
  var pad = document.getElementById("pad");
  var status = document.getElementById("status");
  var done = document.getElementById("done");
  var dismissed = false; // the ending was closed, to look at the board
  var undoButton = document.getElementById("undo");
  var notesButton = document.getElementById("notes");
  var hintButton = document.getElementById("hint");
  var restart = document.getElementById("restart");
  var soundToggle = document.getElementById("sound-toggle");
  var reset = document.getElementById("score-reset");
  var levelInputs = document.querySelectorAll('input[name="level"]');
  var sound = window.GameSound.createSoundEngine(window);

  var game, selected = 0, noting = false, since = 0, asking = 0;
  var kept = {}; // games of this visit, in case storage is off
  var cells = [];
  var keys = [];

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

  // Adds the time since the last look. The clock stops while the page is away.
  function tick() {
    var now = Date.now();
    if (since) {
      game.time += (now - since) / 1000;
    }
    since = game && !logic.solved(game) && !document.hidden ? now : 0;
    document.getElementById("time").textContent = logic.clock(game.time);
  }

  function save() {
    if (!game) {
      return;
    }
    tick();
    var text = JSON.stringify(game);
    kept[game.level] = text;
    write(GAME_KEY + game.level, text);
  }

  function showBest() {
    var time = best[game.level];
    document.getElementById("best").textContent = time >= 0 ? logic.clock(time) : "–";
    reset.setAttribute("aria-disabled", Object.keys(best).length ? "false" : "true");
  }

  function describe(i, value) {
    var text = "Row " + (Math.floor(i / 9) + 1) + ", column " + (i % 9 + 1) + ", ";
    if (value) {
      return text + value + (game.puzzle[i] ? ", given" : "");
    }
    var marks = logic.digitsIn(game.notes[i]);
    return text + (marks.length ? "notes " + marks.join(" ") : "empty");
  }

  function render() {
    var clash = logic.conflicts(game.values);
    var over = logic.solved(game);
    var chosen = game.values[selected];
    cells.forEach(function (cell, i) {
      var value = game.values[i];
      var classes = "cell";
      if (game.puzzle[i]) {
        classes += " given";
      }
      if (!over) {
        if (i === selected) {
          classes += " selected";
        } else if (chosen && value === chosen) {
          classes += " same";
        } else if (logic.PEERS[selected].indexOf(i) !== -1) {
          classes += " peer";
        }
      }
      if (clash[i]) {
        classes += " conflict";
      }
      cell.className = classes;
      cell.tabIndex = i === selected ? 0 : -1;
      cell.setAttribute("aria-selected", i === selected ? "true" : "false");
      cell.setAttribute("aria-label", describe(i, value) + (clash[i] ? ", conflict" : ""));
      cell.textContent = "";
      if (value) {
        var digit = document.createElement("span");
        digit.className = "digit";
        digit.textContent = value;
        cell.appendChild(digit);
      } else if (game.notes[i]) {
        var marks = document.createElement("span");
        marks.className = "marks";
        for (var d = 1; d <= 9; d += 1) {
          var mark = document.createElement("span");
          mark.textContent = game.notes[i] & (1 << (d - 1)) ? d : "";
          marks.appendChild(mark);
        }
        cell.appendChild(marks);
      }
    });
    keys.forEach(function (key, n) {
      var left = logic.remaining(game, n + 1);
      key.classList.toggle("used", !left);
      key.lastChild.textContent = left;
      key.setAttribute("aria-label", (noting ? "Note " : "") + (n + 1) + ", " + left + " left");
    });
    undoButton.disabled = over || !game.history.length;
    hintButton.disabled = over;
    done.hidden = !over || dismissed;
    showBest();
  }

  function calm() {
    window.clearTimeout(asking);
    asking = 0;
    restart.classList.remove("asking");
    restart.textContent = "New game";
  }

  function show(next) {
    calm();
    dismissed = false;
    game = next;
    since = 0;
    selected = Math.max(0, game.values.indexOf(0));
    var name = game.level.charAt(0).toUpperCase() + game.level.slice(1);
    document.getElementById("level-name").textContent = name;
    status.textContent = "";
    document.getElementById("done-note").textContent = solvedNote(name, false);
    render();
    save();
  }

  function level() {
    return document.querySelector('input[name="level"]:checked').value;
  }

  // Picks up the saved game for the chosen level, or deals one.
  function resume() {
    save();
    var name = level();
    var saved = logic.restore(kept[name] || read(GAME_KEY + name));
    show(saved && saved.level === name && !logic.solved(saved) ? saved : logic.newGame(name));
  }

  function deal() {
    since = 0;
    show(logic.newGame(level()));
  }

  function select(i, focus) {
    selected = i;
    render();
    if (focus) {
      cells[i].focus();
    }
  }

  function solvedNote(name, record) {
    var used = game.hints ? " · " + game.hints + (game.hints === 1 ? " hint" : " hints") : "";
    return name + " in " + logic.clock(game.time) + (record ? " · New best" : used);
  }

  function finish() {
    tick();
    var time = Math.floor(game.time);
    var record = !game.hints && !(best[game.level] <= time);
    if (record) {
      best[game.level] = time;
      write(BEST_KEY, JSON.stringify(best));
    }
    var name = document.getElementById("level-name").textContent;
    var note = solvedNote(name, record);
    document.getElementById("done-note").textContent = note;
    status.textContent = "Solved. " + note;
    sound.play("win");
  }

  function changed(cell) {
    calm();
    if (logic.solved(game)) {
      finish();
    } else {
      sound.play(cell >= 0 && logic.conflicts(game.values)[cell] ? "error" : "move");
    }
    render();
    if (cell >= 0) {
      cells[cell].classList.add("pop");
    }
    save();
    if (logic.solved(game)) {
      document.getElementById("again").focus();
    }
  }

  function enter(digit) {
    if (noting) {
      if (logic.note(game, selected, digit)) {
        changed(-1);
      }
    } else if (logic.place(game, selected, digit)) {
      changed(selected);
    }
  }

  function erase() {
    if (logic.erase(game, selected)) {
      changed(-1);
    }
  }

  function undo() {
    var at = logic.undo(game);
    if (at >= 0) {
      selected = at;
      changed(-1);
    }
  }

  function hint() {
    var at = logic.hint(game, selected);
    if (at >= 0) {
      selected = at;
      status.textContent = "Hint: " + game.values[at] + " at row " + (Math.floor(at / 9) + 1) +
        ", column " + (at % 9 + 1) + ". Best time will not be recorded.";
      changed(at);
    }
  }

  function toggleNotes() {
    noting = !noting;
    notesButton.setAttribute("aria-pressed", noting ? "true" : "false");
    render();
  }

  function build() {
    var row;
    for (var i = 0; i < 81; i += 1) {
      if (i % 9 === 0) {
        row = document.createElement("div");
        row.className = "row";
        row.setAttribute("role", "row");
        boardElement.appendChild(row);
      }
      var cell = document.createElement("button");
      cell.type = "button";
      cell.setAttribute("role", "gridcell");
      cell.dataset.index = i;
      row.appendChild(cell);
      cells.push(cell);
    }
    for (var d = 1; d <= 9; d += 1) {
      var key = document.createElement("button");
      key.type = "button";
      key.className = "key";
      key.dataset.digit = d;
      key.appendChild(document.createTextNode(d));
      key.appendChild(document.createElement("small"));
      pad.appendChild(key);
      keys.push(key);
    }
    var eraser = document.createElement("button");
    eraser.type = "button";
    eraser.className = "key erase";
    eraser.textContent = "Erase";
    eraser.addEventListener("click", erase);
    pad.appendChild(eraser);
  }

  build();

  boardElement.addEventListener("click", function (event) {
    var cell = event.target.closest(".cell");
    if (cell) {
      select(Number(cell.dataset.index), true);
    }
  });

  pad.addEventListener("click", function (event) {
    var key = event.target.closest("[data-digit]");
    if (key) {
      enter(Number(key.dataset.digit));
    }
  });

  document.addEventListener("keydown", function (event) {
    if (event.target.closest && event.target.closest(".options")) {
      return;
    }
    var key = event.key;
    if ((event.ctrlKey || event.metaKey) && (key === "z" || key === "Z")) {
      event.preventDefault();
      undo();
      return;
    }
    if (event.ctrlKey || event.metaKey || event.altKey || logic.solved(game)) {
      return;
    }
    var steps = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -9, ArrowDown: 9 };
    if (steps[key]) {
      event.preventDefault();
      var to = selected + steps[key];
      var sameRow = Math.floor(to / 9) === Math.floor(selected / 9);
      if (to >= 0 && to < 81 && (Math.abs(steps[key]) === 9 || sameRow)) {
        select(to, true);
      }
    } else if (/^[1-9]$/.test(key)) {
      enter(Number(key));
    } else if (key === "Backspace" || key === "Delete" || key === "0") {
      event.preventDefault();
      erase();
    } else if (key === "n" || key === "N") {
      toggleNotes();
    } else if (key === "u" || key === "U") {
      undo();
    } else if (key === "h" || key === "H") {
      hint();
    }
  });

  undoButton.addEventListener("click", undo);
  hintButton.addEventListener("click", hint);
  notesButton.addEventListener("click", toggleNotes);
  document.getElementById("again").addEventListener("click", function () {
    deal();
    cells[selected].focus();
  });
  document.getElementById("done-close").addEventListener("click", function () {
    dismissed = true;
    render();
    restart.focus();
  });
  // Throwing away a game part way through takes a second tap.
  restart.addEventListener("click", function () {
    if (asking || logic.solved(game) || !game.history.length) {
      deal();
      return;
    }
    restart.classList.add("asking");
    restart.textContent = "Start over?";
    status.textContent = "Tap again to discard this game.";
    asking = window.setTimeout(function () {
      calm();
      status.textContent = "";
    }, 3000);
  });

  function mute(muted) {
    sound.setMuted(muted);
    soundToggle.setAttribute("aria-checked", muted ? "false" : "true");
  }
  mute(read(SOUND_KEY) === "off");
  soundToggle.addEventListener("click", function () {
    mute(!sound.isMuted());
    write(SOUND_KEY, sound.isMuted() ? "off" : "on");
  });

  reset.addEventListener("click", function () {
    best = {};
    write(BEST_KEY, "{}");
    showBest();
  });

  Array.prototype.forEach.call(levelInputs, function (input) {
    if (input.value === read(LEVEL_KEY)) {
      input.checked = true;
    }
    input.addEventListener("change", function () {
      write(LEVEL_KEY, input.value);
      resume();
    });
  });

  window.setInterval(tick, 500);
  document.addEventListener("visibilitychange", save);
  window.addEventListener("pagehide", function () {
    save();
    since = 0;
  });
  resume();
})();
