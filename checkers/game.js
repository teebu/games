(function () {
  "use strict";

  var logic = window.Checkers;
  var MODE_KEY = "checkers.mode";
  var LEVEL_KEY = "checkers.level";
  var SCORE_KEY = "checkers.score";
  var SIDE_KEY = "checkers.side";
  var GAME_KEY = "checkers.game."; // followed by the offline mode
  var NAMES = ["Black", "Red"];
  var HOP_MS = 190;
  var SPRING = "cubic-bezier(0.32, 0.72, 0, 1)";

  var main = document.querySelector("main");
  var squaresElement = document.getElementById("squares");
  var piecesElement = document.getElementById("pieces");
  var status = document.getElementById("status");
  var restartButton = document.getElementById("restart");
  var undoButton = document.getElementById("undo");
  var sideSetting = document.getElementById("side");
  var sideInputs = Array.prototype.slice.call(document.querySelectorAll('input[name="side"]'));
  var soundToggle = document.getElementById("sound-toggle");
  var reset = document.getElementById("score-reset");
  var levelSetting = document.getElementById("difficulty");
  var modeInputs = Array.prototype.slice.call(document.querySelectorAll('input[name="mode"]'));
  var levelInputs = Array.prototype.slice.call(document.querySelectorAll('input[name="level"]'));
  var sound = window.GameSound.createSoundEngine(window);
  sound.preload(["checker", "jump", "crown"]);

  var state, over, moves;
  var path = []; // squares chosen so far in the move being made
  var last = [];
  var pending = false; // sent online, waiting for the server to echo it
  var thinking = 0;
  var worker = null;
  var history = []; // { state, last, move } for each move made
  var drag = null;
  var dragged = false; // a drag is not also a tap
  var pieces = {}; // square -> element
  var cells = []; // square -> element
  var flipped = false;
  var friend = null;
  var me = 0;
  var friendScore = [0, 0, 0];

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

  // [player 0 wins, player 1 wins, draws]; against the computer it is
  // [your wins, its wins, draws], whichever side you play.
  var scores = { "two-player": [0, 0, 0], computer: [0, 0, 0] };
  try {
    var saved = JSON.parse(read(SCORE_KEY));
    Object.keys(scores).forEach(function (key) {
      if (saved && Array.isArray(saved[key])) {
        scores[key] = [0, 1, 2].map(function (i) { return Number(saved[key][i]) || 0; });
      }
    });
  } catch (error) {
    // Start again.
  }

  function checked(inputs) {
    return inputs.filter(function (input) { return input.checked; })[0].value;
  }

  function mode() {
    return checked(modeInputs);
  }

  function score() {
    return mode() === "online" ? friendScore : scores[mode()];
  }

  // Where in the score a side's wins are counted.
  function slot(side) {
    return mode() === "computer" ? Number(side !== mySide()) : side;
  }

  // The side the person at this screen plays against the computer or a friend.
  function mySide() {
    if (mode() === "online") {
      return me;
    }
    return mode() === "computer" ? Number(checked(sideInputs)) : 0;
  }

  function humanTurn() {
    if (over || pending) {
      return false;
    }
    if (mode() === "online") {
      return Boolean(friend && friend.connected()) && state.turn === me;
    }
    return mode() !== "computer" || state.turn === mySide();
  }

  function sideName(side) {
    if (mode() === "computer") {
      return side === mySide() ? "You" : "Computer";
    }
    if (mode() === "online") {
      return side === me ? "You" : "Friend";
    }
    return NAMES[side];
  }

  function turnMessage() {
    if (mode() === "online" && !(friend && friend.connected())) {
      return "Play a friend online";
    }
    var forced = moves.length && taken(moves[0].path).length;
    if (humanTurn()) {
      if (path.length > 1) {
        return "Keep jumping";
      }
      var whose = mode() === "two-player" ? NAMES[state.turn] + "’s turn" : "Your turn";
      return forced ? whose + ". You must jump" : whose;
    }
    return mode() === "computer" ? "Computer is thinking…" : "Friend’s turn";
  }

  function taken(squares) {
    var found = [];
    for (var i = 1; i < squares.length; i += 1) {
      if (Math.abs(Math.floor(squares[i] / 8) - Math.floor(squares[i - 1] / 8)) === 2) {
        found.push((squares[i] + squares[i - 1]) / 2);
      }
    }
    return found;
  }

  // Legal moves that begin with the squares chosen so far.
  function matching(prefix) {
    return moves.filter(function (move) {
      return prefix.every(function (square, i) { return move.path[i] === square; });
    });
  }

  /* ---- Drawing ---- */

  function column(square) {
    return (flipped ? 63 - square : square) % 8;
  }

  function row(square) {
    return Math.floor((flipped ? 63 - square : square) / 8);
  }

  function translate(square) {
    return "translate(" + column(square) * 100 + "%, " + row(square) * 100 + "%)";
  }

  function buildSquares() {
    squaresElement.textContent = "";
    cells = [];
    for (var at = 0; at < 64; at += 1) {
      var square = flipped ? 63 - at : at;
      var dark = (Math.floor(at / 8) + at % 8) % 2 === 1;
      var cell = document.createElement(dark ? "button" : "span");
      cell.className = "square";
      if (dark) {
        cell.type = "button";
        cell.dataset.square = square;
        cell.tabIndex = at === 40 ? 0 : -1;
        cells[square] = cell;
      }
      squaresElement.appendChild(cell);
    }
  }

  function placePieces() {
    piecesElement.textContent = "";
    pieces = {};
    state.board.split("").forEach(function (letter, square) {
      if (letter === ".") {
        return;
      }
      var piece = document.createElement("div");
      piece.className = "piece" + (letter === letter.toUpperCase() ? " king" : "");
      piece.dataset.owner = letter.toLowerCase() === "a" ? 0 : 1;
      var disc = document.createElement("div");
      disc.className = "disc";
      piece.appendChild(disc);
      piece.style.transform = translate(square);
      piecesElement.appendChild(piece);
      pieces[square] = piece;
    });
  }

  function animated() {
    return Boolean(piecesElement.animate) &&
      !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  }

  // Slides a piece through the squares of `squares`, one hop at a time.
  function slide(piece, squares) {
    piece.style.transform = translate(squares[squares.length - 1]);
    if (animated() && squares.length > 1) {
      piece.animate(squares.map(function (square) { return { transform: translate(square) }; }),
        { duration: HOP_MS * (squares.length - 1), easing: SPRING });
    }
  }

  function render() {
    var from = path[0];
    var here = path[path.length - 1];
    var possible = humanTurn() ? moves : [];
    var forced = possible.length && taken(possible[0].path).length;
    var movable = possible.map(function (m) { return m.path[0]; });
    var targets = path.length ? matching(path).map(function (m) { return m.path[path.length]; }) : [];
    var jumped = taken(path);

    cells.forEach(function (cell, square) {
      var letter = state.board[square];
      var shown = letter;
      if (path.length > 1) {
        shown = square === here ? state.board[from]
          : square === from || jumped.indexOf(square) !== -1 ? "." : letter;
      }
      var what = shown === "." ? "empty"
        : NAMES[shown.toLowerCase() === "a" ? 0 : 1] + (shown === shown.toUpperCase() ? " king" : " piece");
      var isTarget = targets.indexOf(square) !== -1;
      cell.classList.toggle("selected", square === here);
      cell.classList.toggle("target", isTarget);
      cell.classList.toggle("last", last.indexOf(square) !== -1);
      cell.setAttribute("aria-label", "Row " + (row(square) + 1) + ", column " +
        (column(square) + 1) + ", " + what +
        (square === here ? ", selected" : "") + (isTarget ? ", can move here" : ""));
      cell.setAttribute("aria-pressed", square === here ? "true" : "false");
    });

    Object.keys(pieces).forEach(function (key) {
      var square = Number(key);
      var piece = pieces[square];
      piece.classList.toggle("lifted", square === from);
      piece.classList.toggle("taken", jumped.indexOf(square) !== -1);
      piece.classList.toggle("must", Boolean(forced) && !path.length && movable.indexOf(square) !== -1);
    });

    var counts = score();
    [0, 1].forEach(function (side) {
      document.getElementById("score-" + side).textContent = counts[slot(side)];
      document.getElementById("name-" + side).textContent = sideName(side);
      document.getElementById("side-" + side).classList.toggle("turn", !over && state.turn === side);
    });
    document.getElementById("score-draws").textContent = counts[2];
    reset.setAttribute("aria-disabled",
      counts.some(function (n) { return n > 0; }) ? "false" : "true");

    main.classList.toggle("over", Boolean(over));
    var online = mode() === "online";
    restartButton.hidden = online && !over;
    undoButton.hidden = online;
    // A finished game stays finished: it has already been counted.
    undoButton.disabled = Boolean(over) || history.length <= (mode() === "computer" ? mySide() : 0);
    status.classList.toggle("finished", Boolean(over));
    status.textContent = over ? over.message : turnMessage();
  }

  /* ---- Playing ---- */

  // `replayed` shows an ending reached on an earlier visit, already counted.
  function finish(winner, reason, replayed) {
    var message, cue;
    if (winner === null) {
      message = "Draw. " + reason;
      cue = "draw";
    } else if (mode() === "two-player") {
      message = NAMES[winner] + " wins!";
      cue = "win";
    } else {
      var mine = winner === mySide();
      message = mine ? "You win!" : mode() === "online" ? "Your friend wins" : "Computer wins";
      cue = mine ? "win" : "lose";
    }
    over = { message: message };
    path = [];
    if (replayed) {
      return;
    }
    score()[winner === null ? 2 : slot(winner)] += 1;
    if (mode() !== "online") {
      write(SCORE_KEY, JSON.stringify(scores));
    }
    sound.play(cue);
  }

  // `shown` is how many squares of the path are already on screen.
  function apply(move, shown) {
    var next = logic.play(state, move);
    if (!next) {
      return false;
    }
    var squares = move.path.slice();
    var from = squares[0];
    var to = squares[squares.length - 1];
    var jumped = taken(squares);
    var piece = pieces[from];
    delete pieces[from];
    jumped.forEach(function (square) {
      var gone = pieces[square];
      delete pieces[square];
      if (!animated()) {
        gone.remove();
        return;
      }
      gone.classList.remove("taken");
      gone.animate([{ opacity: 1 }, { opacity: 0 }],
        { duration: HOP_MS, delay: HOP_MS * Math.max(0, squares.length - Math.max(shown, 1) - 1), fill: "forwards" })
        .onfinish = function () { gone.remove(); };
    });
    pieces[to] = piece;
    piece.classList.remove("lifted", "must");
    slide(piece, squares.slice(Math.max(0, shown - 1)));
    var crowned = next.board[to] === next.board[to].toUpperCase() &&
      state.board[from] !== state.board[from].toUpperCase();
    if (next.board[to] === next.board[to].toUpperCase()) {
      piece.classList.add("king");
    }

    history.push({ state: state, last: last, move: { path: move.path.slice() } });
    state = next;
    last = [from, to];
    save();
    path = [];
    pending = false;
    moves = logic.legalMoves(state);
    var end = logic.result(state);
    if (end) {
      var focused = squaresElement.contains(document.activeElement);
      finish(end.winner, end.reason);
      render();
      if (focused) {
        restartButton.focus({ preventScroll: true });
      }
    } else {
      sound.play(jumped.length ? "jump" : "checker", 1 + Math.max(0, jumped.length - 1) * 0.08);
      if (crowned) {
        sound.play("crown");
      }
      render();
      if (computerToMove()) {
        computerTurn();
      }
    }
    return true;
  }

  // Puts the piece being moved back where it started.
  function cancel() {
    if (path.length > 1) {
      var piece = pieces[path[0]];
      piece.style.transform = translate(path[0]);
    }
    path = [];
  }

  function save() {
    if (mode() !== "online") {
      write(GAME_KEY + mode(), JSON.stringify(history.map(function (entry) { return entry.move; })));
    }
  }

  function computerToMove() {
    return mode() === "computer" && !over && state.turn !== mySide();
  }

  function tap(square) {
    if (!humanTurn()) {
      return;
    }
    var nextPath = path.concat(square);
    var options = path.length ? matching(nextPath) : [];
    // The far end of a chain of jumps also works, when only one way leads there.
    var ending = path.length && !options.length ? matching(path).filter(function (m) {
      return m.path[m.path.length - 1] === square;
    }) : [];
    if (ending.length === 1) {
      if (mode() === "online") {
        slide(pieces[path[0]], ending[0].path.slice(path.length - 1));
        path = ending[0].path.slice();
        pending = true;
        friend.send({ type: "move", move: ending[0] });
        render();
      } else {
        apply(ending[0], path.length);
      }
      return;
    }
    if (options.length) {
      var whole = options.filter(function (m) { return m.path.length === nextPath.length; })[0];
      if (!whole) {
        slide(pieces[path[0]], [path[path.length - 1], square]);
        path = nextPath;
        sound.play("jump", 1 + Math.max(0, nextPath.length - 2) * 0.08);
        render();
      } else if (mode() === "online") {
        slide(pieces[path[0]], [path[path.length - 1], square]);
        path = nextPath;
        pending = true;
        friend.send({ type: "move", move: whole });
        render();
      } else {
        apply(whole, path.length);
      }
      return;
    }
    // Anything else lets go of the piece, then picks up the one tapped.
    var again = square === path[path.length - 1];
    var wasPiece = square === path[0];
    cancel();
    if (!again && !wasPiece && matching([square]).length) {
      path = [square];
    }
    render();
    var own = state.board[square] !== "." &&
      (state.board[square].toLowerCase() === "a" ? 0 : 1) === state.turn;
    if (!path.length && own && !again && !wasPiece) {
      status.textContent = taken(moves[0].path).length ? "You must jump with a ringed piece"
        : "That piece can’t move";
    }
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

  function computerTurn() {
    var ticket = ++thinking;
    var started = Date.now();
    // Long enough for the player's piece to arrive first.
    window.setTimeout(function () {
      if (ticket !== thinking) {
        return;
      }
      search(state, checked(levelInputs), function (move) {
        window.setTimeout(function () {
          if (ticket === thinking) {
            apply(move, 1);
          }
        }, Math.max(0, HOP_MS * 2 + 200 - (Date.now() - started)));
      });
    }, HOP_MS);
  }

  /* ---- Controls ---- */

  // Sets the board up, going on from the saved game of this mode if there is one.
  function open() {
    stopThinking();
    drag = null;
    state = logic.newGame();
    history = [];
    over = null;
    path = [];
    last = [];
    pending = false;
    if (mode() !== "online") {
      try {
        JSON.parse(read(GAME_KEY + mode()) || "[]").every(function (move) {
          var next = logic.play(state, move);
          if (next) {
            history.push({ state: state, last: last, move: { path: move.path.slice() } });
            last = [move.path[0], move.path[move.path.length - 1]];
            state = next;
          }
          return next;
        });
      } catch (error) {
        // A damaged save: keep whatever replayed.
      }
    }
    moves = logic.legalMoves(state);
    var flip = mySide() === 1;
    if (flip !== flipped || !cells.length) {
      flipped = flip;
      buildSquares();
    }
    placePieces();
    levelSetting.hidden = sideSetting.hidden = mode() !== "computer";
    var end = logic.result(state);
    if (end) {
      finish(end.winner, end.reason, true);
    }
    render();
    if (computerToMove()) {
      computerTurn();
    }
  }

  function restart() {
    if (mode() !== "online") {
      write(GAME_KEY + mode(), "[]");
    }
    open();
  }

  // Takes back the last move, or against the computer your last move and its reply.
  function undo() {
    if (undoButton.disabled || mode() === "online") {
      return;
    }
    stopThinking();
    var entry;
    do {
      entry = history.pop();
      state = entry.state;
      last = entry.last;
    } while (mode() === "computer" && state.turn !== mySide() && history.length);
    path = [];
    moves = logic.legalMoves(state);
    save();
    placePieces();
    render();
    sound.play("checker");
  }

  /* ---- Dragging ---- */

  function squareAt(x, y) {
    var node = document.elementFromPoint(x, y);
    var square = node && node.closest("button.square");
    return square ? Number(square.dataset.square) : -1;
  }

  squaresElement.addEventListener("pointerdown", function (event) {
    var square = event.target.dataset.square;
    dragged = false;
    if (square === undefined || event.button > 0 || !event.isPrimary || !humanTurn()) {
      return;
    }
    square = Number(square);
    // A piece is picked up where it stands, which mid-jump is not where it began.
    var held = path.length > 1 && square === path[path.length - 1];
    if (held || (path.length < 2 && matching([square]).length)) {
      drag = { id: event.pointerId, square: square, x: event.clientX, y: event.clientY, piece: null };
    }
  });

  squaresElement.addEventListener("pointermove", function (event) {
    if (!drag || event.pointerId !== drag.id) {
      return;
    }
    if (!drag.piece) {
      if (Math.abs(event.clientX - drag.x) + Math.abs(event.clientY - drag.y) < 8 || !humanTurn()) {
        return;
      }
      if (path.length < 2) {
        path = [drag.square];
        render();
      }
      drag.piece = pieces[path[0]];
      drag.piece.classList.add("dragging");
      squaresElement.setPointerCapture(event.pointerId);
    }
    var box = squaresElement.getBoundingClientRect();
    var size = box.width / 8;
    drag.piece.style.transform = "translate(" + (event.clientX - box.left - size / 2) + "px, " +
      (event.clientY - box.top - size * 0.8) + "px)";
  });

  function drop(event) {
    if (!drag || event.pointerId !== drag.id) {
      return;
    }
    var held = drag;
    drag = null;
    if (!held.piece) {
      return;
    }
    dragged = true;
    held.piece.classList.remove("dragging");
    held.piece.style.transform = translate(held.square);
    var to = event.type === "pointerup" && humanTurn() ? squareAt(event.clientX, event.clientY) : -1;
    var lands = to >= 0 && to !== held.square && matching(path).some(function (m) {
      return m.path[path.length] === to || m.path[m.path.length - 1] === to;
    });
    if (lands) {
      tap(to);
    }
  }

  squaresElement.addEventListener("pointerup", drop);
  squaresElement.addEventListener("pointercancel", drop);

  squaresElement.addEventListener("click", function (event) {
    var square = event.target.dataset.square;
    if (dragged && event.detail !== 0) {
      dragged = false;
      return;
    }
    if (square !== undefined) {
      tap(Number(square));
    }
  });

  squaresElement.addEventListener("keydown", function (event) {
    var square = event.target.dataset.square;
    if (square === undefined) {
      return;
    }
    if (event.key === "Escape" && path.length && !pending) {
      cancel();
      render();
      return;
    }
    var r = row(Number(square));
    var c = column(Number(square));
    if (event.key === "ArrowLeft") {
      c -= 2;
    } else if (event.key === "ArrowRight") {
      c += 2;
    } else if (event.key === "ArrowUp" || event.key === "ArrowDown") {
      r += event.key === "ArrowUp" ? -1 : 1;
      c += c % 2 ? -1 : 1;
    } else {
      return;
    }
    event.preventDefault();
    if (r < 0 || r > 7 || c < 0 || c > 7) {
      return;
    }
    var to = squaresElement.children[r * 8 + c];
    event.target.tabIndex = -1;
    to.tabIndex = 0;
    to.focus();
  });

  restartButton.addEventListener("click", function () {
    if (mode() === "online" && friend) {
      friend.send({ type: "restart" });
    }
    restart();
  });

  undoButton.addEventListener("click", undo);

  sideInputs.forEach(function (input) {
    if (input.value === read(SIDE_KEY)) {
      input.checked = true;
    }
    input.addEventListener("change", function () {
      write(SIDE_KEY, input.value);
      restart();
    });
  });

  function choose(value) {
    modeInputs.forEach(function (input) { input.checked = input.value === value; });
  }

  modeInputs.forEach(function (input) {
    input.addEventListener("change", function () {
      // A reload cannot resume an online game, so that choice is not saved.
      if (mode() !== "online") {
        write(MODE_KEY, mode());
      }
      if (friend) {
        friend.stop();
      }
      me = 0;
      friendScore = [0, 0, 0];
      open();
      if (mode() === "online" && friend) {
        friend.start();
      }
    });
  });

  levelInputs.forEach(function (input) {
    if (input.value === read(LEVEL_KEY)) {
      input.checked = true;
    }
    input.addEventListener("change", function () {
      write(LEVEL_KEY, input.value);
      restart();
    });
  });

  soundToggle.addEventListener("click", function () {
    var muted = !sound.isMuted();
    sound.setMuted(muted);
    soundToggle.setAttribute("aria-checked", muted ? "false" : "true");
  });

  reset.addEventListener("click", function () {
    var counts = score();
    counts[0] = counts[1] = counts[2] = 0;
    if (mode() !== "online") {
      write(SCORE_KEY, JSON.stringify(scores));
    }
    render();
  });

  if (read(MODE_KEY) === "computer") {
    choose("computer");
  }

  if (window.Friend) {
    friend = window.Friend({
      game: "checkers",
      mount: document.querySelector(".board-wrap"),
      onCancel: function () {
        // Back to whichever offline mode was last chosen.
        choose(read(MODE_KEY) === "computer" ? "computer" : "two-player");
        friend.stop();
        me = 0;
        open();
      },
      onConnect: function (host) {
        me = host ? 0 : 1;
        friendScore = [0, 0, 0];
        restart();
      },
      onData: function (message) {
        if (message.type === "move" && !over) {
          // The mover already sees the hops made by tapping.
          apply(message.move, pending ? path.length : 1);
        } else if (message.type === "forfeit" && !over) {
          cancel();
          pending = false;
          finish(message.won ? me : 1 - me, "Time ran out");
          over.message = message.won ? "Your friend ran out of time. You win!"
            : "Time ran out. Your friend wins";
          render();
        } else if (message.type === "restart" && over) {
          restart();
        }
      },
      onLeave: function () {
        open();
      }
    });
    if (window.Friend.invited()) {
      choose("online");
      open();
      friend.start();
    }
  }
  if (!state) {
    open();
  }
})();
