var test = require("node:test");
var assert = require("node:assert/strict");
var game = require("./logic");

// Mines in the given squares, on an easy board.
function rigged(mines) {
  var board = game.newBoard("easy");
  board.mines = board.state.map(function (_, i) { return mines.indexOf(i) !== -1; });
  return board;
}

test("the first dig is always on empty ground, at every level", function () {
  Object.keys(game.LEVELS).forEach(function (level) {
    for (var run = 0; run < 200; run += 1) {
      var board = game.newBoard(level);
      var start = Math.floor(Math.random() * board.state.length);
      game.dig(board, start);
      assert.equal(board.state[start], "open");
      assert.equal(game.around(board, start), 0);
      assert.equal(board.mines.filter(Boolean).length, game.LEVELS[level].mines);
    }
  });
});

test("neighbours do not wrap round the edges", function () {
  var board = game.newBoard("easy");
  assert.deepEqual(game.neighbors(board, 7), [6, 14, 15]);
  assert.equal(game.neighbors(board, 9).length, 8);
});

test("digging a mine loses, and nothing changes afterwards", function () {
  var board = rigged([0]);
  assert.equal(game.dig(board, 0), true);
  assert.equal(game.lost(board), true);
  assert.equal(game.dig(board, 63), false);
  assert.equal(game.flag(board, 63), false);
});

test("empty ground spreads, and clearing every safe square wins", function () {
  var board = rigged([0]);
  game.dig(board, 63);
  assert.equal(game.won(board), true);
  assert.equal(board.state[0], "hidden");
});

test("a flagged square cannot be dug", function () {
  var board = rigged([0]);
  game.flag(board, 0);
  assert.equal(game.dig(board, 0), false);
  game.flag(board, 0);
  assert.equal(board.state[0], "hidden");
});

test("a number opens its neighbours only once its flags add up", function () {
  var board = rigged([0, 63]);
  game.dig(board, 1);
  assert.equal(game.chord(board, 1), false);
  game.flag(board, 0);
  assert.equal(game.chord(board, 1), true);
  assert.equal(board.state[8], "open");
});
