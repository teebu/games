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
