var test = require("node:test");
var assert = require("node:assert/strict");
var referee = require("./referee");
var logic = require("../battleship/logic");

// A room in which both players have pressed Ready.
function started(game) {
  var room = referee.newRoom(game);
  referee.handle(room, "host", { type: "accept" });
  referee.handle(room, "guest", { type: "accept" });
  return room;
}

test("tic-tac-toe refuses moves out of turn and early restarts", function () {
  var room = started("tictactoe");
  assert.equal(referee.handle(room, "guest", { type: "move", index: 0 }).length, 0);
  assert.equal(referee.handle(room, "host", { type: "move", index: 0 }).length, 2);
  assert.equal(referee.handle(room, "guest", { type: "move", index: 0 }).length, 0);
  assert.equal(referee.handle(room, "host", { type: "restart" }).length, 0);
});

test("battleship rejects illegal fleets", function () {
  var fleet = logic.placeFleet();
  assert.ok(referee.readFleet(fleet));
  assert.equal(referee.readFleet(fleet.slice(1)), null);
  var stacked = fleet.map(function (s) { return { name: s.name, cells: s.cells.slice() }; });
  stacked[3].cells = stacked[2].cells.slice();
  assert.equal(referee.readFleet(stacked), null);
});

test("battleship reveals a fleet only when the game is over", function () {
  var room = started("battleship");
  var mine = logic.placeFleet();
  var theirs = logic.placeFleet();
  referee.handle(room, "host", { type: "ready", ships: mine });
  referee.handle(room, "guest", { type: "ready", ships: theirs });
  assert.equal(referee.handle(room, "guest", { type: "fire", index: 0 }).length, 0);
  var targets = theirs.flatMap(function (s) { return s.cells; });
  var water = 0;
  var last;
  targets.forEach(function (cell, turn) {
    last = referee.handle(room, "host", { type: "fire", index: cell });
    if (turn < targets.length - 1) {
      assert.ok(!last.some(function (m) { return m.message.type === "reveal"; }));
      while (!referee.handle(room, "guest", { type: "fire", index: water }).length) { water += 1; }
    }
  });
  assert.deepEqual(last.map(function (m) { return m.message.type; }), ["fire", "result", "reveal"]);
});

test("a slow player misses turns, and three in a row lose the game", function () {
  var room = started("tictactoe");
  assert.equal(referee.expire(room)[0].message.type, "skip");
  assert.equal(room.turn, "guest");
  referee.handle(room, "guest", { type: "move", index: 0 });
  referee.expire(room); // host, second in a row
  referee.handle(room, "guest", { type: "move", index: 1 });
  var out = referee.expire(room); // host, third
  assert.deepEqual(out.map(function (m) { return [m.message.type, m.message.won]; }),
    [["forfeit", false], ["forfeit", true]]);
  assert.equal(referee.phase(room), "over");
  assert.equal(referee.expire(room).length, 0);
});

test("nothing can be played until both players are ready", function () {
  var room = referee.newRoom("tictactoe");
  assert.equal(referee.handle(room, "host", { type: "move", index: 0 }).length, 0);
  assert.equal(referee.handle(room, "host", { type: "accept" })[0].message.type, "accepted");
  assert.equal(referee.phase(room), "lobby");
  assert.equal(referee.handle(room, "guest", { type: "accept" }).length, 2);
  assert.equal(referee.phase(room), "turn:0");
});

test("only clean status updates are passed to the other player", function () {
  var room = started("battleship");
  assert.deepEqual(referee.handle(room, "host", { type: "progress", placed: 2, extra: "x" }),
    [{ to: "guest", message: { type: "progress", placed: 2 } }]);
  assert.equal(referee.handle(room, "host", { type: "progress", placed: 99 }).length, 0);
  assert.deepEqual(referee.handle(room, "guest", { type: "away", away: "yes" })[0].message,
    { type: "away", away: false });
});

