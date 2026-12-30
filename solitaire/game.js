(function () {
  "use strict";

  var logic = window.Solitaire;
  var STATS_KEY = "solitaire.stats";
  var DRAW_KEY = "solitaire.draw";
  var SOUND_KEY = "solitaire.sound";
  var GAME_KEY = "solitaire.game."; // one saved game for each way of dealing
  var HISTORY = 500;
  var PILES = ["stock", "waste", "f0", "f1", "f2", "f3", "t0", "t1", "t2", "t3", "t4", "t5", "t6"];
  var STUCK = "No more moves. Undo or start a new game.";
  var SHAPES = [
    "M12 2C9 7 3 9.500 3 14.500a4.500 4.500 0 0 0 7.800 3.100L9 22h6l-1.800-4.400A4.500 4.500 0 0 0 21 14.500C21 9.500 15 7 12 2Z",
    "M12 21C5 15.500 2.500 12 2.500 8.300a4.900 4.900 0 0 1 9.500-1.800 4.900 4.900 0 0 1 9.500 1.800C21.500 12 19 15.500 12 21Z",
    "M12 2.500a4.500 4.500 0 0 0-3.300 7.600 4.500 4.500 0 1 0 2.400 7.400L9 22h6l-2.100-4.500a4.500 4.500 0 1 0 2.400-7.400A4.500 4.500 0 0 0 12 2.500Z",
    "M12 2 20.500 12 12 22 3.500 12Z"
  ];

  var table = document.getElementById("table");
  var status = document.getElementById("status");
  var undoButton = document.getElementById("undo");
  var finishButton = document.getElementById("finish");
  var hintButton = document.getElementById("hint");
  var restart = document.getElementById("restart");
  var result = document.getElementById("result");
  var soundToggle = document.getElementById("sound-toggle");
  var reset = document.getElementById("score-reset");
  var sound = window.GameSound.createSoundEngine(window);
  sound.preload(["place", "draw_card"]);
  var still = window.matchMedia("(prefers-reduced-motion: reduce)");

  var state, history, moves, seconds, since, started, over, plan;
  var cards = [];
  var slots = {};
  var places = [];
  var size = { w: 0, h: 0, gap: 0, width: 0, height: 0 };
  var selected = null; // a card picked up from the keyboard
  var cursor = { pile: "stock", index: -1 };
  var drag = null;
  var finishing = 0;
  var frame = 0;
  var hinted = null; // the suggestion on show
  var asking = 0;
  var kept = {}; // games of this visit, in case storage is off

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

  // Kept separately for each way of dealing.
  function loadStats() {
    var saved = {};
    try {
      saved = JSON.parse(read(STATS_KEY)) || {};
    } catch (error) {
      saved = {};
    }
    return {
      1: Object.assign(logic.emptyStats(), saved[1]),
      3: Object.assign(logic.emptyStats(), saved[3])
    };
  }

  var stats = loadStats();

  function saveStats() {
    write(STATS_KEY, JSON.stringify(stats));
  }

  function persist() {
    if (!state) {
      return;
    }
    var text = logic.won(state) ? "" : JSON.stringify({
      state: state, history: history, moves: moves, started: started,
      seconds: seconds + (since ? Date.now() - since : 0)
    });
    kept[state.draw] = text;
    write(GAME_KEY + state.draw, text);
  }

  function clockText(total) {
    var rest = total % 60;
    return Math.floor(total / 60) + ":" + (rest < 10 ? "0" : "") + rest;
  }

  function elapsed() {
    return Math.floor((seconds + (since ? Date.now() - since : 0)) / 1000);
  }

  function showNumbers() {
    var own = stats[state.draw];
    document.getElementById("time").textContent = clockText(elapsed());
    document.getElementById("moves").textContent = moves;
    document.getElementById("best").textContent = own.bestTime === null ? "–" : clockText(own.bestTime);
    ["played", "won", "streak", "bestStreak", "bestTime", "fewestMoves"].forEach(function (key) {
      var value = own[key];
      document.getElementById("stat-" + key).textContent =
        value === null ? "–" : key === "bestTime" ? clockText(value) : value;
    });
    reset.setAttribute("aria-disabled", stats[1].played || stats[3].played ? "false" : "true");
  }

  function icon(suit) {
    return '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="' + SHAPES[suit] + '"/></svg>';
  }

  function build() {
    PILES.forEach(function (pile) {
      var slot = document.createElement("button");
      slot.type = "button";
      slot.className = "slot " + (pile === "stock" ? "stock" : "");
      slot.dataset.pile = pile;
      slot.dataset.index = -1;
      slot.tabIndex = -1;
      slots[pile] = slot;
      table.appendChild(slot);
    });
    for (var card = 0; card < 52; card += 1) {
      var el = document.createElement("button");
      var court = logic.rank(card) > 9;
      var letter = logic.RANKS[logic.rank(card)];
      el.type = "button";
      el.tabIndex = -1;
      el.className = "card";
      el.innerHTML = '<span class="index"><span>' + letter + "</span>" + icon(logic.suit(card)) +
        '</span><span class="pip">' + (court ? letter : "") + icon(logic.suit(card)) + "</span>";
      el.classList.toggle("red", logic.red(card));
      el.classList.toggle("court", court);
      cards.push(el);
      table.appendChild(el);
    }
  }

  function measure() {
    // Out of the way while measuring, or its old width would hold the page open.
    table.style.display = "none";
    var width = Math.min(table.parentNode.clientWidth - 2, 640);
    table.style.display = "";
    // Room to leave under the table for the buttons, unless they stand beside it.
    var bar = window.getComputedStyle(document.querySelector(".actions"));
    var below = bar.flexDirection === "column" ? 8 : bar.position === "fixed" ? 76 : 88;
    var top = table.getBoundingClientRect().top + window.scrollY;
    var height = window.innerHeight - top - below;
    var gap = width < 420 ? 4 : 10;
    // Short screens get smaller cards so the columns still have room.
    var w = Math.floor(Math.min((width - 6 * gap) / 7, Math.max(40, height / 5.2)));
    size = { w: w, h: Math.round(w * 1.42), gap: gap, width: 7 * w + 6 * gap, height: Math.max(height, w * 5) };
    table.style.width = size.width + "px";
    table.style.setProperty("--w", size.w + "px");
    table.style.setProperty("--h", size.h + "px");
  }

  function columnX(column) {
    return column * (size.w + size.gap);
  }

  function slotPoint(pile) {
    var n = Number(pile.slice(1));
    if (pile === "stock") {
      return { x: 0, y: 0 };
    }
    if (pile === "waste") {
      return { x: columnX(1), y: 0 };
    }
    if (pile.charAt(0) === "f") {
      return { x: columnX(3 + n), y: 0 };
    }
    return { x: columnX(n), y: size.h + Math.max(10, size.gap * 2) };
  }

  // Where every card belongs. Long columns close up to stay on screen.
  function arrange() {
    var tallest = 0;
    PILES.forEach(function (pile) {
      var list = state[pile];
      var at = slotPoint(pile);
      var column = pile.charAt(0) === "t";
      var hidden = column ? state.hidden[Number(pile.slice(1))] : 0;
      var downStep = size.h * 0.16;
      var upStep = size.h * 0.4;
      if (column && list.length > 1) {
        var room = size.height - at.y - size.h;
        var downs = Math.min(hidden, list.length - 1);
        var ups = list.length - 1 - downs;
        if (downs * downStep + ups * upStep > room) {
          downStep = Math.max(4, size.h * 0.08);
          // Never closer than the height of a rank and suit.
          upStep = ups ? Math.max(size.w * 0.39, Math.min(upStep, (room - downs * downStep) / ups)) : upStep;
        }
      }
      var y = at.y;
      list.forEach(function (card, i) {
        var x = at.x;
        if (pile === "waste" && state.draw === 3) {
          x += Math.max(0, i - Math.max(0, list.length - 3)) * size.w * 0.45;
        }
        places[card] = {
          x: x, y: y, z: i + 1, pile: pile, index: i,
          down: pile === "stock" || (column && i < hidden)
        };
        tallest = Math.max(tallest, y + size.h);
        if (column) {
          y += i < hidden ? downStep : upStep;
        }
      });
    });
    table.style.height = Math.ceil(Math.max(tallest, slotPoint("t0").y + size.h * 2.5)) + "px";
  }

  function position(el, x, y) {
    el.style.transform = "translate(" + x + "px, " + y + "px)";
  }

  function pileName(pile) {
    if (pile.charAt(0) === "t") {
      return "column " + (Number(pile.slice(1)) + 1);
    }
    if (pile.charAt(0) === "f") {
      return "foundation " + (Number(pile.slice(1)) + 1);
    }
    return pile;
  }

  // The thing that takes keyboard focus for a place on the table.
  function elementAt(pile, index) {
    return pile === "stock" || index < 0 ? slots[pile] : cards[state[pile][index]];
  }

  function settleCursor() {
    var list = state[cursor.pile];
    var first = cursor.pile.charAt(0) === "t" ? state.hidden[Number(cursor.pile.slice(1))] : list.length - 1;
    if (cursor.pile === "stock" || !list.length) {
      cursor.index = -1;
    } else if (cursor.index < first || cursor.index >= list.length) {
      cursor.index = list.length - 1;
    }
  }

  function render() {
    var hadFocus = table.contains(document.activeElement);
    arrange();
    PILES.forEach(function (pile) {
      var slot = slots[pile];
      var at = slotPoint(pile);
      var count = state[pile].length;
      position(slot, at.x, at.y);
      slot.textContent = pile.charAt(0) === "f" ? "A" : pile.charAt(0) === "t" ? "K" :
        pile === "stock" && !count && state.waste.length ? "↻" : "";
      slot.classList.toggle("full", pile === "stock" && count > 0);
      slot.tabIndex = -1;
      slot.setAttribute("aria-label", pile === "stock" ?
        (count ? "Draw, " + count + (count === 1 ? " card" : " cards") + " in stock" : "Turn the waste back over") :
        "Empty " + pileName(pile));
      // A covered slot is nothing to a screen reader.
      slot.setAttribute("aria-hidden", pile !== "stock" && count ? "true" : "false");
    });
    cards.forEach(function (el, card) {
      var at = places[card];
      var moved = el.dataset.pile !== at.pile;
      el.dataset.pile = at.pile;
      el.dataset.index = at.index;
      position(el, at.x, at.y);
      window.clearTimeout(el.settle);
      if (moved && !el.classList.contains("instant")) {
        // Ride above everything until it has landed.
        el.style.zIndex = 200 + at.z;
        el.settle = window.setTimeout(function () { el.style.zIndex = at.z; }, 180);
      } else {
        el.style.zIndex = at.z;
      }
      el.classList.toggle("down", at.down);
      el.classList.toggle("selected", Boolean(selected) && selected.pile === at.pile && at.index >= selected.index);
      el.classList.remove("dragging");
      var above = state[at.pile][at.index + 1];
      el.classList.toggle("buried", above !== undefined &&
        places[above].x === at.x && places[above].y === at.y);
      var next = state[at.pile][at.index + 2];
      el.classList.toggle("sunk", next !== undefined &&
        places[next].x === at.x && places[next].y === at.y);
      el.tabIndex = -1;
      var hidden = at.down || (at.pile === "waste" && at.index < state.waste.length - 1);
      el.setAttribute("aria-hidden", hidden ? "true" : "false");
      el.setAttribute("aria-label", at.down ? "Face-down card" : logic.name(card) + ", " + pileName(at.pile));
    });
    settleCursor();
    var target = elementAt(cursor.pile, cursor.index);
    target.tabIndex = 0;
    if (hadFocus) {
      target.focus({ preventScroll: true });
    }
    undoButton.setAttribute("aria-disabled", history.length && !over && !finishing ? "false" : "true");
    plan = over || finishing ? null : logic.finishPlan(state);
    finishButton.hidden = !plan;
    // Auto-finish takes its place when the rest is a formality.
    hintButton.hidden = Boolean(plan);
    hintButton.setAttribute("aria-disabled", over || finishing ? "true" : "false");
    showHint();
    showNumbers();
  }

  // Marks the suggested cards and the place they should go.
  function showHint() {
    var lit = [];
    if (hinted && hinted.from === "stock") {
      lit.push(slots.stock);
    } else if (hinted) {
      var target = state[hinted.to];
      state[hinted.from].slice(hinted.index).forEach(function (card) { lit.push(cards[card]); });
      lit.push(target.length ? cards[target[target.length - 1]] : slots[hinted.to]);
    }
    cards.concat(PILES.map(function (pile) { return slots[pile]; })).forEach(function (el) {
      el.classList.toggle("hinted", lit.indexOf(el) !== -1);
    });
  }

  function hint() {
    if (over || finishing || plan) {
      return;
    }
    calm();
    selected = null;
    hinted = logic.hint(state);
    render();
    if (!hinted) {
      say(STUCK);
    } else if (hinted.from === "stock") {
      say(state.stock.length ? "Try drawing from the stock" : "Turn the waste back over");
    } else {
      var target = state[hinted.to];
      say("Move the " + logic.name(state[hinted.from][hinted.index]) + " to " +
        (target.length ? "the " + logic.name(target[target.length - 1]) : pileName(hinted.to)));
    }
  }

  // Says so once nothing can help, rather than leaving the player turning cards.
  function report(message) {
    var stuck = !logic.hint(state);
    say(stuck ? STUCK : message);
    status.classList.toggle("stuck", stuck);
  }

  function calm() {
    window.clearTimeout(asking);
    asking = 0;
    restart.classList.remove("asking");
    restart.textContent = "New game";
  }

  function say(message) {
    status.classList.remove("stuck");
    status.textContent = message.charAt(0).toUpperCase() + message.slice(1);
    status.classList.toggle("finished", over);
  }

  function stopEffects() {
    window.clearInterval(finishing);
    window.cancelAnimationFrame(frame);
    finishing = 0;
    frame = 0;
  }

  function chosenDraw() {
    return Number(document.querySelector('input[name="draw"]:checked').value);
  }

  // Clears the table of whatever was going on and lays out a game.
  function show(game, message) {
    stopEffects();
    calm();
    state = game.state;
    history = game.history;
    moves = game.moves;
    seconds = game.seconds;
    started = game.started;
    since = started && !document.hidden ? Date.now() : 0;
    over = false;
    selected = null;
    hinted = null;
    drag = null;
    cursor = { pile: "stock", index: -1 };
    result.hidden = true;
    say(message);
    measure();
    // Deal out from the stock.
    cards.forEach(function (el) {
      el.classList.add("instant");
      el.dataset.pile = "stock";
      position(el, 0, 0);
    });
    void table.offsetWidth;
    cards.forEach(function (el) { el.classList.remove("instant"); });
    render();
    persist();
  }

  function newGame() {
    show({ state: logic.deal(chosenDraw()), history: [], moves: 0, seconds: 0, started: false },
      "Tap a card to move it, or drag it.");
  }

  // Picks up the saved game for the chosen deal, or deals one.
  function resume() {
    persist();
    var draw = chosenDraw();
    var saved = logic.restore(kept[draw] || read(GAME_KEY + draw));
    if (saved && saved.state.draw === draw) {
      show(saved, saved.started ? "Welcome back." : "Tap a card to move it, or drag it.");
      if (!logic.hint(state)) {
        report("");
      }
    } else {
      newGame();
    }
  }

  function begin() {
    if (!started) {
      started = true;
      logic.startGame(stats[state.draw]);
      saveStats();
    }
    if (!since && !document.hidden) {
      since = Date.now();
    }
  }

  // Applies one change to the table, remembering how it was before.
  function change(apply, cue) {
    var before = { state: logic.clone(state), moves: moves };
    if (!apply()) {
      return false;
    }
    begin();
    calm();
    history.push(before);
    if (history.length > HISTORY) {
      history.shift();
    }
    moves += 1;
    selected = null;
    hinted = null;
    if (logic.won(state)) {
      win();
    } else {
      sound.play(cue || "place");
      render();
      persist();
    }
    return true;
  }

  function draw() {
    if (over || finishing) {
      return;
    }
    cursor = { pile: "stock", index: -1 };
    if (change(function () { return logic.drawStock(state); }, "draw_card")) {
      report(state.waste.length ? logic.name(state.waste[state.waste.length - 1]) + " turned up" : "Stock ready again");
    }
  }

  function moveTo(from, index, to) {
    var card = state[from][index];
    var done = change(function () { return logic.move(state, from, index, to); });
    if (done && !over) {
      report("Moved " + logic.name(card) + " to " + pileName(to));
    }
    return done;
  }

  function tap(pile, index) {
    if (over || finishing) {
      return;
    }
    selected = null;
    if (pile === "stock") {
      draw();
      return;
    }
    // In the waste only the top card is in play, wherever it is tapped.
    if (pile === "waste") {
      index = state.waste.length - 1;
    }
    if (!logic.movable(state, pile, index)) {
      render();
      return;
    }
    var to = logic.autoTarget(state, pile, index);
    if (to) {
      moveTo(pile, index, to);
    } else {
      sound.play("error");
      render();
      say("Nowhere to put the " + logic.name(state[pile][index]) + " yet");
    }
  }

  function pickOrPlace(pile, index) {
    if (over || finishing) {
      return;
    }
    if (pile === "stock") {
      draw();
    } else if (selected) {
      var from = selected;
      selected = null;
      if (from.pile === pile) {
        render();
        say("Put back");
      } else if (!moveTo(from.pile, from.index, pile)) {
        sound.play("error");
        render();
        say("That card cannot go there");
      }
    } else if (logic.movable(state, pile, index)) {
      selected = { pile: pile, index: index };
      render();
      say("Picked up " + logic.name(state[pile][index]));
    }
  }

  function undo() {
    if (!history.length || over || finishing) {
      return;
    }
    var before = history.pop();
    state = before.state;
    moves = before.moves;
    selected = null;
    hinted = null;
    calm();
    sound.play("place");
    render();
    persist();
    report("Undone");
  }

  function autoFinish() {
    if (!plan || over || finishing) {
      return;
    }
    var steps = plan.slice();
    begin();
    calm();
    selected = null;
    hinted = null;
    finishing = window.setInterval(function () {
      var step = steps.shift();
      if (step.from === "stock") {
        logic.drawStock(state);
      } else {
        logic.move(state, step.from, step.index, step.to);
      }
      moves += 1;
      if (logic.won(state)) {
        stopEffects();
        win();
      } else {
        sound.play("place");
        render();
        persist();
      }
    }, still.matches ? 30 : 110);
    render();
    say("Finishing");
  }

  function win() {
    seconds += since ? Date.now() - since : 0;
    since = 0;
    over = true;
    persist();
    var time = Math.floor(seconds / 1000);
    logic.winGame(stats[state.draw], time, moves);
    saveStats();
    render();
    say("You won");
    sound.play("win");
    document.getElementById("result-note").textContent = clockText(time) + " and " + moves + " moves";
    if (still.matches) {
      result.hidden = false;
      document.getElementById("again").focus({ preventScroll: true });
    } else {
      cascade();
    }
  }

  // Kings first, the cards leap off the foundations and bounce away.
  function cascade() {
    var queue = [];
    for (var i = 12; i >= 0; i -= 1) {
      for (var f = 0; f < 4; f += 1) {
        queue.push(state["f" + f][i]);
      }
    }
    var flying = [];
    var floor = parseFloat(table.style.height) - size.h;
    var right = size.width - size.w;
    var tick = 0;
    function step() {
      if (tick % 4 === 0 && queue.length) {
        var card = queue.shift();
        var el = cards[card];
        el.classList.add("instant");
        el.classList.remove("buried", "sunk");
        el.style.zIndex = 250 + tick / 4;
        flying.push({
          el: el, x: places[card].x, y: places[card].y, age: 0,
          dx: (Math.random() < 0.5 ? -1 : 1) * (1.5 + Math.random() * 3), dy: -Math.random() * 4
        });
      }
      tick += 1;
      flying.forEach(function (one) {
        if (one.age > 110) {
          return;
        }
        one.age += 1;
        one.dy += 0.6;
        one.x += one.dx;
        one.y += one.dy;
        if (one.x < 0 || one.x > right) {
          one.dx = -one.dx;
          one.x = Math.max(0, Math.min(right, one.x));
        }
        if (one.y > floor) {
          one.y = floor;
          one.dy *= -0.75;
        }
        position(one.el, one.x, one.y);
      });
      if (queue.length || flying.some(function (one) { return one.age <= 110; })) {
        frame = window.requestAnimationFrame(step);
      } else {
        land();
      }
    }
    frame = window.requestAnimationFrame(step);
  }

  // Ends the celebration: cards go home and the result appears.
  function land() {
    stopEffects();
    cards.forEach(function (el) { el.classList.remove("instant"); });
    render();
    result.hidden = false;
    document.getElementById("again").focus({ preventScroll: true });
  }

  function placeOf(node) {
    var el = node && node.closest && node.closest("[data-pile]");
    return el ? { el: el, pile: el.dataset.pile, index: Number(el.dataset.index) } : null;
  }

  function dragTarget(x, y) {
    var best = null;
    var most = 0;
    PILES.forEach(function (to) {
      if (!logic.canMove(state, drag.pile, drag.index, to)) {
        return;
      }
      var list = state[to];
      var at = list.length ? places[list[list.length - 1]] : slotPoint(to);
      var area = Math.max(0, size.w - Math.abs(at.x - x)) * Math.max(0, size.h - Math.abs(at.y - y));
      if (area > most) {
        most = area;
        best = to;
      }
    });
    return best;
  }

  table.addEventListener("pointerdown", function (event) {
    if (frame) {
      land();
      return;
    }
    var at = placeOf(event.target);
    // A card still in flight must not swallow a quick second tap on the stock.
    var stock = slots.stock.getBoundingClientRect();
    if (event.clientX >= stock.left && event.clientX <= stock.right &&
        event.clientY >= stock.top && event.clientY <= stock.bottom) {
      at = { el: slots.stock, pile: "stock", index: -1 };
    }
    if (!at || drag || !event.isPrimary || event.button > 0 || over || finishing) {
      return;
    }
    var index = at.pile === "waste" && at.index >= 0 ? state.waste.length - 1 : at.index;
    drag = {
      id: event.pointerId, pile: at.pile, index: index, tapped: at,
      x: event.clientX, y: event.clientY, dx: 0, dy: 0, moving: false,
      cards: logic.movable(state, at.pile, index)
    };
    table.setPointerCapture(event.pointerId);
  });

  table.addEventListener("pointermove", function (event) {
    if (!drag || event.pointerId !== drag.id) {
      return;
    }
    drag.dx = event.clientX - drag.x;
    drag.dy = event.clientY - drag.y;
    if (!drag.moving && Math.abs(drag.dx) + Math.abs(drag.dy) < 8) {
      return;
    }
    drag.moving = true;
    if (hinted) {
      hinted = null;
      showHint();
    }
    if (!drag.cards) {
      return;
    }
    drag.cards.forEach(function (card, i) {
      var el = cards[card];
      el.classList.add("dragging");
      el.style.zIndex = 300 + i;
      position(el, places[card].x + drag.dx, places[card].y + drag.dy);
    });
  });

  function release(event) {
    if (!drag || event.pointerId !== drag.id) {
      return;
    }
    var held = drag;
    var cancelled = event.type !== "pointerup";
    if (!held.moving && !cancelled) {
      drag = null;
      cursor = { pile: held.pile, index: held.index };
      tap(held.pile, held.index);
      return;
    }
    var to = null;
    if (!cancelled && held.cards) {
      var from = places[held.cards[0]];
      to = dragTarget(from.x + held.dx, from.y + held.dy);
    }
    drag = null;
    if (!to || !moveTo(held.pile, held.index, to)) {
      render();
    }
  }

  table.addEventListener("pointerup", release);
  table.addEventListener("pointercancel", release);
  table.addEventListener("contextmenu", function (event) { event.preventDefault(); });

  // Pointers are handled above; this is for assistive technology.
  table.addEventListener("click", function (event) {
    var at = placeOf(event.target);
    if (at && event.detail === 0) {
      cursor = { pile: at.pile, index: at.index };
      if (selected) {
        pickOrPlace(at.pile, at.index);
      } else {
        tap(at.pile, at.index);
      }
    }
  });

  function focusOn(pile, index) {
    elementAt(cursor.pile, cursor.index).tabIndex = -1;
    cursor = { pile: pile, index: index === undefined ? state[pile].length - 1 : index };
    settleCursor();
    var el = elementAt(cursor.pile, cursor.index);
    el.tabIndex = 0;
    el.focus();
  }

  table.addEventListener("keydown", function (event) {
    var at = placeOf(event.target);
    if (!at) {
      return;
    }
    cursor = { pile: at.pile, index: at.index };
    var column = at.pile.charAt(0) === "t";
    var n = PILES.indexOf(at.pile);
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      if (event.repeat) {
        return;
      }
      if (event.key === " " || selected) {
        pickOrPlace(at.pile, at.index);
      } else {
        tap(at.pile, at.index);
      }
    } else if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
      event.preventDefault();
      var step = event.key === "ArrowLeft" ? -1 : 1;
      focusOn(PILES[(n + step + PILES.length) % PILES.length]);
    } else if (event.key === "ArrowUp" || event.key === "ArrowDown") {
      event.preventDefault();
      var up = event.key === "ArrowUp";
      if (column) {
        var first = state.hidden[Number(at.pile.slice(1))];
        if (up && at.index > first) {
          focusOn(at.pile, at.index - 1);
        } else if (up) {
          var above = Number(at.pile.slice(1));
          focusOn(above > 2 ? "f" + (above - 3) : above ? "waste" : "stock");
        } else if (at.index < state[at.pile].length - 1) {
          focusOn(at.pile, at.index + 1);
        }
      } else if (!up) {
        focusOn("t" + (at.pile === "stock" ? 0 : at.pile === "waste" ? 1 : Number(at.pile.slice(1)) + 3));
      }
    }
  });
  // Space would otherwise click the button again as it comes up.
  table.addEventListener("keyup", function (event) {
    if (event.key === " ") {
      event.preventDefault();
    }
  });

  document.addEventListener("keydown", function (event) {
    var key = event.key.toLowerCase();
    if (event.altKey || event.repeat) {
      return;
    }
    if (key === "u" || (key === "z" && (event.ctrlKey || event.metaKey))) {
      event.preventDefault();
      undo();
    } else if (key === "d" && !event.ctrlKey && !event.metaKey) {
      draw();
    } else if (key === "h" && !event.ctrlKey && !event.metaKey) {
      hint();
    } else if (key === "escape" && selected) {
      selected = null;
      render();
      say("Put back");
    }
  });

  // Throwing away a game part way through takes a second tap.
  restart.addEventListener("click", function () {
    if (asking || over || !started) {
      newGame();
      return;
    }
    restart.classList.add("asking");
    restart.textContent = "Start over?";
    say("Tap again to discard this game.");
    asking = window.setTimeout(function () {
      calm();
      say("");
    }, 3000);
  });
  hintButton.addEventListener("click", hint);
  document.getElementById("again").addEventListener("click", function () {
    newGame();
    slots.stock.focus({ preventScroll: true });
  });
  document.getElementById("result-close").addEventListener("click", function () {
    result.hidden = true;
    document.getElementById("restart").focus({ preventScroll: true });
  });
  undoButton.addEventListener("click", undo);
  finishButton.addEventListener("click", autoFinish);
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
    stats = { 1: logic.emptyStats(), 3: logic.emptyStats() };
    // The game on the table still counts if it is won.
    if (started && !over) {
      logic.startGame(stats[state.draw]);
    }
    saveStats();
    showNumbers();
  });
  Array.prototype.forEach.call(document.querySelectorAll('input[name="draw"]'), function (input) {
    if (input.value === read(DRAW_KEY)) {
      input.checked = true;
    }
    input.addEventListener("change", function () {
      write(DRAW_KEY, input.value);
      resume();
    });
  });

  window.setInterval(function () {
    if (since) {
      document.getElementById("time").textContent = clockText(elapsed());
    }
  }, 250);
  // The clock stops while the page is out of sight.
  document.addEventListener("visibilitychange", function () {
    if (document.hidden) {
      seconds += since ? Date.now() - since : 0;
      since = 0;
      persist();
    } else if (started && !over) {
      since = Date.now();
    }
  });
  window.addEventListener("pagehide", persist);
  window.addEventListener("resize", function () {
    if (frame) {
      land();
    }
    drag = null;
    measure();
    render();
  });

  build();
  resume();
})();
