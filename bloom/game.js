(function () {
  "use strict";

  var logic = window.Bloom;
  var BEST_KEY = "bloom.best";
  var SIZE_KEY = "bloom.size";
  var GAME_KEY = "bloom.game.";
  var MUTE_KEY = "bloom.muted";
  var SWIPE_PX = 24;
  var SLIDE_MS = 90;
  var KEYS = {
    ArrowLeft: "left", ArrowRight: "right", ArrowUp: "up", ArrowDown: "down",
    a: "left", d: "right", w: "up", s: "down"
  };

  var board = document.getElementById("board");
  var soil = document.getElementById("soil");
  var layer = document.getElementById("tiles");
  var overlay = document.getElementById("overlay");
  var overlayTitle = document.getElementById("overlay-title");
  var overlayNote = document.getElementById("overlay-note");
  var primary = document.getElementById("overlay-primary");
  var secondary = document.getElementById("overlay-secondary");
  var closeButton = document.getElementById("overlay-close");
  var dismissed = false; // the ending was closed, to look at the garden
  var status = document.getElementById("status");
  var announcer = document.getElementById("announcer");
  var undoButton = document.getElementById("undo");
  var soundToggle = document.getElementById("sound-toggle");
  var reset = document.getElementById("score-reset");
  var panel = document.getElementById("options-panel");
  var sizeInputs = document.querySelectorAll('input[name="size"]');
  var sound = window.GameSound.createSoundEngine(window);

  var state;
  var tiles = []; // the element on each cell
  var ghosts = []; // tiles sliding into a merge, about to be removed
  var ghostTimer = 0;
  var swipe = null;
  var asking = false; // whether to throw this garden away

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

  function parse(key) {
    try {
      return JSON.parse(read(key));
    } catch (error) {
      return null;
    }
  }

  var best = parse(BEST_KEY) || {};

  /* Art: a flower that grows with the tile's value. */

  function ring(count, distance, rx, ry, fill, turn) {
    var out = "";
    for (var i = 0; i < count; i += 1) {
      out += '<ellipse cx="24" cy="' + (24 - distance) + '" rx="' + rx + '" ry="' + ry +
        '" fill="' + fill + '" transform="rotate(' + (i * 360 / count + (turn || 0)) + ' 24 24)"/>';
    }
    return out;
  }

  function heart(radius, fill) {
    return '<circle cx="24" cy="24" r="' + radius + '" fill="' + fill + '"/>';
  }

  var STEM = '<path d="M24 45V24" stroke="#3f9461" stroke-width="3" stroke-linecap="round" fill="none"/>';
  var LEAVES = '<path d="M24 36C16 37 11 32 10 26c8-1 13 3 14 10zM24 32c8 1 13-4 14-10-8-1-13 3-14 10z" fill="#4fae70"/>';

  var ART = [
    // 2: a seed in the soil
    '<path d="M10 38q14-7 28 0" stroke="#9a735a" stroke-width="3" stroke-linecap="round" fill="none"/>' +
      '<path d="M24 16c7 6 8 12 4 16-2 2-6 2-8 0-4-4-3-10 4-16z" fill="#b98a5e"/>',
    // 4: a sprout
    STEM + '<path d="M24 27C15 28 10 23 10 17c9-1 14 3 14 10zM24 24c0-8 5-12 14-11 0 7-5 12-14 11z" fill="#62bd7c"/>',
    // 8: leaves
    STEM + LEAVES + '<path d="M24 26c-6-5-6-13 0-20 6 7 6 15 0 20z" fill="#62bd7c"/>',
    // 16: a closed bud
    STEM + LEAVES + '<path d="M24 6c9 8 10 18 0 23-10-5-9-15 0-23z" fill="#2fa7a0"/>' +
      '<path d="M15 20q3 10 9 10t9-10q-5 5-9 5t-9-5z" fill="#3f9461"/>',
    // 32: an opening bud
    STEM + LEAVES + '<path d="M13 12l6 6 5-11 5 11 6-6c2 12-3 19-11 19s-13-7-11-19z" fill="#3b95d8"/>',
    // 64: a five-petal blossom
    ring(5, 11, 8, 11, "#6f7fe0") + heart(7, "#ffd45c"),
    // 128: a six-point lily
    ring(6, 11, 6, 13, "#9b6fd6") + ring(6, 8, 1.5, 7, "#e7d4ff") + heart(5, "#ffd45c"),
    // 256: an orchid-pink daisy
    ring(10, 12, 4.5, 11, "#cf5fc0") + heart(8, "#ffd45c") + heart(3, "#e8913a"),
    // 512: a two-layer aster
    ring(12, 13, 4, 10, "#e0558f") + ring(8, 8, 4.5, 8, "#ff93bb", 22) + heart(6, "#ffd45c"),
    // 1024: a full rose
    ring(7, 11, 10, 11, "#d33f63") + ring(5, 7, 8, 8, "#f0627f", 36) +
      ring(4, 3.5, 5, 6, "#ff8fa3") + heart(3.5, "#b52d52"),
    // 2048: a golden lotus
    ring(12, 13, 4.5, 11, "#ffffff", 15) + ring(8, 11, 6, 12, "#ffc93c") +
      ring(8, 7, 4.5, 9, "#ffe38a", 22) + heart(6, "#f08c2e"),
    // beyond: a night bloom
    ring(16, 14, 2.5, 9, "#ffd45c") + ring(8, 10, 6, 11, "#7fe0d0", 22) +
      ring(6, 7, 4.5, 8, "#ffffff") + heart(5, "#ffb23e")
  ];

  function levelOf(value) {
    return Math.min(Math.round(Math.log2(value)), ART.length);
  }

  function makeTile(value, index, entrance) {
    var tile = document.createElement("div");
    tile.className = "tile" + (entrance ? " " + entrance : "");
    tile.dataset.level = levelOf(value);
    tile.innerHTML = '<div class="face"><svg viewBox="0 0 48 48" focusable="false">' +
      ART[levelOf(value) - 1] + '</svg><span>' + value + '</span></div>';
    place(tile, index);
    layer.appendChild(tile);
    return tile;
  }

  function place(tile, index) {
    tile.style.setProperty("--x", index % state.size);
    tile.style.setProperty("--y", Math.floor(index / state.size));
  }

  function clearGhosts() {
    window.clearTimeout(ghostTimer);
    ghosts.forEach(function (tile) { tile.remove(); });
    ghosts = [];
  }

  function drawBoard() {
    clearGhosts();
    board.style.setProperty("--size", state.size);
    soil.textContent = "";
    layer.textContent = "";
    state.cells.forEach(function () {
      soil.appendChild(document.createElement("span"));
    });
    tiles = state.cells.map(function (value, i) {
      return value ? makeTile(value, i) : null;
    });
  }

  function animate(result) {
    clearGhosts();
    var next = new Array(state.cells.length).fill(null);
    var merged = [];
    result.moves.forEach(function (move) {
      var tile = tiles[move.from];
      tile.classList.remove("appear", "pop");
      place(tile, move.to);
      if (move.merged) {
        ghosts.push(tile);
        if (merged.indexOf(move.to) === -1) {
          merged.push(move.to);
        }
      } else {
        next[move.to] = tile;
      }
    });
    merged.forEach(function (i) {
      next[i] = makeTile(state.cells[i], i, "pop");
    });
    if (result.spawned >= 0) {
      next[result.spawned] = makeTile(state.cells[result.spawned], result.spawned, "appear");
    }
    tiles = next;
    ghostTimer = window.setTimeout(clearGhosts, SLIDE_MS);
  }

  function describe() {
    var rows = [];
    for (var r = 0; r < state.size; r += 1) {
      rows.push("row " + (r + 1) + ": " + state.cells.slice(r * state.size, (r + 1) * state.size)
        .map(function (v) { return v || "empty"; }).join(", "));
    }
    return rows.join("; ");
  }

  function save() {
    write(GAME_KEY + state.size, JSON.stringify(state));
  }

  function keepBest() {
    if (state.score > (best[state.size] || 0)) {
      best[state.size] = state.score;
      write(BEST_KEY, JSON.stringify(best));
    }
  }

  function showNumbers() {
    document.getElementById("score").textContent = state.score;
    document.getElementById("best").textContent = best[state.size] > 0 ? best[state.size] : "–";
    reset.setAttribute("aria-disabled", Object.keys(best).length ? "false" : "true");
    undoButton.setAttribute("aria-disabled", state.previous ? "false" : "true");
    board.setAttribute("aria-label", "Garden, " + describe());
  }

  function showOverlay() {
    var winning = logic.awaitingChoice(state);
    var over = !winning && logic.isOver(state);
    dismissed = dismissed && over;
    overlay.hidden = !winning && (!over || dismissed);
    board.classList.toggle("covered", !overlay.hidden);
    if (overlay.hidden) {
      return;
    }
    overlay.dataset.kind = winning ? "win" : "over";
    overlay.classList.add("ending");
    closeButton.hidden = !over;
    overlayTitle.textContent = winning ? "Full bloom" : "No moves left";
    overlayNote.textContent = winning
      ? "You grew a 2048. Keep going for an even bigger one?"
      : "The garden is full. Score " + state.score + ".";
    primary.textContent = winning ? "Keep going" : "New game";
    secondary.textContent = winning ? "New game" : "Undo";
    secondary.hidden = over && !state.previous;
  }

  function setStatus(text) {
    status.textContent = text;
  }

  function refresh() {
    asking = false;
    showNumbers();
    showOverlay();
  }

  // A garden with points on it is not thrown away by one stray tap.
  function askNewGame() {
    if (!state.score || (!logic.awaitingChoice(state) && logic.isOver(state))) {
      newGame();
      focusBoard();
      return;
    }
    asking = true;
    overlay.hidden = false;
    overlay.dataset.kind = "confirm";
    overlay.classList.remove("ending");
    closeButton.hidden = true;
    board.classList.add("covered");
    overlayTitle.textContent = "Start over?";
    overlayNote.textContent = "This garden will be lost.";
    primary.textContent = "Start over";
    secondary.textContent = "Keep playing";
    secondary.hidden = false;
    secondary.focus({ preventScroll: true });
  }

  function cancelNewGame() {
    refresh();
    (overlay.hidden ? board : primary).focus({ preventScroll: true });
  }

  function play(direction) {
    var result = logic.move(state, direction);
    if (!result) {
      return;
    }
    animate(result);
    keepBest();
    save();
    refresh();
    if (result.justWon) {
      sound.play("win");
      setStatus("You reached 2048");
    } else if (logic.isOver(state)) {
      sound.play("lose");
      setStatus("The garden is full");
    } else {
      sound.play(result.gained ? "merge" : "swipe");
      setStatus("Match two to grow.");
    }
    announcer.textContent = "Moved " + direction + ". " +
      (result.gained ? "Plus " + result.gained + ". " : "") + describe();
    if (!overlay.hidden) {
      primary.focus({ preventScroll: true });
    }
  }

  function focusBoard() {
    board.focus({ preventScroll: true });
  }

  function newGame() {
    state = logic.newGame(state.size);
    drawBoard();
    tiles.forEach(function (tile) {
      if (tile) {
        tile.classList.add("appear");
      }
    });
    save();
    refresh();
    setStatus("Swipe or use the arrow keys.");
  }

  function undo() {
    if (!logic.undo(state)) {
      return;
    }
    drawBoard();
    save();
    refresh();
    setStatus("Took back one move.");
    announcer.textContent = "Undone. " + describe();
  }

  function load(size) {
    var saved = logic.restore(parse(GAME_KEY + size), size);
    state = saved || logic.newGame(size);
    drawBoard();
    save();
    refresh();
    setStatus(saved ? "Picked up where you left off." : "Swipe or use the arrow keys.");
  }

  board.addEventListener("pointerdown", function (event) {
    if (!event.isPrimary || event.button > 0 || !overlay.hidden) {
      return;
    }
    swipe = { id: event.pointerId, x: event.clientX, y: event.clientY };
    board.setPointerCapture(event.pointerId);
  });
  // One move per gesture, as soon as the finger has travelled far enough.
  board.addEventListener("pointermove", function (event) {
    if (!swipe || swipe.id !== event.pointerId) {
      return;
    }
    var dx = event.clientX - swipe.x;
    var dy = event.clientY - swipe.y;
    if (Math.max(Math.abs(dx), Math.abs(dy)) < SWIPE_PX) {
      return;
    }
    swipe = null;
    play(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? "right" : "left") : (dy > 0 ? "down" : "up"));
  });
  function endSwipe() {
    swipe = null;
  }
  board.addEventListener("pointerup", endSwipe);
  board.addEventListener("pointercancel", endSwipe);

  document.addEventListener("keydown", function (event) {
    // The Options panel keeps the arrow keys for its own controls.
    if (event.altKey || !panel.hidden) {
      return;
    }
    if (asking) {
      if (event.key === "Escape") {
        cancelNewGame();
      }
      return;
    }
    var key = event.key.length === 1 ? event.key.toLowerCase() : event.key;
    if (key === "u" || (key === "z" && (event.ctrlKey || event.metaKey))) {
      event.preventDefault();
      undo();
      return;
    }
    if (event.ctrlKey || event.metaKey || !KEYS.hasOwnProperty(key)) {
      return;
    }
    event.preventDefault();
    if (overlay.hidden) {
      play(KEYS[key]);
    }
  });

  primary.addEventListener("click", function () {
    if (asking) {
      newGame();
    } else if (logic.keepGoing(state)) {
      save();
      refresh();
      setStatus("Keep growing.");
    } else {
      newGame();
    }
    if (overlay.hidden) {
      focusBoard();
    }
  });
  secondary.addEventListener("click", function () {
    if (asking) {
      cancelNewGame();
      return;
    }
    if (overlay.dataset.kind === "win") {
      newGame();
    } else {
      undo();
    }
    focusBoard();
  });
  closeButton.addEventListener("click", function () {
    dismissed = true;
    showOverlay();
    focusBoard();
  });
  undoButton.addEventListener("click", undo);
  document.getElementById("restart").addEventListener("click", askNewGame);
  function showSound() {
    soundToggle.setAttribute("aria-checked", sound.isMuted() ? "false" : "true");
  }
  sound.setMuted(read(MUTE_KEY) === "1");
  showSound();
  soundToggle.addEventListener("click", function () {
    var muted = sound.setMuted(!sound.isMuted());
    write(MUTE_KEY, muted ? "1" : "0");
    showSound();
  });
  reset.addEventListener("click", function () {
    best = {};
    write(BEST_KEY, "{}");
    showNumbers();
  });

  var size = Number(read(SIZE_KEY));
  if (logic.SIZES.indexOf(size) === -1) {
    size = logic.SIZES[0];
  }
  Array.prototype.forEach.call(sizeInputs, function (input) {
    input.checked = Number(input.value) === size;
    input.addEventListener("change", function () {
      write(SIZE_KEY, input.value);
      load(Number(input.value));
    });
  });
  load(size);
})();
