/* The rules as the server enforces them. Players only ever send requests. */
var logic = require("../battleship/logic.js");
var memory = require("../memory/logic.js");
// Games whose own rules file referees them: newGame, play and result.
var BOARD_GAMES = {
  checkers: require("../checkers/logic.js"),
  chess: require("../chess/logic.js")
};

var LINES = [
  [0, 1, 2], [3, 4, 5], [6, 7, 8], [0, 3, 6],
  [1, 4, 7], [2, 5, 8], [0, 4, 8], [2, 4, 6]
];
var ROLES = ["host", "guest"];
var MAX_MISSED = 3; // turns in a row

function newRoom(game) {
  var room = { game: game, turn: "host", over: false, moves: 0, missed: { host: 0, guest: 0 },
    accepted: { host: false, guest: false } };
  if (game === "tictactoe") {
    room.board = ["", "", "", "", "", "", "", "", ""];
  } else if (game === "memory") {
    // The deck is dealt when both are ready, and stays here.
    room.size = "medium";
    room.state = null;
  } else if (BOARD_GAMES[game]) {
    room.state = BOARD_GAMES[game].newGame();
    room.turn = ROLES[room.state.turn];
  } else {
    room.ships = {};
    room.shots = {};
  }
  return room;
}

// Both players have pressed Ready.
function begun(room) {
  return room.accepted.host && room.accepted.guest;
}

// Names what the clock is timing; a new name means the clock starts over.
function phase(room) {
  if (room.over) {
    return "over";
  }
  if (!begun(room)) {
    return "lobby";
  }
  if (room.game === "battleship" && !(room.ships.host && room.ships.guest)) {
    return "place";
  }
  return "turn:" + room.moves;
}

// The player on turn took too long.
function expire(room) {
  if (phase(room).indexOf("turn:") !== 0) {
    return [];
  }
  var late = room.turn;
  var other = late === ROLES[0] ? ROLES[1] : ROLES[0];
  room.moves += 1;
  room.missed[late] += 1;
  // A board game cannot skip a turn, so running out of time loses at once.
  if (!BOARD_GAMES[room.game] && room.missed[late] < MAX_MISSED) {
    room.turn = other;
    if (room.game === "memory") {
      // A lone card turns back with the turn.
      room.state.open = [];
      room.state.turn = ROLES.indexOf(other) + 1;
    }
    return ROLES.map(function (role) {
      return { to: role, message: { type: "skip", yours: role === other } };
    });
  }
  room.over = true;
  var out = [];
  ROLES.forEach(function (role) {
    out.push({ to: role, message: { type: "forfeit", won: role === other } });
    if (room.game === "battleship") {
      var opponent = role === ROLES[0] ? ROLES[1] : ROLES[0];
      out.push({ to: role, message: { type: "reveal", ships: room.ships[opponent] } });
    }
  });
  return out;
}

// Accepts only a full, legal fleet, rebuilt so nothing extra is kept.
function readFleet(ships) {
  if (!Array.isArray(ships) || ships.length !== logic.FLEET.length) {
    return null;
  }
  var fleet = [];
  var legal = logic.FLEET.every(function (wanted) {
    var ship = ships.filter(function (s) { return s && s.name === wanted.name; })[0];
    if (!ship || !Array.isArray(ship.cells) || ship.cells.length !== wanted.length) {
      return false;
    }
    var start = ship.cells[0];
    if (!Number.isInteger(start) || start < 0 || start >= logic.SIZE * logic.SIZE) {
      return false;
    }
    var cells = logic.shipCells(fleet, start, wanted.length, ship.cells[1] - start === logic.SIZE);
    if (!cells || cells.join() !== ship.cells.join()) {
      return false;
    }
    fleet.push({ name: wanted.name, cells: cells });
    return true;
  });
  return legal ? fleet : null;
}

