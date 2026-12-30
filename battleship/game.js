(function () {
  "use strict";

  var logic = window.Battleship;
  var SIZE = logic.SIZE;
  var LETTERS = "ABCDEFGHIJ";
  var DELAY = 550;

  var status = document.getElementById("status");
  var restart = document.getElementById("restart");
  var shuffle = document.getElementById("shuffle");
  var tray = document.getElementById("tray");
  var start = document.getElementById("start");
  var reset = document.getElementById("score-reset");
  var enemyBoard = document.getElementById("enemy-board");
  var ownBoard = document.getElementById("own-board");

  var enemyShips, ownShips, enemyShots, ownShots, busy, over, setup, timer;
  var down = {}; // ship name -> pointing down instead of across
  var selected = null; // ship a keyboard user has picked in the tray
  var drag = null;
  var sound = window.GameSound.createSoundEngine(window);
  var soundToggle = document.getElementById("sound-toggle");
  var online = false;
  var friend, isHost, friendReady, rematches;
  var reported = 0;
  var score;

  // Games against a friend are counted apart from games against the computer.
  function scoreKey() {
    return online ? "battleship.score.online" : "battleship.score";
  }

  function loadScore() {
    try {
      var saved = JSON.parse(window.localStorage.getItem(scoreKey()));
      if (saved && saved.you >= 0 && saved.computer >= 0) {
        return { you: saved.you, computer: saved.computer };
      }
    } catch (error) {
      // Storage can be blocked or hold junk; start from zero.
    }
    return { you: 0, computer: 0 };
  }

  function showScore() {
    document.getElementById("score-you").textContent = score.you;
    document.getElementById("score-computer").textContent = score.computer;
    reset.setAttribute("aria-disabled", score.you || score.computer ? "false" : "true");
  }

  function saveScore() {
    try {
      window.localStorage.setItem(scoreKey(), JSON.stringify(score));
    } catch (error) {
      // The score still counts for this visit.
    }
    showScore();
  }

  function cellName(index) {
    return LETTERS[index % SIZE] + (Math.floor(index / SIZE) + 1);
  }

  function buildBoard(board) {
    for (var i = 0; i < SIZE * SIZE; i += 1) {
      var cell = document.createElement("button");
      cell.type = "button";
      cell.className = "square";
      cell.dataset.index = i;
      cell.tabIndex = i === 0 ? 0 : -1;
      board.appendChild(cell);
    }
  }

  function paint(board, ships, shots, showShips, open) {
    Array.prototype.forEach.call(board.children, function (cell, index) {
      var ship = ships.filter(function (s) {
        return s.cells.indexOf(index) !== -1;
      })[0];
      var state = shots[index] || (ship && showShips ? "ship" : "");
      // Join a ship's squares into one hull, without giving away unsunk enemies.
      if (ship && (showShips || state === "sunk")) {
        var at = ship.cells.indexOf(index);
        cell.dataset.join = (ship.cells[1] - ship.cells[0] === SIZE ? "v-" : "h-") +
          (at === 0 ? "start" : at === ship.cells.length - 1 ? "end" : "mid");
      } else {
        delete cell.dataset.join;
      }
      cell.dataset.state = state;
      cell.setAttribute("aria-label", cellName(index) + ", " + (state || "open water"));
      cell.setAttribute("aria-disabled", open && !shots[index] ? "false" : "true");
    });
  }

  // One sound a shot; the last one is left to the win or loss tune.
  function shotSound(hit, sunk) {
    if (!over) {
      sound.play(sunk ? "sunk" : hit ? "hit" : "splash");
    }
  }

  function placed(name) {
    return ownShips.filter(function (ship) { return ship.name === name; })[0];
  }

  function shipAt(index) {
    return ownShips.filter(function (ship) {
      return ship.cells.indexOf(index) !== -1;
    })[0];
  }

  function lengthOf(name) {
    return logic.FLEET.filter(function (ship) { return ship.name === name; })[0].length;
  }

  // The ship a keyboard placement would set down.
  function nextShip() {
    if (selected && !placed(selected)) {
      return selected;
    }
    var waiting = logic.FLEET.filter(function (ship) { return !placed(ship.name); })[0];
    return waiting && waiting.name;
  }

  function render() {
    var game = document.querySelector(".game");
    game.classList.toggle("over", over);
    game.classList.toggle("setup", setup);
    paint(enemyBoard, enemyShips, enemyShots, over, !setup && !over && !busy);
    // Online: no quitting mid-game.
    restart.hidden = online && !over;
    paint(ownBoard, ownShips, ownShots, true, setup);
    shuffle.hidden = start.hidden = !setup;
    start.disabled = ownShips.length < logic.FLEET.length;
    start.closest(".game").classList.toggle("fleet-ready", setup && !start.disabled);
    start.textContent = online ? "Done" : "Start";
    Array.prototype.forEach.call(tray.children, function (item) {
      var name = item.dataset.ship;
      // Keeps its slot, so the other ships never shuffle around.
      var held = drag && drag.moved && drag.name === name;
      item.classList.toggle("gone", Boolean(held || placed(name)));
      item.classList.toggle("down", Boolean(down[name]));
      item.setAttribute("aria-label", name + ", " + lengthOf(name) + " squares, " +
        (down[name] ? "down" : "across"));
      item.setAttribute("aria-pressed", selected === name ? "true" : "false");
    });
    if (setup && online && ownShips.length !== reported) {
      reported = ownShips.length;
      friend.send({ type: "progress", placed: reported });
    }
    if (setup) {
      status.textContent = start.disabled
        ? "Drag your ships onto the grid. Tap a ship to turn it."
        : "Fleet ready. Press " + start.textContent + ".";
    }
  }

  function clearPreview() {
    Array.prototype.forEach.call(ownBoard.children, function (cell) {
      delete cell.dataset.preview;
    });
  }

  function turn(name) {
    var ship = placed(name);
    if (!ship) {
      down[name] = !down[name];
      sound.play("move");
      render();
      return;
    }
    // Pivot on the first square, sliding back if the turn would leave the grid.
    var others = ownShips.filter(function (other) { return other !== ship; });
    var vertical = !down[name];
    var row = Math.floor(ship.cells[0] / SIZE);
    var column = ship.cells[0] % SIZE;
    var limit = SIZE - ship.cells.length;
    var from = (vertical ? Math.min(row, limit) : row) * SIZE +
      (vertical ? column : Math.min(column, limit));
    var cells = logic.shipCells(others, from, ship.cells.length, vertical);
    if (!cells) {
      status.textContent = "No room to turn the " + name + " there.";
      return;
    }
    down[name] = vertical;
    ship.cells = cells;
    sound.play("move");
    render();
  }

  // Where the dragged ship would land, or null when the pointer is off the grid.
  function landing(x, y) {
    var box = ownBoard.getBoundingClientRect();
    var column = Math.floor((x - box.left) / (box.width / SIZE));
    var row = Math.floor((y - box.top) / (box.height / SIZE));
    if (column < 0 || column >= SIZE || row < 0 || row >= SIZE) {
      return null;
    }
    var vertical = Boolean(down[drag.name]);
    var length = lengthOf(drag.name);
    var limit = SIZE - length;
    row = vertical ? Math.max(0, Math.min(row - drag.offset, limit)) : row;
    column = vertical ? column : Math.max(0, Math.min(column - drag.offset, limit));
    var from = row * SIZE + column;
    var cells = [];
    for (var i = 0; i < length; i += 1) {
      cells.push(from + i * (vertical ? SIZE : 1));
    }
    return { cells: cells, fits: Boolean(logic.shipCells(ownShips, from, length, vertical)) };
  }

  function grab(event, name, offset) {
    if (!setup || drag || event.button > 0) {
      return;
    }
    event.preventDefault();
    drag = { name: name, offset: offset, x: event.clientX, y: event.clientY,
      id: event.pointerId, moved: false, origin: placed(name), ghost: null };
  }

  function move(event) {
    if (!drag || event.pointerId !== drag.id) {
      return;
    }
    if (!drag.moved) {
      if (Math.abs(event.clientX - drag.x) + Math.abs(event.clientY - drag.y) < 6) {
        return;
      }
      drag.moved = true;
      if (drag.origin) {
        ownShips.splice(ownShips.indexOf(drag.origin), 1);
      }
      render();
      document.body.classList.add("dragging");
      drag.ghost = document.createElement("div");
      drag.ghost.className = "ghost" + (down[drag.name] ? " down" : "");
      var size = ownBoard.children[0].getBoundingClientRect().width;
      var long = lengthOf(drag.name) * (size + 2) - 2;
      drag.ghost.style.width = (down[drag.name] ? size : long) + "px";
      drag.ghost.style.height = (down[drag.name] ? long : size) + "px";
      drag.ghost.style.borderRadius = size * 0.45 + "px";
      drag.cell = size;
      document.body.appendChild(drag.ghost);
    }
    var spot = landing(event.clientX, event.clientY);
    clearPreview();
    // The ship stays in hand; the squares beneath show where it would settle.
    var along = drag.offset * (drag.cell + 2) + drag.cell / 2;
    var across = drag.cell / 2;
    drag.ghost.style.left = event.clientX - (down[drag.name] ? across : along) + "px";
    drag.ghost.style.top = event.clientY - (down[drag.name] ? along : across) + "px";
    if (spot) {
      spot.cells.forEach(function (cell) {
        ownBoard.children[cell].dataset.preview = spot.fits ? "fits" : "blocked";
      });
    }
  }

  function drop(event) {
    if (!drag || event.pointerId !== drag.id) {
      return;
    }
    var cancelled = event.type === "pointercancel";
    if (!drag.moved) {
      var name = drag.name;
      drag = null;
      if (!cancelled) {
        turn(name);
      }
      return;
    }
    var spot = cancelled ? null : landing(event.clientX, event.clientY);
    if (spot && spot.fits) {
      ownShips.push({ name: drag.name, cells: spot.cells });
      sound.play("move");
    } else if (drag.origin) {
      ownShips.push(drag.origin);
    }
    endDrag();
    render();
  }

  function endDrag() {
    if (drag && drag.ghost) {
      drag.ghost.remove();
    }
    drag = null;
    document.body.classList.remove("dragging");
    clearPreview();
  }

  // Enter or Space on a square: turn the ship there, or set down the next one.
  function placeByKey(index) {
    var under = shipAt(index);
    if (under) {
      turn(under.name);
      return;
    }
    var name = nextShip();
    if (!name) {
      return;
    }
    var cells = logic.shipCells(ownShips, index, lengthOf(name), Boolean(down[name]));
    if (!cells) {
      status.textContent = "The " + name + " does not fit there.";
      return;
    }
    ownShips.push({ name: name, cells: cells });
    sound.play("move");
    selected = null;
    render();
  }

  function buildTray() {
    logic.FLEET.forEach(function (ship) {
      var item = document.createElement("button");
      item.type = "button";
      item.className = "piece";
      item.dataset.ship = ship.name;
      var label = document.createElement("span");
      label.textContent = ship.name;
      var hull = document.createElement("span");
      hull.className = "hull";
      hull.style.setProperty("--length", ship.length);
      for (var i = 0; i < ship.length; i += 1) {
        var part = document.createElement("i");
        part.dataset.part = i;
        hull.appendChild(part);
      }
      item.appendChild(label);
      item.appendChild(hull);
      item.addEventListener("pointerdown", function (event) {
        grab(event, ship.name, Number(event.target.dataset.part || 0));
      });
      item.addEventListener("click", function (event) {
        // Pointer taps are handled on release; this is the keyboard path.
        if (event.detail === 0) {
          selected = ship.name;
          render();
        }
      });
      tray.appendChild(item);
    });
  }

  function newGame() {
    window.clearTimeout(timer);
    // A friend's ships stay on their computer until they are sunk.
    enemyShips = online ? [] : logic.placeFleet();
    friendReady = false;
    ownShips = [];
    reported = 0;
    down = {};
    selected = null;
    endDrag();
    enemyShots = logic.emptyShots();
    ownShots = logic.emptyShots();
    busy = over = false;
    setup = true;
    status.classList.remove("finished");
    render();
  }

  function describe(who, index, result) {
    var text = who + " " + cellName(index) + ": " + (result.hit ? "hit" : "miss") + ".";
    if (result.sunk) {
      text += " " + result.sunk + " sunk.";
    }
    return text;
  }

  function finish(winner) {
    over = true;
    score[winner] += 1;
    saveScore();
    status.textContent = winner === "you" ? "You win"
      : online ? "Your friend wins" : "Computer wins";
    status.classList.add("finished");
    sound.play(winner === "you" ? "win" : "lose");
  }

  function computerTurn() {
    var level = document.querySelector('input[name="level"]:checked').value;
    var index = logic.chooseShot(ownShots, level);
    var result = logic.fire(ownShips, ownShots, index);
    busy = false;
    status.textContent = describe("Computer fired at", index, result);
    if (logic.allSunk(ownShips, ownShots)) {
      finish("computer");
    }
    shotSound(result.hit, result.sunk);
    render();
  }

  function awaitFriend() {
    busy = !(friendReady && isHost);
    status.textContent = !friendReady ? "Waiting for your friend to place their ships."
      : isHost ? "Your turn. Fire on enemy waters." : "Your friend fires first.";
  }

  function validCell(index) {
    return Number.isInteger(index) && index >= 0 && index < SIZE * SIZE;
  }

  // A sunk or revealed ship as sent by the other browser, or null if malformed.
  function readShip(ship) {
    var known = ship && logic.FLEET.filter(function (s) { return s.name === ship.name; })[0];
    return known && Array.isArray(ship.cells) && ship.cells.length === known.length &&
      ship.cells.every(validCell) ? { name: known.name, cells: ship.cells.slice() } : null;
  }

  function addEnemyShip(data) {
    var ship = readShip(data);
    if (ship && !enemyShips.some(function (s) { return s.name === ship.name; })) {
      enemyShips.push(ship);
    }
    return ship;
  }

  // The friend fired at us; show it on our own board.
  function incoming(index) {
    if (setup || over || !friendReady || !busy || !validCell(index)) {
      return;
    }
    var result = logic.fire(ownShips, ownShots, index);
    if (!result) {
      return;
    }
    var lost = logic.allSunk(ownShips, ownShots);
    status.textContent = describe("Your friend fired at", index, result);
    busy = lost;
    if (lost) {
      finish("computer");
    }
    shotSound(result.hit, result.sunk);
    render();
  }

  function outcome(message) {
    if (setup || over || !validCell(message.index) || enemyShots[message.index] !== "pending") {
      return;
    }
    var sunk = message.sunk ? addEnemyShip(message.sunk) : null;
    enemyShots[message.index] = message.hit ? "hit" : "miss";
    if (sunk) {
      sunk.cells.forEach(function (cell) { enemyShots[cell] = "sunk"; });
    }
    status.textContent = describe("You fired at", message.index,
      { hit: Boolean(message.hit), sunk: sunk && sunk.name });
    if (message.over) {
      finish("you");
    }
    shotSound(message.hit, sunk);
    render();
  }

  function receive(message) {
    if (message.type === "ready" && !over) {
      friendReady = true;
      if (!setup) {
        awaitFriend();
        render();
      }
    } else if (message.type === "fire") {
      incoming(message.index);
    } else if (message.type === "result") {
      outcome(message);
    } else if (message.type === "reveal" && over && Array.isArray(message.ships)) {
      message.ships.slice(0, logic.FLEET.length).forEach(addEnemyShip);
      render();
    } else if (message.type === "skip" && !over) {
      // Drop a shot that reached the server too late.
      enemyShots = enemyShots.map(function (shot) { return shot === "pending" ? null : shot; });
      busy = !message.yours;
      status.textContent = message.yours
        ? "Your friend ran out of time. Your turn."
        : "Time ran out. Your friend's turn.";
      render();
    } else if (message.type === "forfeit" && !over) {
      finish(message.won ? "you" : "computer");
      render();
    } else if (message.type === "rematch" && over) {
      // They may be placing ships already; remember if they say so.
      newGame();
    }
  }

  function playerTurn(index) {
    if (setup || busy || over) {
      return;
    }
    if (online) {
      if (!enemyShots[index]) {
        enemyShots[index] = "pending";
        busy = true;
        friend.send({ type: "fire", index: index });
        render();
      }
      return;
    }
    var result = logic.fire(enemyShips, enemyShots, index);
    if (!result) {
      return;
    }
    status.textContent = describe("You fired at", index, result);
    if (logic.allSunk(enemyShips, enemyShots)) {
      finish("you");
    } else {
      busy = true;
      timer = window.setTimeout(computerTurn, DELAY);
    }
    shotSound(result.hit, result.sunk);
    render();
  }

  function moveFocus(event) {
    var steps = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -SIZE, ArrowDown: SIZE };
    var step = steps[event.key];
    var from = Number(event.target.dataset.index);
    if (!step || isNaN(from)) {
      return;
    }
    event.preventDefault();
    var to = from + step;
    var sameRow = Math.floor(to / SIZE) === Math.floor(from / SIZE);
    if (to < 0 || to >= SIZE * SIZE || (Math.abs(step) === 1 && !sameRow)) {
      return;
    }
    var board = event.currentTarget;
    board.children[from].tabIndex = -1;
    board.children[to].tabIndex = 0;
    board.children[to].focus();
  }

  buildBoard(enemyBoard);
  buildBoard(ownBoard);
  buildTray();

  ownBoard.addEventListener("pointerdown", function (event) {
    var index = Number(event.target.dataset.index);
    var ship = shipAt(index);
    if (ship) {
      grab(event, ship.name, ship.cells.indexOf(index));
    }
  });
  ownBoard.addEventListener("click", function (event) {
    if (setup && event.detail === 0 && event.target.dataset.index !== undefined) {
      placeByKey(Number(event.target.dataset.index));
    }
  });
  ownBoard.addEventListener("keydown", moveFocus);
  document.addEventListener("pointermove", move);
  document.addEventListener("pointerup", drop);
  document.addEventListener("pointercancel", drop);
  document.addEventListener("keydown", function (event) {
    var index = event.target.dataset.index;
    var name = index !== undefined && event.target.parentNode === ownBoard
      ? (shipAt(Number(index)) || {}).name || nextShip()
      : event.target.dataset.ship;
    if (setup && name && (event.key === "r" || event.key === "R") &&
        !event.ctrlKey && !event.metaKey) {
      turn(name);
    }
  });
  start.addEventListener("click", function () {
    if (ownShips.length < logic.FLEET.length) {
      return;
    }
    setup = false;
    endDrag();
    if (online) {
      friend.send({ type: "ready", ships: ownShips });
      awaitFriend();
    } else {
      status.textContent = "Your turn. Fire on enemy waters.";
    }
    render();
  });
  enemyBoard.addEventListener("click", function (event) {
    if (event.target.dataset.index !== undefined) {
      playerTurn(Number(event.target.dataset.index));
    }
  });
  enemyBoard.addEventListener("keydown", moveFocus);
  restart.addEventListener("click", function () {
    if (online) {
      friend.send({ type: "rematch" });
    }
    newGame();
  });
  shuffle.addEventListener("click", function () {
    ownShips = logic.placeFleet();
    ownShips.forEach(function (ship) {
      down[ship.name] = ship.cells[1] - ship.cells[0] === SIZE;
    });
    endDrag();
    sound.play("move");
    render();
  });
  soundToggle.addEventListener("click", function () {
    var muted = !sound.isMuted();
    sound.setMuted(muted);
    soundToggle.setAttribute("aria-checked", muted ? "false" : "true");
  });
  reset.addEventListener("click", function () {
    score = { you: 0, computer: 0 };
    saveScore();
  });

  function setMode(mode) {
    online = mode === "online";
    document.querySelector('input[name="mode"][value="' + mode + '"]').checked = true;
    document.getElementById("difficulty").hidden = online;
    document.getElementById("opponent").textContent = online ? "Friend" : "Computer";
    score = loadScore();
    showScore();
    friend.stop();
    newGame();
    if (online) {
      friend.start();
    }
  }

  // Out of placing time: set down the remaining ships and begin.
  function finishPlacing() {
    if (!setup) {
      return;
    }
    endDrag();
    while (ownShips.length < logic.FLEET.length) {
      var name = nextShip();
      var cells = logic.shipCells(ownShips, Math.floor(Math.random() * SIZE * SIZE),
        lengthOf(name), Math.random() < 0.5);
      if (cells) {
        ownShips.push({ name: name, cells: cells });
      }
    }
    render();
    start.click();
  }

  friend = window.Friend({
    game: "battleship",
    onCancel: function () {
      setMode("computer");
    },
    onExpire: function (turn) {
      if (turn === "place") {
        finishPlacing();
      }
    },
    mount: document.querySelector(".waters"),
    onConnect: function (host) {
      isHost = host;
      score = { you: 0, computer: 0 }; // a new friend starts level
      saveScore();
      newGame();
    },
    onData: receive,
    onLeave: function () {
      newGame();
    }
  });
  Array.prototype.forEach.call(document.querySelectorAll('input[name="mode"]'), function (input) {
    input.addEventListener("change", function () { setMode(input.value); });
  });
  setMode(window.Friend.invited() ? "online" : "computer");
})();
