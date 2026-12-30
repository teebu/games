(function () {
  "use strict";

  var logic = window.Chess;
  var MODE_KEY = "chess.mode";
  var LEVEL_KEY = "chess.level";
  var RECORD_KEY = "chess.record";
  var SIDE_KEY = "chess.side";
  var GAME_KEY = "chess.game."; // followed by the offline mode
  var NAMES = { p: "pawn", n: "knight", b: "bishop", r: "rook", q: "queen", k: "king" };
  var SIDES = ["White", "Black"];
  var SVG = "http://www.w3.org/2000/svg";
  var WORTH = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };

  var boardElement = document.getElementById("board");
  var statusElement = document.getElementById("status");
  var restartButton = document.getElementById("restart");
  var undoButton = document.getElementById("undo");
  var sideSetting = document.getElementById("side");
  var sideInputs = Array.prototype.slice.call(document.querySelectorAll('input[name="side"]'));
  var trays = [document.getElementById("taken-top"), document.getElementById("taken-bottom")];
  var actions = restartButton.parentNode;
  var soundToggle = document.getElementById("sound-toggle");
  var reset = document.getElementById("score-reset");
  var recordElement = document.getElementById("record");
  var promotion = document.getElementById("promotion");
  var choices = document.getElementById("promotion-choices");
  var levelSetting = document.getElementById("difficulty");
  var modeInputs = Array.prototype.slice.call(document.querySelectorAll('input[name="mode"]'));
  var levelInputs = Array.prototype.slice.call(document.querySelectorAll('input[name="level"]'));
  var sound = window.GameSound.createSoundEngine(window);

  var state, over, moves, friend = null;
  var me = 0; // my side online
  var selected = -1;
  var last = null;
  var sent = false; // waiting for the server to echo my move
  var thinking = 0;
  var worker = null;
  var history = []; // { state, last, taken, move } for each move made
  var drag = null;
  var promoting = null; // the choices waiting on the picker
  var cursor = 52; // the square that Tab reaches, as seen on screen
  var squares = [];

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

  var record = {};
  try {
    record = JSON.parse(read(RECORD_KEY)) || {};
  } catch (error) {
    record = {};
  }

  function checkedValue(inputs) {
    return inputs.filter(function (input) { return input.checked; })[0].value;
  }

  function check(inputs, value) {
    inputs.forEach(function (input) {
      if (input.value === value) {
        input.checked = true;
      }
    });
  }

  function mode() {
    return checkedValue(modeInputs);
  }

  // The colour the person at this screen plays against the computer or a friend.
  function mySide() {
    if (mode() === "online") {
      return me;
    }
    return mode() === "computer" ? Number(checkedValue(sideInputs)) : 0;
  }

  function flipped() {
    return mySide() === 1;
  }

  // Screen place to board square, and back: the same turn of the board.
  function orient(index) {
    return flipped() ? 63 - index : index;
  }

  function squareName(square) {
    return "abcdefgh"[square & 7] + (8 - (square >> 3));
  }

  function mayMove() {
    if (over || promoting || sent) {
      return false;
    }
    if (mode() === "computer") {
      return state.turn === mySide();
    }
    if (mode() === "online") {
      return Boolean(friend && friend.connected()) && state.turn === me;
    }
    return true;
  }

  function targetsOf(from) {
    return moves.filter(function (m) { return m.from === from; });
  }

  function pieceElement(piece) {
    var svg = document.createElementNS(SVG, "svg");
    var use = document.createElementNS(SVG, "use");
    svg.setAttribute("class", "piece" + (piece === piece.toLowerCase() ? " black" : ""));
    svg.setAttribute("viewBox", "0 0 45 45");
    svg.setAttribute("aria-hidden", "true");
    use.setAttribute("href", "#piece-" + piece.toLowerCase());
    svg.appendChild(use);
    return svg;
  }

  function render(animate) {
    var open = selected >= 0 ? targetsOf(selected) : [];
    var checked = logic.inCheck(state) ? state.board.indexOf(state.turn ? "k" : "K") : -1;
    var movable = mayMove();
    squares.forEach(function (button, place) {
      var square = orient(place);
      var piece = state.board[square];
      var target = open.some(function (m) { return m.to === square; });
      var own = movable && targetsOf(square).length > 0;
      var classes = "square";
      if (((square >> 3) + square) & 1) {
        classes += " dark";
      }
      if (last && (square === last.from || square === last.to)) {
        classes += " last";
      }
      if (square === selected) {
        classes += " selected";
      }
      if (square === checked) {
        classes += " check";
      }
      if (target) {
        classes += piece === "." ? " target" : " target taken";
      }
      if (own) {
        classes += " own";
      }
      button.className = classes;
      button.textContent = "";
      if (piece !== ".") {
        var shape = pieceElement(piece);
        if (animate && last && square === last.to) {
          var sign = flipped() ? -1 : 1;
          shape.style.setProperty("--dx", sign * ((last.from & 7) - (square & 7)) * 100 + "%");
          shape.style.setProperty("--dy", sign * ((last.from >> 3) - (square >> 3)) * 100 + "%");
          shape.classList.add("slide");
        }
        button.appendChild(shape);
      }
      [["rank", place % 8 === 0, 8 - (square >> 3)],
        ["file", place > 55, "abcdefgh"[square & 7]]].forEach(function (label) {
        if (label[1]) {
          var span = document.createElement("span");
          span.className = label[0];
          span.setAttribute("aria-hidden", "true");
          span.textContent = label[2];
          button.appendChild(span);
        }
      });
      button.setAttribute("aria-label", squareName(square) + ", " +
        (piece === "." ? "empty" : SIDES[piece === piece.toLowerCase() ? 1 : 0] + " " +
          NAMES[piece.toLowerCase()]) +
        (square === selected ? ", selected" : "") + (target ? ", can move here" : "") +
        (square === checked ? ", in check" : ""));
    });
  }

  // What each side has lost, and who is ahead on material.
  function renderTaken() {
    var lead = 0;
    state.board.split("").forEach(function (piece) {
      if (piece !== ".") {
        lead += (piece === piece.toLowerCase() ? -1 : 1) * WORTH[piece.toLowerCase()];
      }
    });
    trays.forEach(function (tray, index) {
      // The top tray belongs to the player at the top: it holds what they took.
      var by = (index === 0) === flipped() ? 0 : 1;
      var lost = history.map(function (entry) { return entry.taken; }).filter(function (piece) {
        return piece && (piece === piece.toLowerCase() ? 0 : 1) === by;
      });
      lost.sort(function (a, b) { return WORTH[a.toLowerCase()] - WORTH[b.toLowerCase()]; });
      var ahead = by === 0 ? lead : -lead;
      tray.textContent = "";
      lost.forEach(function (piece) { tray.appendChild(pieceElement(piece)); });
      if (ahead > 0) {
        var span = document.createElement("span");
        span.textContent = "+" + ahead;
        tray.appendChild(span);
      }
      tray.setAttribute("aria-label", SIDES[by] + " has taken " + (lost.length
        ? lost.map(function (piece) { return NAMES[piece.toLowerCase()]; }).join(", ")
        : "nothing") + (ahead > 0 ? ", ahead by " + ahead : ""));
    });
  }

  function turnMessage() {
    var checked = logic.inCheck(state) ? "Check. " : "";
    if (mode() === "online") {
      if (!friend || !friend.connected()) {
        return "Play a friend online";
      }
      return checked + (state.turn === me ? "Your turn" : "Friend's turn") +
        " (" + SIDES[state.turn] + ")";
    }
    if (mode() === "computer") {
      return state.turn === mySide() ? checked + "Your turn" : checked + "Computer is thinking…";
    }
    return checked + SIDES[state.turn] + " to move";
  }

  function setStatus(text) {
    statusElement.textContent = text;
    statusElement.classList.toggle("finished", over);
  }

  function showRecord() {
    var level = checkedValue(levelInputs);
    var tally = record[level] || {};
    recordElement.hidden = mode() !== "computer";
    recordElement.textContent = "Won " + (tally.w || 0) + " · Drawn " + (tally.d || 0) +
      " · Lost " + (tally.l || 0);
    reset.setAttribute("aria-disabled", Object.keys(record).length ? "false" : "true");
  }

  // Online, neither player may wipe or rewind a game the other is still playing.
  function showButtons() {
    var online = mode() === "online";
    restartButton.hidden = online && !over;
    undoButton.hidden = online;
    // A finished game stays finished: it has already been counted.
    undoButton.disabled = over || history.length <= (mode() === "computer" ? mySide() : 0);
    actions.classList.toggle("over", Boolean(over));
  }

  function endDrag() {
    if (drag && drag.ghost) {
      drag.ghost.remove();
      squares[drag.place].classList.remove("lifted");
    }
    drag = null;
  }

  function closePicker() {
    promoting = null;
    promotion.hidden = true;
  }

  // `replayed` shows an ending reached on an earlier visit, already counted.
  function finish(winner, reason, replayed) {
    over = true;
    moves = [];
    selected = -1;
    closePicker();
    endDrag();
    var text, cue, kind;
    if (winner === null) {
      text = "Draw. " + reason;
      cue = "draw";
      kind = "d";
    } else if (mode() === "two-player") {
      text = reason + ". " + SIDES[winner] + " wins!";
      cue = "win";
    } else {
      var mine = winner === mySide();
      text = reason + ". " + (mine ? "You win!"
        : mode() === "online" ? "Your friend wins!" : "Computer wins!");
      cue = mine ? "win" : "lose";
      kind = mine ? "w" : "l";
    }
    if (!replayed) {
      if (mode() === "computer") {
        var level = checkedValue(levelInputs);
        record[level] = record[level] || {};
        record[level][kind] = (record[level][kind] || 0) + 1;
        write(RECORD_KEY, JSON.stringify(record));
      }
      sound.play(cue);
    }
    setStatus(text);
    showRecord();
    showButtons();
  }

  // The search runs in a Worker so the page stays live. Pages opened from a
  // file may not start one, and then it runs here.
  function search(position, level, done) {
    function here() {
      done(logic.choose(position, level));
    }
    if (worker === null) {
      try {
        worker = new window.Worker("logic.js");
      } catch (error) {
        worker = false;
      }
    }
    if (!worker) {
      here();
      return;
    }
    var id = thinking;
    worker.onmessage = function (event) {
      if (event.data.id === id) {
        done(event.data.move);
      }
    };
    worker.onerror = function () {
      worker = false;
      if (id === thinking) {
        here();
      }
    };
    worker.postMessage({ id: id, state: position, level: level });
  }

  // Drops any search in progress.
  function stopThinking() {
    thinking += 1;
    if (worker) {
      worker.terminate();
      worker = null;
    }
  }

  function think() {
    var ticket = ++thinking;
    var started = Date.now();
    // Long enough for the player's own move to be drawn first.
    window.setTimeout(function () {
      if (ticket !== thinking) {
        return;
      }
      search(state, checkedValue(levelInputs), function (move) {
        window.setTimeout(function () {
          if (ticket === thinking) {
            apply(move);
          }
        }, Math.max(0, 500 - (Date.now() - started)));
      });
    }, 220);
  }

  function computerToMove() {
    return mode() === "computer" && !over && state.turn !== mySide();
  }

  // Plays a move onto the history. False if it is not legal here.
  function advance(move) {
    var next = logic.play(state, move);
    if (!next) {
      return false;
    }
    var taken = state.board[move.to];
    if (taken === "." && move.to === state.ep && state.board[move.from].toLowerCase() === "p") {
      taken = state.turn ? "P" : "p";
    }
    history.push({
      state: state, last: last, taken: taken === "." ? "" : taken,
      move: { from: move.from, to: move.to, promotion: move.promotion }
    });
    state = next;
    last = move;
    return true;
  }

  function save() {
    if (mode() !== "online") {
      write(GAME_KEY + mode(), JSON.stringify(history.map(function (entry) { return entry.move; })));
    }
  }

  // Makes a move for whoever is on turn.
  function apply(move) {
    if (!advance(move)) {
      return;
    }
    var capture = Boolean(history[history.length - 1].taken);
    save();
    sent = false;
    selected = -1;
    moves = logic.legalMoves(state);
    renderTaken();
    var ended = logic.result(state);
    if (ended) {
      finish(ended.winner, ended.reason);
      render(true);
      return;
    }
    sound.play(logic.inCheck(state) ? "check" : capture ? "capture" : "move");
    setStatus(turnMessage());
    showButtons();
    render(true);
    if (computerToMove()) {
      think();
    }
  }

  // Takes back the last move, or against the computer your last move and its reply.
  function undo() {
    if (undoButton.disabled || mode() === "online") {
      return;
    }
    stopThinking();
    endDrag();
    closePicker();
    var entry;
    do {
      entry = history.pop();
      state = entry.state;
      last = entry.last;
    } while (mode() === "computer" && state.turn !== mySide() && history.length);
    selected = -1;
    moves = logic.legalMoves(state);
    save();
    renderTaken();
    setStatus(turnMessage());
    showButtons();
    render();
    sound.play("move");
  }

  // The player's choice. Online, it appears when the server sends it back.
  function submit(move) {
    selected = -1;
    if (mode() === "online") {
      sent = true;
      friend.send({ type: "move", move: move });
      render();
    } else {
      apply(move);
    }
  }

  function openPicker(options) {
    promoting = options;
    choices.textContent = "";
    options.forEach(function (move) {
      var button = document.createElement("button");
      button.type = "button";
      button.setAttribute("aria-label", NAMES[move.promotion]);
      button.appendChild(pieceElement(state.turn ? move.promotion : move.promotion.toUpperCase()));
      button.addEventListener("click", function () {
        closePicker();
        submit(move);
        focusSquare(orient(move.to));
      });
      choices.appendChild(button);
    });
    promotion.hidden = false;
    render();
    choices.firstChild.focus();
  }

  function cancelPicker() {
    var from = promoting[0].from;
    closePicker();
    selected = -1;
    render();
    focusSquare(orient(from));
  }

  // Moves the selected piece there if it can.
  function moveTo(square) {
    var options = targetsOf(selected).filter(function (m) { return m.to === square; });
    if (!options.length) {
      return false;
    }
    if (options.length > 1) {
      openPicker(options);
    } else {
      submit(options[0]);
    }
    return true;
  }

  function act(square) {
    if (!mayMove()) {
      return;
    }
    if (selected >= 0 && moveTo(square)) {
      return;
    }
    selected = square !== selected && targetsOf(square).length ? square : -1;
    render();
  }

  function focusSquare(place) {
    squares[cursor].tabIndex = -1;
    cursor = place;
    squares[cursor].tabIndex = 0;
    squares[cursor].focus({ preventScroll: true });
  }

  function placeAt(x, y) {
    var node = document.elementFromPoint(x, y);
    var button = node && node.closest(".square");
    return button ? squares.indexOf(button) : -1;
  }

  boardElement.addEventListener("pointerdown", function (event) {
    var button = event.target.closest(".square");
    if (!button || event.button > 0 || !event.isPrimary || !mayMove()) {
      return;
    }
    endDrag();
    var place = squares.indexOf(button);
    var square = orient(place);
    var own = targetsOf(square).length > 0;
    drag = {
      id: event.pointerId, place: place, x: event.clientX, y: event.clientY,
      own: own, again: square === selected, ghost: null
    };
    boardElement.setPointerCapture(event.pointerId);
    if (own) {
      selected = square;
      render();
    }
  });

  boardElement.addEventListener("pointermove", function (event) {
    if (!drag || event.pointerId !== drag.id || !drag.own) {
      return;
    }
    if (!drag.ghost) {
      if (Math.abs(event.clientX - drag.x) + Math.abs(event.clientY - drag.y) < 8) {
        return;
      }
      var piece = squares[drag.place].querySelector(".piece");
      var size = squares[drag.place].getBoundingClientRect().width;
      drag.ghost = piece.cloneNode(true);
      drag.ghost.classList.remove("slide");
      drag.ghost.classList.add("ghost");
      drag.ghost.style.width = drag.ghost.style.height = size + "px";
      document.body.appendChild(drag.ghost);
      squares[drag.place].classList.add("lifted");
    }
    drag.ghost.style.left = event.clientX + "px";
    drag.ghost.style.top = event.clientY + "px";
  });

  boardElement.addEventListener("pointerup", function (event) {
    if (!drag || event.pointerId !== drag.id) {
      return;
    }
    var held = drag;
    var place = placeAt(event.clientX, event.clientY);
    endDrag();
    if (place < 0 || !mayMove()) {
      return;
    }
    if (place !== held.place) {
      // Dragged onto another square; a piece dropped nowhere stays selected.
      if (held.ghost) {
        moveTo(orient(place));
      }
      return;
    }
    if (held.own) {
      if (held.again && !held.ghost) {
        selected = -1;
        render();
      }
    } else {
      act(orient(place));
    }
    if (!promoting) {
      focusSquare(place);
    }
  });
  boardElement.addEventListener("pointercancel", endDrag);
  boardElement.addEventListener("contextmenu", function (event) {
    event.preventDefault();
  });

  // Pointers are handled above; a click with no detail is the keyboard.
  boardElement.addEventListener("click", function (event) {
    var button = event.target.closest(".square");
    if (button && event.detail === 0) {
      act(orient(squares.indexOf(button)));
      if (!promoting) {
        focusSquare(squares.indexOf(button));
      }
    }
  });

  boardElement.addEventListener("keydown", function (event) {
    var from = squares.indexOf(event.target.closest(".square"));
    if (from < 0) {
      return;
    }
    if (event.key === "Escape" && selected >= 0) {
      selected = -1;
      render();
      return;
    }
    var steps = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -8, ArrowDown: 8 };
    var step = steps[event.key];
    if (!step) {
      return;
    }
    event.preventDefault();
    var to = from + step;
    if (to < 0 || to > 63 || (Math.abs(step) === 1 && (to >> 3) !== (from >> 3))) {
      return;
    }
    focusSquare(to);
  });

  document.getElementById("promotion-cancel").addEventListener("click", cancelPicker);
  promotion.addEventListener("keydown", function (event) {
    if (event.key === "Escape") {
      cancelPicker();
      return;
    }
    if (event.key !== "Tab") {
      return;
    }
    // Keep Tab inside the picker.
    var buttons = promotion.querySelectorAll("button");
    var edge = event.shiftKey ? buttons[0] : buttons[buttons.length - 1];
    if (document.activeElement === edge) {
      event.preventDefault();
      buttons[event.shiftKey ? buttons.length - 1 : 0].focus();
    }
  });

  // Sets the board up, going on from the saved game of this mode if there is one.
  function open() {
    stopThinking();
    endDrag();
    closePicker();
    state = logic.newGame();
    history = [];
    over = false;
    sent = false;
    selected = -1;
    last = null;
    if (mode() !== "online") {
      try {
        JSON.parse(read(GAME_KEY + mode()) || "[]").every(advance);
      } catch (error) {
        // A damaged save: keep whatever replayed.
      }
    }
    moves = logic.legalMoves(state);
    squares[cursor].tabIndex = -1;
    cursor = 52;
    squares[cursor].tabIndex = 0;
    levelSetting.hidden = sideSetting.hidden = mode() !== "computer";
    renderTaken();
    var ended = logic.result(state);
    if (ended) {
      finish(ended.winner, ended.reason, true);
    } else {
      setStatus(turnMessage());
      showRecord();
      showButtons();
    }
    render();
    if (computerToMove()) {
      think();
    }
  }

  function newGame() {
    if (mode() !== "online") {
      write(GAME_KEY + mode(), "[]");
    }
    open();
  }

  for (var i = 0; i < 64; i += 1) {
    var button = document.createElement("button");
    button.type = "button";
    button.tabIndex = -1;
    boardElement.appendChild(button);
    squares.push(button);
  }

  restartButton.addEventListener("click", function () {
    if (mode() === "online" && friend) {
      friend.send({ type: "restart" });
    }
    newGame();
  });
  undoButton.addEventListener("click", undo);
  sideInputs.forEach(function (input) {
    input.addEventListener("change", function () {
      write(SIDE_KEY, input.value);
      newGame();
    });
  });
  soundToggle.addEventListener("click", function () {
    var muted = !sound.isMuted();
    sound.setMuted(muted);
    soundToggle.setAttribute("aria-checked", muted ? "false" : "true");
  });
  reset.addEventListener("click", function () {
    record = {};
    write(RECORD_KEY, "{}");
    showRecord();
  });
  modeInputs.forEach(function (input) {
    input.addEventListener("change", function () {
      // A reload cannot resume an online game, so that choice is not saved.
      if (mode() !== "online") {
        write(MODE_KEY, mode());
      }
      if (friend) {
        friend.stop();
      }
      open();
      if (mode() === "online" && friend) {
        friend.start();
      }
    });
  });
  levelInputs.forEach(function (input) {
    input.addEventListener("change", function () {
      write(LEVEL_KEY, input.value);
      newGame();
    });
  });

  check(modeInputs, read(MODE_KEY));
  check(levelInputs, read(LEVEL_KEY));
  check(sideInputs, read(SIDE_KEY));
  open();

  if (window.Friend) {
    friend = window.Friend({
      game: "chess",
      onCancel: function () {
        // Back to whichever offline mode was last chosen.
        check(modeInputs, read(MODE_KEY) || "two-player");
        friend.stop();
        open();
      },
      onConnect: function (host) {
        me = host ? 0 : 1;
        newGame();
      },
      onData: function (message) {
        if (message.type === "move") {
          apply(message.move);
        } else if (message.type === "forfeit" && !over) {
          finish(message.won ? me : 1 - me, "Time ran out");
          render();
        } else if (message.type === "restart" && over) {
          newGame();
        }
      },
      onLeave: function () {
        open();
      }
    });
    if (window.Friend.invited()) {
      check(modeInputs, "online");
      open();
      friend.start();
    }
  }
})();
