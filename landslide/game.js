(function () {
  "use strict";

  var logic = window.Landslide;
  // Scores from the old rules don't compare, hence the number.
  var BEST_KEY = "landslide.best.2";
  var MUTE_KEY = "landslide.muted";
  var MUSIC_KEY = "landslide.music";
  var DANGER_ROWS = 14; // a stack this tall hurries the music
  var SHIFT_DELAY = 170; // held left or right: wait, then run
  var SHIFT_EVERY = 50;
  var DROP_EVERY = 50;
  var LOCK_DELAY = 500;
  var EFFECT = 140; // how long a flash or drop streak lasts

  function byId(id) {
    return document.getElementById(id);
  }

  var well = byId("well");
  var canvas = well.querySelector("canvas");
  var nextCanvas = byId("next");
  var holdCanvas = byId("held");
  var holdButton = byId("hold");
  var still = window.matchMedia("(prefers-reduced-motion: reduce)");
  var cover = byId("cover");
  var coverButton = byId("cover-button");
  var pauseButton = byId("pause");
  var cancelButton = byId("cover-cancel");
  var status = byId("status");
  var soundToggle = byId("sound-toggle");
  var reset = byId("score-reset");
  var sound = window.GameSound.createSoundEngine(window);
  var music = window.LandslideMusic.create(window);
  var musicToggle = byId("music-toggle");

  var state = null;
  // "ready", "playing", "paused" or "over"
  var phase = "ready";
  var fallTimer = 0;
  var lockTimer = 0;
  var effect = null; // the flash or streak just set off
  var frame = 0;
  var bestBefore = 0;
  var asking = false; // whether to throw this game away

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

  var best = Math.max(0, Number(read(BEST_KEY)) || 0);
  var musicOn = read(MUSIC_KEY) !== "off";

  function score() {
    var top = state ? state.board.findIndex(Boolean) : -1;
    var height = top < 0 ? 0 : logic.ROWS - Math.floor(top / logic.COLUMNS);
    music.set(musicOn && phase === "playing", state ? state.level : 1, height >= DANGER_ROWS);
  }

  function toggleMusic() {
    musicOn = !musicOn;
    write(MUSIC_KEY, musicOn ? "on" : "off");
    musicToggle.setAttribute("aria-checked", musicOn ? "true" : "false");
    score();
  }

  // Fits a canvas to its box, at the screen's own sharpness.
  function prepare(node) {
    var ratio = window.devicePixelRatio || 1;
    // Not clientWidth, which rounds: the well is sized to a fraction of a pixel.
    var box = node.getBoundingClientRect();
    var width = box.width;
    var height = box.height;
    if (node.width !== Math.round(width * ratio) || node.height !== Math.round(height * ratio)) {
      node.width = Math.round(width * ratio);
      node.height = Math.round(height * ratio);
    }
    var context = node.getContext("2d");
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    context.clearRect(0, 0, width, height);
    return { context: context, width: width, height: height };
  }

  // The largest square, in whole screen pixels, that lets the well fit. The
  // frame then wraps the squares with nothing left over.
  function fit() {
    var stage = document.querySelector(".stage");
    var board = stage.querySelector(".board");
    var ratio = window.devicePixelRatio || 1;
    var side = board.querySelector(".side").getBoundingClientRect().width;
    var gaps = 2 * parseFloat(window.getComputedStyle(board).columnGap);
    var frame = well.offsetWidth - canvas.offsetWidth;
    var size = Math.min(
      (stage.clientWidth - 2 * side - gaps - frame) / logic.COLUMNS,
      (stage.clientHeight - frame) / (logic.ROWS - logic.HIDDEN));
    board.style.setProperty("--cell", Math.max(1, Math.floor(size * ratio)) / ratio + "px");
  }

  function colour(kind) {
    return window.getComputedStyle(document.documentElement).getPropertyValue("--" + kind).trim();
  }

  // A flat, hard-edged square, so the colour shows exactly as it is.
  function block(context, x, y, size, fill) {
    context.fillStyle = fill;
    context.fillRect(x + 0.5, y + 0.5, size - 1, size - 1);
  }

  function draw() {
    var view = prepare(canvas);
    var context = view.context;
    var columns = logic.COLUMNS;
    var rows = logic.ROWS - logic.HIDDEN;
    // fit() made the canvas exactly this many squares, so the floor is the floor.
    var size = view.width / columns;
    var left = 0;
    var top = 0;
    function x(at) { return left + (at % columns) * size; }
    function y(at) { return top + (Math.floor(at / columns) - logic.HIDDEN) * size; }

    context.fillStyle = colour("grid");
    for (var column = 1; column < columns; column += 1) {
      context.fillRect(left + column * size, top, 1, rows * size);
    }
    for (var row = 1; row < rows; row += 1) {
      context.fillRect(left, top + row * size, columns * size, 1);
    }
    if (!state) {
      return;
    }

    var passed = effect ? (window.performance.now() - effect.at) / EFFECT : 1;
    if (passed >= 1) {
      effect = null;
    }
    if (effect && effect.streak) {
      context.globalAlpha = 0.3 * (1 - passed);
      context.fillStyle = colour(effect.kind);
      effect.streak.forEach(function (s) {
        context.fillRect(left + s.column * size + 1, top + (s.from - logic.HIDDEN) * size,
          size - 2, (s.to - s.from) * size);
      });
      context.globalAlpha = 1;
    }

    state.board.forEach(function (kind, at) {
      if (kind && y(at) >= top) {
        block(context, x(at), y(at), size, colour(kind));
      }
    });

    var piece = state.piece;
    if (piece) {
      var fill = colour(piece.kind);
      var far = logic.dropDistance(state) * columns;
      var cells = logic.squares(piece);
      // Where it will land: a thin, faint outline.
      context.strokeStyle = fill;
      context.lineWidth = 1;
      context.globalAlpha = 0.45;
      cells.forEach(function (at) {
        if (y(at + far) >= top) {
          context.strokeRect(x(at) + 1.5, y(at + far) + 1.5, size - 3, size - 3);
        }
      });
      context.globalAlpha = 1;
      cells.forEach(function (at) {
        if (y(at) >= top) {
          block(context, x(at), y(at), size, fill);
        }
      });
    }

    // Cleared rows flash over the stack that has already moved down.
    if (effect && effect.rows.length) {
      context.fillStyle = colour("flash");
      context.globalAlpha = 0.85 * (1 - passed);
      effect.rows.forEach(function (at) {
        context.fillRect(left, top + (at - logic.HIDDEN) * size, columns * size, size);
      });
      context.globalAlpha = 1;
    }
  }

  // Redraws frame by frame only while an effect is fading.
  function animate() {
    frame = 0;
    draw();
    if (effect) {
      frame = window.requestAnimationFrame(animate);
    }
  }

  function setEffect(rows, streak, kind) {
    if (still.matches) {
      return;
    }
    effect = { at: window.performance.now(), rows: rows, streak: streak, kind: kind };
    if (!frame) {
      frame = window.requestAnimationFrame(animate);
    }
  }

  // Draws pieces centred in equal slots, one under another.
  function preview(node, kinds, slots) {
    var view = prepare(node);
    var height = view.height / slots;
    var size = Math.floor(Math.min(view.width / 4.2, height / 2.5));
    kinds.forEach(function (kind, i) {
      var cells = logic.SHAPES[kind].cells;
      var xs = cells.map(function (c) { return c[0]; });
      var ys = cells.map(function (c) { return c[1]; });
      var low = Math.min.apply(null, xs);
      var high = Math.min.apply(null, ys);
      var left = Math.round((view.width - (Math.max.apply(null, xs) - low + 1) * size) / 2);
      var top = Math.round(height * i + (height - (Math.max.apply(null, ys) - high + 1) * size) / 2);
      cells.forEach(function (c) {
        block(view.context, left + (c[0] - low) * size, top + (c[1] - high) * size, size, colour(kind));
      });
    });
  }

  function render() {
    score();
    draw();
    var queue = state ? state.queue : [];
    preview(nextCanvas, queue, 3);
    preview(holdCanvas, state && state.hold ? [state.hold] : [], 1);
    holdCanvas.style.opacity = state && state.held ? "0.35" : "1";
    holdButton.setAttribute("aria-label",
      state && state.hold ? "Hold piece, holding " + state.hold.toUpperCase() : "Hold piece");
    nextCanvas.setAttribute("aria-label",
      queue.length ? "Next pieces: " + queue.join(", ").toUpperCase() : "Next pieces");

    byId("score").textContent = state ? state.score : 0;
    byId("level").textContent = state ? state.level : 1;
    byId("lines").textContent = state ? state.rows : 0;
    byId("best").textContent = best;
    reset.setAttribute("aria-disabled", best ? "false" : "true");
    pauseButton.disabled = phase !== "playing" && phase !== "paused";
    pauseButton.textContent = phase === "paused" ? "Resume" : "Pause";
  }

  function saveBest() {
    if (state && state.score > best) {
      best = state.score;
      write(BEST_KEY, String(best));
    }
  }

  function showCover(title, note, button) {
    byId("cover-title").textContent = title;
    byId("cover-note").textContent = note;
    coverButton.textContent = button;
    cancelButton.hidden = !asking;
    byId("cover-close").hidden = phase !== "over";
    cover.classList.toggle("ending", phase === "over");
    // The keys are for reading before the first game, not after it.
    cover.querySelector(".keys").hidden = true;
    cover.hidden = false;
  }

  function schedule() {
    window.clearTimeout(fallTimer);
    if (phase === "playing") {
      fallTimer = window.setTimeout(tick, logic.interval(state.level));
    }
  }

  function clearLock() {
    window.clearTimeout(lockTimer);
    lockTimer = 0;
  }

  // A piece on the floor gets a moment before it sets. Moving or turning it
  // earns the moment again, a limited number of times.
  function ground(moved) {
    var piece = state.piece;
    if (moved && piece.touched) {
      piece.resets += 1;
    }
    var spent = piece.resets > logic.MAX_RESETS;
    if (logic.dropDistance(state)) {
      clearLock();
      return;
    }
    piece.touched = true;
    if (lockTimer && (!moved || spent)) {
      return;
    }
    clearLock();
    lockTimer = window.setTimeout(set, spent ? 0 : LOCK_DELAY);
  }

  function tick() {
    if (logic.fall(state)) {
      ground(false);
      draw();
    } else {
      ground(false);
    }
    schedule();
  }

  function set() {
    clearLock();
    var kind = state.piece.kind;
    landed(logic.lock(state), kind, null);
  }

  function finish() {
    phase = "over";
    halt();
    saveBest();
    var record = state.score > bestBefore;
    showCover(record ? "New best" : "Game over", state.score + " points", "Play again");
    status.textContent = "Game over. " + state.score + " points" + (record ? ", a new best." : ".");
    sound.play(record ? "win" : "lose");
    render();
  }

  // Said aloud only: nothing is laid over the well during play.
  function announce(result) {
    var name = ["", "Single", "Double", "Triple", "Four rows"][result.count];
    status.textContent = name + ", plus " + result.points + ".";
  }

  // Play carries straight on; the effects run over the top.
  function landed(result, kind, streak) {
    clearLock();
    drag = null;
    saveBest();
    if (result.count) {
      sound.play(result.count === 4 ? "quad" : "clear");
      announce(result);
    } else {
      sound.play("lock");
    }
    setEffect(result.rows, streak, kind);
    if (state.over) {
      finish();
      return;
    }
    ground(false);
    render();
    schedule();
  }

  function halt() {
    window.clearTimeout(fallTimer);
    clearLock();
    releaseAll();
    drag = null;
  }

  function newGame() {
    halt();
    saveBest();
    asking = false;
    effect = null;
    music.rewind();
    bestBefore = best;
    state = logic.newGame();
    phase = "playing";
    cover.hidden = true;
    status.textContent = "New game.";
    render();
    schedule();
  }

  function pause() {
    if (phase !== "playing") {
      return;
    }
    halt();
    saveBest();
    phase = "paused";
    showCover("Paused", "Take your time.", "Resume");
    status.textContent = "Paused.";
    render();
  }

  // A game with points on it is not thrown away by one stray tap.
  function askNewGame(event) {
    if ((phase !== "playing" && phase !== "paused") || !state.score) {
      newGame();
      return;
    }
    pause();
    asking = true;
    showCover("Start over?", "This game will be lost.", "Start over");
    // From the keyboard, move to the safe answer. A click needs no focus ring.
    if (event && event.detail === 0) {
      cancelButton.focus({ preventScroll: true });
    }
  }

  function resume() {
    if (phase !== "paused") {
      return;
    }
    asking = false;
    phase = "playing";
    cover.hidden = true;
    status.textContent = "Resumed.";
    ground(false);
    render();
    schedule();
  }

  function act(action) {
    if (phase !== "playing") {
      return;
    }
    if (action === "hard") {
      var piece = state.piece;
      var far = logic.dropDistance(state);
      var kind = piece.kind;
      // The highest block in each column leaves a streak behind it.
      var tops = {};
      piece.cells.forEach(function (c) {
        var column = piece.x + c[0];
        tops[column] = Math.min(tops[column] === undefined ? Infinity : tops[column], piece.y + c[1]);
      });
      var streak = far > 1 ? Object.keys(tops).map(function (column) {
        return { column: Number(column), from: tops[column], to: tops[column] + far };
      }) : null;
      var result = logic.hardDrop(state);
      if (result) {
        landed(result, kind, streak);
      }
      return;
    }
    if (action === "hold") {
      if (logic.hold(state)) {
        clearLock();
        if (state.over) {
          finish();
          return;
        }
        ground(false);
        render();
        schedule();
      }
      return;
    }
    var moved = false;
    if (action === "soft") {
      moved = logic.softDrop(state);
      if (moved) {
        ground(false);
        // The next fall counts from this push.
        schedule();
        byId("score").textContent = state.score;
      }
    } else {
      moved = action === "rotate" || action === "back"
        ? logic.rotate(state, action === "back" ? -1 : 1)
        : logic.move(state, action === "left" ? -1 : 1);
      if (moved) {
        sound.play(action === "left" || action === "right" ? "shift" : "rotate");
        ground(true);
      }
    }
    if (moved) {
      draw();
    }
  }

  // Held keys and buttons repeat on our own clock, not the system's, which is
  // slow to start. The last direction pressed wins.
  var held = [];
  var shiftTimer = 0;
  var dropTimer = 0;

  function run() {
    window.clearTimeout(shiftTimer);
    var action = held[held.length - 1];
    if (!action) {
      return;
    }
    shiftTimer = window.setTimeout(function again() {
      act(action);
      shiftTimer = window.setTimeout(again, SHIFT_EVERY);
    }, SHIFT_DELAY);
  }

  function press(action) {
    act(action);
    if (action === "soft") {
      window.clearInterval(dropTimer);
      dropTimer = window.setInterval(function () { act("soft"); }, DROP_EVERY);
    } else if (action === "left" || action === "right") {
      release(action);
      held.push(action);
      run();
    }
  }

  function release(action) {
    if (action === "soft") {
      window.clearInterval(dropTimer);
      return;
    }
    var at = held.indexOf(action);
    if (at !== -1) {
      held.splice(at, 1);
      run();
    }
  }

  function releaseAll() {
    held = [];
    window.clearTimeout(shiftTimer);
    window.clearInterval(dropTimer);
  }

  Array.prototype.forEach.call(document.querySelectorAll(".pad button"), function (button) {
    var action = button.dataset.action;
    button.addEventListener("pointerdown", function (event) {
      if (event.button > 0) {
        return;
      }
      press(action);
    });
    ["pointerup", "pointercancel", "pointerleave"].forEach(function (name) {
      button.addEventListener(name, function () { release(action); });
    });
    button.addEventListener("click", function (event) {
      // detail 0 is the keyboard; pointers already acted on the way down.
      if (event.detail === 0) {
        act(action);
      }
    });
  });

  // A mouse click leaves focus alone, so Space still drops afterwards.
  Array.prototype.forEach.call(document.querySelectorAll(".pad button, .side button, .actions button"), function (button) {
    button.addEventListener("mousedown", function (event) { event.preventDefault(); });
  });
  document.querySelector(".pad").addEventListener("contextmenu", function (event) {
    event.preventDefault();
  });

  // On the well: drag sideways to move, down to push, flick down to drop, tap to turn.
  var drag = null;

  well.addEventListener("pointerdown", function (event) {
    if (event.button > 0 || phase !== "playing") {
      return;
    }
    drag = {
      id: event.pointerId, x: event.clientX, y: event.clientY,
      startY: event.clientY, time: event.timeStamp, axis: ""
    };
    if (well.setPointerCapture) {
      well.setPointerCapture(event.pointerId);
    }
  });

  well.addEventListener("pointermove", function (event) {
    if (!drag || event.pointerId !== drag.id) {
      return;
    }
    var size = canvas.clientWidth / logic.COLUMNS;
    var across = event.clientX - drag.x;
    var down = event.clientY - drag.y;
    if (!drag.axis) {
      if (Math.max(Math.abs(across), Math.abs(down)) < 12) {
        return;
      }
      drag.axis = Math.abs(across) > Math.abs(down) ? "x" : "y";
    }
    if (drag.axis === "x") {
      while (drag && Math.abs(event.clientX - drag.x) >= size * 0.8) {
        var side = event.clientX > drag.x ? 1 : -1;
        drag.x += side * size * 0.8;
        act(side > 0 ? "right" : "left");
      }
    } else if (down > 0 && event.timeStamp - drag.time > 180) {
      // Slow enough not to be a flick.
      while (drag && event.clientY - drag.y >= size) {
        drag.y += size;
        act("soft");
      }
    }
  });

  well.addEventListener("pointerup", function (event) {
    if (!drag || event.pointerId !== drag.id) {
      return;
    }
    var done = drag;
    drag = null;
    if (!done.axis) {
      act("rotate");
    } else if (done.axis === "y" && event.clientY - done.startY < -40) {
      act("hold");
    } else if (done.axis === "y" && event.timeStamp - done.time < 300 &&
        event.clientY - done.startY > 40) {
      act("hard");
    }
  });
  well.addEventListener("pointercancel", function () { drag = null; });

  document.addEventListener("keydown", function (event) {
    if (event.ctrlKey || event.metaKey || event.altKey ||
        (event.target.closest && event.target.closest(".options"))) {
      return;
    }
    if (event.key === "p" || event.key === "P" || (event.key === "Escape" && !asking)) {
      if (!event.repeat) {
        if (phase === "paused") { resume(); } else { pause(); }
      }
      return;
    }
    if (event.key === "m" || event.key === "M") {
      if (!event.repeat) {
        toggleMusic();
      }
      return;
    }
    if (event.key === "Escape" && asking) {
      resume();
      return;
    }
    // Enter answers the cover. Not Space, which is still being tapped as a game ends.
    if (event.key === "Enter" && !(event.target.closest && event.target.closest("button, a"))) {
      if (!event.repeat && !cover.hidden && !asking) {
        coverButton.click();
      }
      return;
    }
    // Space on a focused button or link does what that control does.
    if (event.key === " " && event.target.closest && event.target.closest("button, a")) {
      return;
    }
    var action = keyAction(event);
    if (!action || phase !== "playing") {
      return;
    }
    event.preventDefault();
    if (!event.repeat) {
      press(action);
    }
  });
  document.addEventListener("keyup", function (event) {
    var action = keyAction(event);
    if (action) {
      release(action);
    }
  });

  function keyAction(event) {
    return {
      ArrowLeft: "left", ArrowRight: "right", ArrowDown: "soft", ArrowUp: "rotate", " ": "hard",
      x: "rotate", X: "rotate", z: "back", Z: "back", c: "hold", C: "hold", Shift: "hold"
    }[event.key];
  }

  coverButton.addEventListener("click", function () {
    if (phase === "paused" && !asking) { resume(); } else { newGame(); }
  });
  cancelButton.addEventListener("click", resume);
  byId("cover-close").addEventListener("click", function () {
    cover.hidden = true;
  });
  pauseButton.addEventListener("click", function () {
    if (phase === "paused") { resume(); } else { pause(); }
  });
  byId("restart").addEventListener("click", askNewGame);
  holdButton.addEventListener("click", function () { act("hold"); });
  byId("options-toggle").addEventListener("click", pause);
  window.addEventListener("help-open", pause);
  document.addEventListener("visibilitychange", function () {
    if (document.hidden) {
      pause();
    }
  });
  window.addEventListener("blur", pause);
  window.addEventListener("pagehide", saveBest);
  // Redraw when the board changes size or the theme changes.
  if (window.ResizeObserver) {
    new ResizeObserver(function () { fit(); render(); }).observe(document.querySelector(".stage"));
  }
  new MutationObserver(function () { render(); })
    .observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });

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

  musicToggle.setAttribute("aria-checked", musicOn ? "true" : "false");
  musicToggle.addEventListener("click", toggleMusic);

  reset.addEventListener("click", function () {
    best = 0;
    bestBefore = 0;
    write(BEST_KEY, "0");
    // A finished game's score must not come straight back.
    if (phase === "over") {
      state.score = 0;
    }
    render();
  });

  fit();
  render();
})();
