(function () {
  "use strict";

  var logic = window.Landslide;
  // Scores from the old rules don't compare, hence the number.
  var BEST_KEY = "landslide.best.2";
  var MUTE_KEY = "landslide.muted";
  var MUSIC_KEY = "landslide.music";
  var VOLUME_KEY = "landslide.music.volume";
  var DANGER_ROWS = 14; // a stack this tall hurries the music
  var SHIFT_DELAY = 170; // held left or right: wait, then run
  var SHIFT_EVERY = 50;
  var DROP_EVERY = 50;
  var STREAK = 140; // how long each effect lasts
  var SWEEP = 260; // full rows go, left to right
  var CLEAR = 380; // the stack has come down, and play goes on
  var BLINK = 270; // four rows blink twice before they go
  var SPARKS = 500; // and then burst
  var SHIMMER = 380; // light crosses a piece that has set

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
  var effect = null; // what the last piece to set left behind
  var popup = null; // the bonus being shown
  var clearTimer = 0; // set while rows clear and play waits
  var frame = 0;
  var bestBefore = 0;
  var beaten = false; // the old best has been passed, and said so
  var topCombo = 0; // most clears in a row this game
  var fours = 0;
  var shown = 0; // the score on screen, which runs up to the real one
  var counting = 0;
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

  var saved = read(VOLUME_KEY);
  var volume = saved === null ? 100 : Math.max(0, Math.min(100, Number(saved) || 0));
  var volumeSlider = byId("music-volume");
  var sampling = 0; // the taste of the music heard while setting its volume
  music.setVolume(volume / 100);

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

  // A rounded tile, lit from above: a bright top edge and a shaded foot.
  function block(context, x, y, size, fill) {
    function tile(top, height) {
      context.beginPath();
      if (context.roundRect) {
        context.roundRect(x + 0.5, top, size - 1, height, size * 0.18);
      } else {
        context.rect(x + 0.5, top, size - 1, height);
      }
      context.fill();
    }
    var alpha = context.globalAlpha;
    context.fillStyle = fill;
    tile(y + 0.5, size - 1);
    context.fillStyle = "#000000";
    context.globalAlpha = alpha * 0.18;
    tile(y + size * 0.72, size * 0.28 - 0.5);
    context.fillStyle = "#ffffff";
    context.globalAlpha = alpha * 0.32;
    tile(y + 0.5, size * 0.24);
    context.globalAlpha = alpha;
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

    var age = effect ? window.performance.now() - effect.at : 0;
    if (effect && age >= Math.max(effect.wait + CLEAR, effect.rows.length ? effect.wait + SPARKS : 0, SHIMMER)) {
      effect = null;
    }
    if (effect && effect.streak && age < STREAK) {
      context.globalAlpha = 0.3 * (1 - age / STREAK);
      context.fillStyle = colour(effect.kind);
      effect.streak.forEach(function (s) {
        context.fillRect(left + s.column * size + 1, top + (s.from - logic.HIDDEN) * size,
          size - 2, (s.to - s.from) * size);
      });
      context.globalAlpha = 1;
    }

    // While rows clear, the stack above hangs for a moment, then drops,
    // gathering speed. The rules have already moved on; only the picture waits.
    // Time since the rows began to go, which four rows put off to blink.
    var going = effect ? age - effect.wait : 0;
    var clearing = effect && effect.rows.length && going < CLEAR;
    var fallen = clearing ? Math.pow(Math.max(0, (going - SWEEP) / (CLEAR - SWEEP)), 2) : 1;
    function raise(row) {
      return clearing ? (effect.lift[row] || 0) * (1 - fallen) * size : 0;
    }

    state.board.forEach(function (kind, at) {
      var high = y(at) - raise(Math.floor(at / columns));
      if (kind && high >= top) {
        block(context, x(at), high, size, colour(kind));
      }
    });

    // The full rows turn white and shrink away, one column after another.
    if (clearing && going < SWEEP) {
      effect.rows.forEach(function (row) {
        for (var column = 0; column < columns; column += 1) {
          // Where this square is in its own part of the sweep, from 0 to 1.
          // Before its turn comes, a blinking row is lit for half of each beat.
          var turn = (going / SWEEP - 0.65 * column / columns) / 0.35;
          var lit = going < 0 && Math.floor(age / (BLINK / 4)) % 2 === 0;
          var side = size * (1 - Math.min(1, Math.max(0, turn - 0.3) / 0.7));
          var at = row * columns + column;
          var inset = (size - side) / 2;
          if (side > 1) {
            block(context, x(at) + inset, y(at) + inset, side, colour(effect.before[at]));
            context.globalAlpha = lit ? 0.85 : 0.8 * Math.min(1, Math.max(0, turn / 0.3));
            block(context, x(at) + inset, y(at) + inset, side, "#ffffff");
            context.globalAlpha = 1;
          }
        }
      });
    }

    // A band of light runs across the piece that has just set.
    if (effect && age < SHIMMER) {
      context.fillStyle = "#ffffff";
      effect.placed.forEach(function (cell) {
        var lead = cell.across * 0.12;
        var lit = Math.min(1, Math.max(0, (age / SHIMMER - lead) / 0.5));
        var high = y(cell.at) - raise(Math.floor(cell.at / columns));
        if (high >= top) {
          context.globalAlpha = 0.75 * Math.sin(Math.PI * lit);
          context.fillRect(x(cell.at) + 0.5, high + 0.5, size - 1, size - 1);
        }
      });
      context.globalAlpha = 1;
    }

    var piece = clearTimer ? null : state.piece;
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
          context.fillStyle = fill;
          context.globalAlpha = 0.1;
          context.fillRect(x(at) + 1.5, y(at + far) + 1.5, size - 3, size - 3);
          context.globalAlpha = 0.45;
        }
      });
      context.globalAlpha = 1;
      cells.forEach(function (at) {
        if (y(at) >= top) {
          block(context, x(at), y(at), size, fill);
        }
      });
    }
    if (effect && effect.rows.length && going >= 0 && going < SPARKS) {
      sparks(context, size, going / SPARKS);
    }
  }

  // Every square of a cleared row throws a spark, which arcs and fades.
  function sparks(context, size, passed) {
    var columns = logic.COLUMNS;
    effect.rows.forEach(function (row, i) {
      for (var column = 0; column < columns; column += 1) {
        // Scattered, but the same from frame to frame.
        var seed = (column * 7 + i * 13) % 10 / 10;
        var across = (column - (columns - 1) / 2) * 0.5 + (seed - 0.5) * 2;
        var up = 3 + seed * 5 + (effect.rows.length - i);
        var x = (column + 0.5 + across * passed) * size;
        var y = (row - logic.HIDDEN + 0.5 - up * passed + 9 * passed * passed) * size;
        var side = size * 0.4 * (1 - passed);
        context.globalAlpha = 1 - passed * passed;
        context.fillStyle = colour(effect.before[row * columns + column]);
        context.fillRect(x - side / 2, y - side / 2, side, side);
      }
    });
    context.globalAlpha = 1;
  }

  // The rim of the well lights up. It glows where it is; nothing moves.
  function glow() {
    if (!still.matches && well.animate) {
      var tint = colour("i");
      well.animate([
        { boxShadow: "0 0 0 0 " + tint, borderColor: tint },
        { boxShadow: "0 0 28px 6px " + tint, borderColor: tint, offset: 0.35 },
        { boxShadow: "0 0 0 0 transparent" }
      ], { duration: BLINK + SPARKS, easing: "ease-out" });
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

  // before is the board with the piece in it, ahead of any rows going.
  function setEffect(rows, streak, kind, before, cells) {
    if (still.matches) {
      return;
    }
    var columns = logic.COLUMNS;
    // How far each row of the new board has come down.
    var lift = [];
    var to = rows.length;
    for (var from = 0; from < logic.ROWS; from += 1) {
      if (rows.indexOf(from) === -1) {
        lift[to] = to - from;
        to += 1;
      }
    }
    var first = Math.min.apply(null, cells.map(function (at) { return at % columns; }));
    var placed = [];
    cells.forEach(function (at) {
      var row = Math.floor(at / columns);
      if (rows.indexOf(row) === -1) {
        var under = rows.filter(function (gone) { return gone > row; }).length;
        placed.push({ at: at + under * columns, across: at % columns - first });
      }
    });
    effect = {
      at: window.performance.now(), rows: rows, streak: streak, kind: kind,
      big: rows.length === 4, wait: rows.length === 4 ? BLINK : 0,
      before: before, lift: lift, placed: placed
    };
    if (!frame) {
      frame = window.requestAnimationFrame(animate);
    }
  }

  // What a clear of two rows or more was worth, shown briefly over the well.
  function showBonus(name, points, big, extra) {
    var node = byId("bonus");
    if (!node.animate) {
      return;
    }
    hideBonus();
    node.classList.toggle("special", big);
    byId("bonus-name").textContent = name;
    byId("bonus-points").textContent = "+" + points;
    byId("bonus-extra").textContent = extra;
    var from = still.matches ? "none" : "translateY(8px) scale(0.9)";
    popup = node.animate([
      { opacity: 0, transform: from },
      { opacity: 1, transform: "none", offset: 0.15 },
      { opacity: 1, transform: "none", offset: 0.75 },
      { opacity: 0, transform: "none" }
    ], { duration: 1100, easing: "ease-out" });
  }

  function hideBonus() {
    if (popup) {
      popup.cancel();
      popup = null;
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

    setScore(state ? state.score : 0);
    byId("meter").style.width = (state ? state.rows % 10 : 0) * 10 + "%";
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
    lockTimer = window.setTimeout(set, spent ? 0 : logic.lockDelay(state.level));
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

  // The board as it will be with the piece set, for drawing the clear.
  function withPiece(board, piece) {
    var filled = board.slice();
    logic.squares(piece).forEach(function (at) { filled[at] = piece.kind; });
    return filled;
  }

  function set() {
    clearLock();
    var piece = state.piece;
    var board = state.board.slice();
    landed(logic.lock(state), piece, withPiece(board, piece), null);
  }

  function finish() {
    phase = "over";
    halt();
    saveBest();
    var record = state.score > bestBefore;
    var title = state.complete ? "You made it" : record ? "New best" : "Game over";
    var note = [state.score + " points · " + state.rows + " lines · level " + state.level];
    if (topCombo > 1 || fours) {
      note.push("Best combo ×" + topCombo + " · Four rows " + fours);
    }
    if (bestBefore && state.score < bestBefore) {
      note.push((bestBefore - state.score) + " short of your best");
    }
    showCover(title, note.join("\n"), "Play again");
    status.textContent = title + ". " + state.score + " points" + (record ? ", a new best." : ".");
    sound.play(record || state.complete ? "record" : "over");
    render();
  }

  // A small swell on a number that has just earned it.
  function pop(id) {
    var node = byId(id);
    if (!still.matches && node.animate) {
      node.animate([{ transform: "scale(1)" }, { transform: "scale(1.35)", offset: 0.35 },
        { transform: "scale(1)" }], { duration: 420, easing: "ease-out" });
    }
  }

  // Big awards run up on screen; small ones just appear.
  function setScore(target) {
    window.cancelAnimationFrame(counting);
    var from = shown;
    if (still.matches || target - from < 50) {
      shown = target;
      byId("score").textContent = target;
      return;
    }
    var began = window.performance.now();
    pop("score");
    (function count() {
      var passed = Math.max(0, Math.min(1, (window.performance.now() - began) / 500));
      shown = Math.round(from + (target - from) * (1 - Math.pow(1 - passed, 3)));
      byId("score").textContent = shown;
      if (passed < 1) {
        counting = window.requestAnimationFrame(count);
      }
    })();
  }

  function announce(result, levelled) {
    var rows = ["", "Single", "Double", "Triple", "Four rows"][result.count];
    var name = rows;
    if (result.spin) {
      name = (result.spin === "mini" ? "Mini T-spin" : "T-spin") +
        (rows ? " " + rows.toLowerCase() : "");
    }
    if (result.again) {
      name = "Back-to-back " + name;
    }
    if (result.emptied) {
      name += ", board cleared";
    }
    var extra = [];
    if (result.combo > 0) {
      extra.push("Combo ×" + (result.combo + 1));
    }
    if (levelled) {
      extra.push("Level " + state.level);
      pop("level");
    }
    // Once a game, the moment the old best goes by.
    if (!beaten && bestBefore && state.score > bestBefore) {
      beaten = true;
      extra.push("New best!");
      pop("best");
    }
    status.textContent = [name + ", plus " + result.points].concat(extra).join(". ") + ".";
    showBonus(name, result.points, result.count === 4, extra.join(" · "));
  }

  function carryOn() {
    clearTimer = 0;
    ground(false);
    render();
    schedule();
  }

  // The stack lands, and anything that earned a call of its own gets one.
  function afterClear(levelled, emptied) {
    sound.play("settle");
    if (emptied) {
      sound.play("record");
      music.duck();
    } else if (levelled) {
      sound.play("level");
      music.duck();
    }
    carryOn();
  }

  // Clearing rows holds play for a breath. Otherwise it goes straight on.
  function landed(result, piece, before, streak, hard) {
    clearLock();
    drag = null;
    saveBest();
    sound.play(hard ? "drop" : "lock");
    var levelled = result.count > 0 && !state.complete &&
      logic.newLevel(state.rows, result.count);
    if (result.count) {
      topCombo = Math.max(topCombo, result.combo + 1);
      fours += result.count === 4 ? 1 : 0;
      // Each clear in a row sounds a step higher.
      sound.play(["clear", "clear2", "clear3", "quad"][result.count - 1],
        Math.pow(2, Math.min(result.combo, 8) / 12));
      if (result.count === 4) {
        music.duck();
      }
      pop("lines");
    }
    if (result.spin) {
      sound.play("spin");
    }
    if (result.count || result.spin) {
      announce(result, levelled);
    }
    if (result.count === 4) {
      glow();
    }
    setEffect(result.rows, streak, piece.kind, before, logic.squares(piece));
    if (state.over) {
      finish();
    } else if (result.count) {
      window.clearTimeout(fallTimer);
      // Four rows take longer, for the blinking, when there is any.
      var wait = result.count === 4 && !still.matches ? BLINK : 0;
      clearTimer = window.setTimeout(function () { afterClear(levelled, result.emptied); },
        wait + CLEAR);
      render();
    } else {
      carryOn();
    }
  }

  function halt() {
    window.clearTimeout(fallTimer);
    window.clearTimeout(clearTimer);
    clearTimer = 0;
    clearLock();
    releaseAll();
    drag = null;
  }

  function newGame() {
    halt();
    saveBest();
    asking = false;
    effect = null;
    hideBonus();
    music.rewind();
    bestBefore = best;
    beaten = false;
    topCombo = 0;
    fours = 0;
    window.cancelAnimationFrame(counting);
    shown = 0;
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

  // repeated marks the steps a held key takes after its first.
  function act(action, repeated) {
    if (phase !== "playing" || clearTimer) {
      return;
    }
    if (action === "hard") {
      var piece = state.piece;
      var far = logic.dropDistance(state);
      var board = state.board.slice();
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
        landed(result, piece, withPiece(board, piece), streak, true);
      }
      return;
    }
    if (action === "hold") {
      if (logic.hold(state)) {
        sound.play("hold");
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
        setScore(state.score);
      }
    } else {
      moved = action === "rotate" || action === "back"
        ? logic.rotate(state, action === "back" ? -1 : 1)
        : logic.move(state, action === "left" ? -1 : 1);
      if (moved) {
        sound.play(action === "rotate" || action === "back" ? "rotate" : repeated ? "glide" : "shift");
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
      act(action, true);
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

  // Opening Options pauses the game and its music, so a moving slider plays a
  // little of it to judge by.
  volumeSlider.value = volume;
  volumeSlider.addEventListener("input", function () {
    volume = Number(volumeSlider.value);
    write(VOLUME_KEY, String(volume));
    music.setVolume(volume / 100);
    window.clearTimeout(sampling);
    if (musicOn && phase !== "playing") {
      music.set(true, state ? state.level : 1, false);
      sampling = window.setTimeout(score, 1500);
    }
  });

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
