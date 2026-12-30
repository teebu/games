var test = require("node:test");
var assert = require("node:assert/strict");
var game = require("./logic");

// A 4x4 game with the given top row and nothing else.
function row(values, extra) {
  var cells = values.concat(new Array(12).fill(0));
  return Object.assign({ size: 4, cells: cells, score: 0, won: false, keepGoing: false, previous: null }, extra);
}

function top(cells, direction) {
  return game.slide(cells, 4, direction).cells.slice(0, 4);
}

// Always the first empty cell, always a 2.
function first() {
  return 0;
}

var STUCK = [2, 4, 2, 4, 4, 2, 4, 2, 2, 4, 2, 4, 4, 2, 4, 2];

test("a tile merges only once per slide, nearest the edge first", function () {
  assert.deepEqual(top(row([2, 2, 2, 2]).cells, "left"), [4, 4, 0, 0]);
  assert.deepEqual(top(row([2, 2, 2, 0]).cells, "left"), [4, 2, 0, 0]);
  assert.deepEqual(top(row([2, 2, 2, 0]).cells, "right"), [0, 0, 2, 4]);
  assert.deepEqual(top(row([4, 2, 2, 0]).cells, "left"), [4, 4, 0, 0]);
  assert.deepEqual(top(row([2, 0, 0, 2]).cells, "left"), [4, 0, 0, 0]);
});

test("up and down work on columns", function () {
  var cells = new Array(25).fill(0);
  cells[2] = 8;
  cells[22] = 8;
  assert.equal(game.slide(cells, 5, "up").cells[2], 16);
  assert.equal(game.slide(cells, 5, "down").cells[22], 16);
  assert.equal(game.slide(cells, 5, "down").cells[2], 0);
});

test("the move list accounts for every tile and marks both halves of a merge", function () {
  var result = game.slide(row([2, 2, 4, 0]).cells, 4, "left");
  assert.deepEqual(result.moves, [
    { from: 0, to: 0, merged: true },
    { from: 1, to: 0, merged: true },
    { from: 2, to: 1, merged: false }
  ]);
  assert.equal(result.gained, 4);
});

test("a slide that changes nothing is not a move", function () {
  var state = row([2, 4, 0, 0]);
  assert.equal(game.move(state, "left", first), null);
  assert.equal(game.move(state, "up", first), null);
  assert.equal(game.move(state, "sideways", first), null);
  assert.equal(state.previous, null);
});

test("a move scores the merge and adds one tile", function () {
  var state = row([2, 2, 0, 0]);
  var result = game.move(state, "left", first);
  assert.equal(state.score, 4);
  assert.equal(result.spawned, 1);
  assert.deepEqual(state.cells.slice(0, 3), [4, 2, 0]);
});

test("new games start with two small tiles", function () {
  game.SIZES.forEach(function (size) {
    var filled = game.newGame(size).cells.filter(Boolean);
    assert.equal(filled.length, 2);
    assert.ok(filled.every(function (v) { return v === 2 || v === 4; }));
  });
});

test("spawn does nothing on a full board", function () {
  var cells = STUCK.slice();
  assert.equal(game.spawn(cells), -1);
  assert.deepEqual(cells, STUCK);
});

test("undo goes back exactly one step", function () {
  var state = row([2, 2, 0, 0]);
  assert.equal(game.undo(state), false);
  game.move(state, "left", first);
  var between = state.cells.slice();
  game.move(state, "down", first);
  assert.equal(game.undo(state), true);
  assert.deepEqual(state.cells, between);
  assert.equal(state.score, 4);
  assert.equal(game.undo(state), false);
});

test("reaching 2048 wins, pauses, and can be carried on past", function () {
  var state = row([1024, 1024, 0, 0]);
  assert.equal(game.move(state, "left", first).justWon, true);
  assert.equal(game.move(state, "right", first), null);
  assert.equal(game.keepGoing(state), true);
  assert.equal(game.keepGoing(state), false);
  var next = game.move(state, "right", first);
  assert.equal(next.justWon, false);
  assert.equal(state.won, true);
});

test("undoing the winning move takes the win back", function () {
  var state = row([1024, 1024, 0, 0]);
  game.move(state, "left", first);
  game.undo(state);
  assert.equal(state.won, false);
  assert.equal(game.move(state, "left", first).justWon, true);
});

test("the game is over only when no slide can change anything", function () {
  assert.equal(game.isOver({ size: 4, cells: STUCK }), true);
  var pair = STUCK.slice();
  pair[15] = 4;
  assert.equal(game.isOver({ size: 4, cells: pair }), false);
  var gap = STUCK.slice();
  gap[0] = 0;
  assert.equal(game.isOver({ size: 4, cells: gap }), false);
});

test("a saved game round trips, including its undo step", function () {
  var state = row([2, 2, 0, 0]);
  game.move(state, "left", first);
  var back = game.restore(JSON.parse(JSON.stringify(state)), 4);
  assert.deepEqual(back, state);
});

test("damaged or mismatched saves are refused", function () {
  assert.equal(game.restore(null, 4), null);
  assert.equal(game.restore(row([2, 0, 0, 0]), 5), null);
  assert.equal(game.restore(row([3, 0, 0, 0]), 4), null);
  assert.equal(game.restore(row([1, 0, 0, 0]), 4), null);
  assert.equal(game.restore(row(["2", 0, 0, 0]), 4), null);
  assert.equal(game.restore(row([0, 0, 0, 0]), 4), null);
  assert.equal(game.restore(row([2, 0, 0, 0], { score: -1 }), 4), null);
  assert.equal(game.restore(row([2, 0, 0, 0], { previous: { cells: [1] } }), 4).previous, null);
});
