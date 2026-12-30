var test = require("node:test");
var assert = require("node:assert/strict");
var memory = require("./logic");

// A small game with the cards where we want them: 0 0 1 1 2 2 ...
function rigged(players) {
  var game = memory.newGame("small", players);
  game.cards = game.cards.map(function (_, i) { return Math.floor(i / 2); });
  return game;
}

test("every size deals each of its symbols exactly twice", function () {
  Object.keys(memory.SIZES).forEach(function (size) {
    for (var run = 0; run < 100; run += 1) {
      var game = memory.newGame(size, 1);
      var seen = {};
      game.cards.forEach(function (card) {
        assert.ok(card >= 0 && card < memory.SYMBOLS);
        seen[card] = (seen[card] || 0) + 1;
      });
      assert.equal(game.cards.length, game.columns * game.rows);
      assert.equal(Object.keys(seen).length, game.cards.length / 2);
      assert.ok(Object.keys(seen).every(function (card) { return seen[card] === 2; }));
    }
  });
});

test("shuffling keeps every item, even at the ends of the random range", function () {
  [function () { return 0; }, function () { return 0.999999; }].forEach(function (random) {
    assert.deepEqual(memory.shuffle([1, 2, 3, 4], random).sort(), [1, 2, 3, 4]);
  });
});

test("a card cannot be turned twice, and out of range does nothing", function () {
  var game = rigged(1);
  assert.equal(memory.flip(game, 0), "first");
  assert.equal(memory.flip(game, 0), null);
  assert.equal(memory.flip(game, -1), null);
  assert.equal(memory.flip(game, 12), null);
  assert.equal(game.moves, 0);
});

test("a match stays up, scores, and cannot be turned again", function () {
  var game = rigged(2);
  memory.flip(game, 0);
  assert.equal(memory.flip(game, 1), "match");
  assert.equal(game.turn, 1);
  assert.deepEqual(game.scores, [1, 0]);
  assert.equal(game.moves, 1);
  assert.equal(memory.faceUp(game, 0), true);
  assert.equal(memory.flip(game, 0), null);
  assert.equal(memory.settle(game), false);
});

test("a miss blocks a third card until it settles, then passes the turn", function () {
  var game = rigged(2);
  memory.flip(game, 0);
  assert.equal(memory.flip(game, 2), "miss");
  assert.equal(memory.flip(game, 4), null);
  assert.equal(memory.settle(game), true);
  assert.equal(game.turn, 2);
  assert.equal(memory.faceUp(game, 0), false);
  memory.flip(game, 0);
  memory.flip(game, 1);
  assert.deepEqual(game.owner.slice(0, 3), [2, 2, 0]);
});

test("settling with one card up leaves it, and one player never changes turn", function () {
  var game = rigged(1);
  memory.flip(game, 0);
  assert.equal(memory.settle(game), false);
  assert.equal(memory.faceUp(game, 0), true);
  memory.flip(game, 2);
  memory.settle(game);
  assert.equal(game.turn, 1);
});

test("taking every pair ends the game and names the winner or a tie", function () {
  var game = rigged(2);
  for (var i = 0; i < 12; i += 2) {
    assert.equal(memory.done(game), false);
    memory.flip(game, i);
    memory.flip(game, i + 1);
  }
  assert.equal(memory.done(game), true);
  assert.equal(memory.winner(game), 1);
  game.scores = [3, 3];
  assert.equal(memory.winner(game), 0);
  game.scores = [2, 4];
  assert.equal(memory.winner(game), 2);
});

test("best score goes by moves, then time", function () {
  var best = { moves: 10, time: 40 };
  assert.equal(memory.better(best, undefined), true);
  assert.equal(memory.better({ moves: 9, time: 90 }, best), true);
  assert.equal(memory.better({ moves: 10, time: 39 }, best), true);
  assert.equal(memory.better({ moves: 10, time: 40 }, best), false);
  assert.equal(memory.better({ moves: 11, time: 1 }, best), false);
});

test("time reads as minutes and seconds", function () {
  assert.equal(memory.clock(0), "0:00");
  assert.equal(memory.clock(65), "1:05");
  assert.equal(memory.clock(600), "10:00");
});

test("the computer takes a pair it remembers, and only one it remembers", function () {
  var game = rigged(2);
  var first = function () { return 0; };
  assert.equal(memory.choose(game, [2, 4, 3], first), 3);
  memory.flip(game, 3);
  assert.equal(memory.choose(game, [2, 4, 3], first), 2);
  // With card 2 forgotten it has to guess among the cards it has not seen.
  assert.equal(memory.choose(game, [3, 4], first), 0);
});

test("the computer never picks a card that is already up", function () {
  var game = rigged(2);
  memory.flip(game, 0);
  memory.flip(game, 1);
  for (var run = 0; run < 100; run += 1) {
    assert.ok(memory.choose(game, [0, 1], Math.random) > 1);
  }
});

test("the computer finishes a game by itself at either level", function () {
  Object.keys(memory.RECALL).forEach(function (level) {
    var game = memory.newGame("large", 2);
    var seen = [];
    for (var step = 0; step < 5000 && !memory.done(game); step += 1) {
      var index = memory.choose(game, seen);
      assert.notEqual(memory.flip(game, index), null);
      seen = memory.remember(seen, index, memory.RECALL[level]);
      memory.settle(game);
    }
    assert.equal(memory.done(game), true);
  });
});

test("memory keeps only the latest cards, each once", function () {
  assert.deepEqual(memory.remember([1, 2, 3], 1, 3), [2, 3, 1]);
  assert.deepEqual(memory.remember([1, 2, 3], 4, 3), [2, 3, 4]);
});