// Updates `room` and returns the messages to deliver as { to, message }.
function handle(room, role, message) {
  var other = role === ROLES[0] ? ROLES[1] : ROLES[0];
  var out = [];
  function send(to, body) {
    out.push({ to: to, message: body });
  }
  if (!message || ROLES.indexOf(role) === -1) {
    return out;
  }
  var index = message.index;

  // What a player is doing, passed on so the other is never left guessing.
  if (message.type === "away") {
    send(other, { type: "away", away: message.away === true });
    return out;
  }
  if (message.type === "progress") {
    if (room.game === "battleship" && phase(room) === "place" && !room.ships[role] &&
        Number.isInteger(message.placed) && message.placed >= 0 && message.placed <= logic.FLEET.length) {
      send(other, { type: "progress", placed: message.placed });
    }
    return out;
  }

  if (!begun(room)) {
    if (message.type === "accept" && !room.accepted[role]) {
      room.accepted[role] = true;
      // The host chooses how big a board.
      if (room.game === "memory" && role === "host" &&
          Object.prototype.hasOwnProperty.call(memory.SIZES, message.size)) {
        room.size = message.size;
      }
      if (begun(room)) {
        ROLES.forEach(function (to) { send(to, { type: "begin" }); });
        if (room.game === "memory") {
          room.state = memory.newGame(room.size, 2);
          var shape = memory.SIZES[room.size];
          ROLES.forEach(function (to) {
            send(to, { type: "deal", columns: shape.columns, rows: shape.rows });
          });
        }
      } else {
        send(other, { type: "accepted" });
      }
    }
    return out;
  }

  if (room.game === "tictactoe") {
    if (message.type === "move" && !room.over && room.turn === role &&
        Number.isInteger(index) && index >= 0 && index < 9 && !room.board[index]) {
      var mark = role === "host" ? "X" : "O";
      room.board[index] = mark;
      room.turn = other;
      room.moves += 1;
      room.missed[role] = 0;
      room.over = room.board.every(Boolean) || LINES.some(function (line) {
        return line.every(function (cell) { return room.board[cell] === mark; });
      });
      // Both boards update from here, so a late move cannot split them.
      ROLES.forEach(function (to) { send(to, { type: "move", index: index }); });
    } else if (message.type === "restart" && room.over) {
      Object.assign(room, newRoom(room.game));
      send(other, { type: "restart" });
    }
    return out;
  }

  if (room.game === "memory") {
    if (message.type === "flip" && !room.over && room.turn === role && Number.isInteger(index)) {
      var outcome = memory.flip(room.state, index);
      if (outcome) {
        room.missed[role] = 0;
        // A face is only ever told once it has been turned up.
        var symbol = room.state.cards[index];
        if (outcome !== "first") {
          room.moves += 1;
        }
        if (outcome === "miss") {
          memory.settle(room.state);
          room.turn = other;
        }
        room.over = memory.done(room.state);
        ROLES.forEach(function (to) { send(to, { type: "flip", index: index, symbol: symbol }); });
      }
    } else if (message.type === "restart" && room.over) {
      Object.assign(room, newRoom(room.game));
      send(other, { type: "restart" });
    }
    return out;
  }

  var rules = BOARD_GAMES[room.game];
  if (rules) {
    if (message.type === "move" && !room.over && room.turn === role) {
      var next = rules.play(room.state, message.move);
      if (next) {
        room.state = next;
        room.turn = ROLES[next.turn];
        room.moves += 1;
        room.over = Boolean(rules.result(next));
        ROLES.forEach(function (to) { send(to, { type: "move", move: message.move }); });
      }
    } else if (message.type === "restart" && room.over) {
      Object.assign(room, newRoom(room.game));
      send(other, { type: "restart" });
    }
    return out;
  }

  if (message.type === "ready" && !room.over && !room.ships[role]) {
    var fleet = readFleet(message.ships);
    if (fleet) {
      room.ships[role] = fleet;
      room.shots[role] = logic.emptyShots();
      send(other, { type: "ready" });
    }
  } else if (message.type === "fire" && !room.over && room.turn === role &&
      room.ships[role] && room.ships[other] &&
      Number.isInteger(index) && index >= 0 && index < logic.SIZE * logic.SIZE) {
    // `shots[x]` records what has been fired at x's fleet.
    var result = logic.fire(room.ships[other], room.shots[other], index);
    if (result) {
      room.turn = other;
      room.moves += 1;
      room.missed[role] = 0;
      room.over = logic.allSunk(room.ships[other], room.shots[other]);
      send(other, { type: "fire", index: index });
      send(role, {
        type: "result",
        index: index,
        hit: result.hit,
        sunk: result.sunk && room.ships[other].filter(function (s) { return s.name === result.sunk; })[0],
        over: room.over
      });
      if (room.over) {
        send(other, { type: "reveal", ships: room.ships[role] });
      }
    }
  } else if (message.type === "rematch" && room.over) {
    Object.assign(room, newRoom(room.game));
    send(other, { type: "rematch" });
  }
  return out;
}

module.exports = {
  newRoom: newRoom, readFleet: readFleet, handle: handle, phase: phase, expire: expire
};