["chess", "checkers"].forEach(function (game) {
  var rules = require("../" + game + "/logic.js");

  function started() {
    var room = referee.newRoom(game);
    referee.handle(room, "host", { type: "accept" });
    referee.handle(room, "guest", { type: "accept" });
    return room;
  }

  test(game + ": only a legal move on your own turn reaches both players", function () {
    var room = started();
    var move = rules.legalMoves(room.state)[0];
    assert.deepEqual(referee.handle(room, "guest", { type: "move", move: move }), []);
    assert.deepEqual(referee.handle(room, "host", { type: "move", move: { path: [0, 63] } }), []);
    var out = referee.handle(room, "host", { type: "move", move: move });
    assert.deepEqual(out.map(function (m) { return m.to; }), ["host", "guest"]);
    assert.equal(room.turn, "guest");
  });

  test(game + ": running out of time once forfeits", function () {
    var room = started();
    var out = referee.expire(room);
    assert.equal(room.over, true);
    assert.deepEqual(out.map(function (m) { return m.message; }),
      [{ type: "forfeit", won: false }, { type: "forfeit", won: true }]);
  });
});

// A memory room with the deck dealt.
function dealt(size) {
  var room = referee.newRoom("memory");
  referee.handle(room, "host", { type: "accept", size: size });
  referee.handle(room, "guest", { type: "accept", size: "large" });
  return room;
}

function pairOf(room, index) {
  return room.state.cards.indexOf(room.state.cards[index], index + 1);
}

test("memory: the host picks the size, and no face is sent before its flip", function () {
  var room = referee.newRoom("memory");
  referee.handle(room, "host", { type: "accept", size: "small" });
  var out = referee.handle(room, "guest", { type: "accept", size: "large" });
  assert.equal(room.state.cards.length, 12);
  out.forEach(function (m) { assert.deepEqual(Object.keys(m.message).indexOf("cards"), -1); });
  var flipped = referee.handle(room, "host", { type: "flip", index: 0 });
  assert.deepEqual(flipped[1].message, { type: "flip", index: 0, symbol: room.state.cards[0] });
});

test("memory: only the player on turn flips; a match keeps the turn", function () {
  var room = dealt("medium");
  assert.equal(referee.handle(room, "guest", { type: "flip", index: 0 }).length, 0);
  referee.handle(room, "host", { type: "flip", index: 0 });
  assert.equal(referee.handle(room, "host", { type: "flip", index: 0 }).length, 0);
  assert.equal(referee.handle(room, "host", { type: "flip", index: 99 }).length, 0);
  referee.handle(room, "host", { type: "flip", index: pairOf(room, 0) });
  assert.equal(room.turn, "host");
  assert.equal(referee.phase(room), "turn:1");
});

test("memory: a miss passes the turn, and so does running out of time", function () {
  var room = dealt("medium");
  var other = room.state.cards.findIndex(function (c) { return c !== room.state.cards[0]; });
  referee.handle(room, "host", { type: "flip", index: 0 });
  referee.handle(room, "host", { type: "flip", index: other });
  assert.equal(room.turn, "guest");
  referee.handle(room, "guest", { type: "flip", index: 0 });
  assert.equal(referee.expire(room)[0].message.type, "skip");
  assert.equal(room.turn, "host");
  assert.deepEqual(room.state.open, []);
  assert.equal(room.state.turn, 1);
});

test("memory: the game ends with the last pair and can be dealt again", function () {
  var room = dealt("small");
  room.state.cards.forEach(function (_, i) {
    if (!room.state.owner[i]) {
      referee.handle(room, "host", { type: "flip", index: i });
      referee.handle(room, "host", { type: "flip", index: pairOf(room, i) });
    }
  });
  assert.equal(room.over, true);
  assert.equal(referee.handle(room, "guest", { type: "restart" })[0].message.type, "restart");
  assert.equal(referee.phase(room), "lobby");
});
