var test = require("node:test");
var assert = require("node:assert/strict");
var game = require("./logic");

// pieces: { square: letter }, squares as row * 8 + column.
function position(pieces, turn, quiet) {
  var cells = new Array(64).fill(".");
  Object.keys(pieces).forEach(function (square) { cells[square] = pieces[square]; });
  return { board: cells.join(""), turn: turn || 0, quiet: quiet || 0 };
}

function at(row, column) {
  return row * 8 + column;
}

function paths(state) {
  return game.legalMoves(state).map(function (m) { return m.path.join("-"); }).sort();
}

function pieces(entries) {
  var out = {};
  entries.forEach(function (e) { out[at(e[0], e[1])] = e[2]; });
  return out;
}

test("the opening has twelve men each and seven moves", function () {
  var state = game.newGame();
  assert.equal(state.board.split("a").length - 1, 12);
  assert.equal(state.board.split("b").length - 1, 12);
  assert.equal(state.turn, 0);
  assert.equal(game.legalMoves(state).length, 7);
  assert.equal(game.result(state), null);
});

test("men only move forward, kings both ways, without wrapping", function () {
  assert.equal(paths(position(pieces([[4, 7, "a"], [0, 1, "b"]]))).join(), [at(4, 7) + "-" + at(3, 6)].join());
  assert.equal(game.legalMoves(position(pieces([[4, 3, "A"], [0, 1, "b"]]))).length, 4);
});

test("a capture is compulsory", function () {
  var state = position(pieces([[5, 2, "a"], [4, 3, "b"], [5, 6, "a"]]));
  assert.deepEqual(paths(state), [at(5, 2) + "-" + at(3, 4)]);
  assert.equal(game.play(state, { path: [at(5, 6), at(4, 7)] }), null);
  var next = game.play(state, { path: [at(5, 2), at(3, 4)] });
  assert.equal(next.board[at(4, 3)], ".");
  assert.equal(next.board[at(3, 4)], "a");
});

test("men cannot capture backwards", function () {
  var state = position(pieces([[3, 2, "a"], [4, 3, "b"]]));
  assert.ok(paths(state).every(function (p) { return p.indexOf(at(5, 4)) === -1; }));
});

test("a multi-jump must be finished, and is one move", function () {
  var state = position(pieces([[6, 1, "a"], [5, 2, "b"], [3, 4, "b"], [0, 1, "b"]]));
  var whole = [at(6, 1), at(4, 3), at(2, 5)];
  assert.deepEqual(paths(state), [whole.join("-")]);
  assert.equal(game.play(state, { path: whole.slice(0, 2) }), null);
  var next = game.play(state, { path: whole });
  assert.equal(next.board.split("b").length - 1, 1);
  assert.equal(next.turn, 1);
});

test("being crowned ends the turn, even with another jump behind", function () {
  var state = position(pieces([[2, 1, "a"], [1, 2, "b"], [1, 4, "b"]]));
  assert.deepEqual(paths(state), [at(2, 1) + "-" + at(0, 3)]);
  var next = game.play(state, game.legalMoves(state)[0]);
  assert.equal(next.board[at(0, 3)], "A");
  assert.equal(next.board[at(1, 4)], "b");
});

test("player 1 is crowned on the bottom row", function () {
  var state = position(pieces([[6, 1, "b"], [3, 0, "a"]]), 1);
  assert.equal(game.play(state, { path: [at(6, 1), at(7, 0)] }).board[at(7, 0)], "B");
});

test("a king can jump round a loop back to where it began, taking each piece once", function () {
  var state = position(pieces([[5, 2, "A"], [4, 3, "b"], [2, 3, "b"], [2, 1, "b"], [4, 1, "b"]]));
  var moves = game.legalMoves(state);
  assert.equal(moves.length, 2); // one for each way round
  moves.forEach(function (m) {
    assert.equal(m.path.length, 5);
    assert.equal(m.path[4], at(5, 2));
    var next = game.play(state, m);
    assert.equal(next.board.split("b").length - 1, 0);
    assert.equal(next.board[at(5, 2)], "A");
  });
});

test("untrusted moves are refused and the state is never changed", function () {
  var state = game.newGame();
  var copy = JSON.stringify(state);
  [null, undefined, 0, 1, "x", [], {}, { path: null }, { path: "40-33" }, { path: [] },
    { path: { length: 2, 0: 40, 1: 33 } }, { path: ["40", "33"] }, { path: [40] },
    { path: [40, 33, 26] }, { path: [17, 24] }, { path: [null, null] }].forEach(function (move) {
    assert.equal(game.play(state, move), null, JSON.stringify(move));
  });
  assert.ok(game.play(state, { path: [40, 33], extra: true }));
  assert.equal(JSON.stringify(state), copy);
});

test("a player with no pieces or no moves loses", function () {
  assert.equal(game.result(position(pieces([[4, 3, "a"]]), 1)).winner, 0);
  var blocked = position(pieces([[0, 7, "b"], [1, 6, "a"], [2, 5, "a"]]), 1);
  assert.deepEqual(game.result(blocked), { winner: 0, reason: "No moves left" });
  assert.equal(game.play(blocked, { path: [at(0, 7), at(1, 6)] }), null);
});

test("40 moves each without a capture or man advance is a draw", function () {
  var kings = pieces([[7, 0, "A"], [0, 7, "B"]]);
  var state = position(kings, 0, 79);
  assert.equal(game.result(state), null);
  var next = game.play(state, game.legalMoves(state)[0]);
  assert.equal(next.quiet, 80);
  assert.equal(game.result(next).winner, null);
  assert.equal(game.play(next, game.legalMoves(next)[0]), null);
});

test("man moves and captures reset the draw count", function () {
  var man = position(pieces([[5, 0, "a"], [0, 7, "B"]]), 0, 50);
  assert.equal(game.play(man, game.legalMoves(man)[0]).quiet, 0);
  var take = position(pieces([[5, 2, "A"], [4, 3, "b"], [0, 7, "B"]]), 0, 50);
  assert.equal(game.play(take, game.legalMoves(take)[0]).quiet, 0);
});

test("random games always finish and survive a trip through JSON", function () {
  for (var run = 0; run < 100; run += 1) {
    var state = game.newGame();
    var plies = 0;
    while (!game.result(state)) {
      var moves = game.legalMoves(state);
      var move = moves[Math.floor(Math.random() * moves.length)];
      state = game.play(JSON.parse(JSON.stringify(state)), JSON.parse(JSON.stringify(move)));
      assert.ok(state);
      plies += 1;
      assert.ok(plies < 2000);
    }
  }
});

test("the same position three times is a draw", function () {
  // Two kings shuffling: out and back, twice over.
  var kings = pieces([[7, 0, "A"], [0, 7, "B"]]);
  var state = position(kings);
  state.seen = [state.board + state.turn];
  var there = [at(7, 0), at(6, 1)];
  var reply = [at(0, 7), at(1, 6)];
  [there, reply, there.slice().reverse(), reply.slice().reverse(),
    there, reply, there.slice().reverse()].forEach(function (path) {
    state = game.play(state, { path: path });
    assert.equal(game.result(state), null);
  });
  state = game.play(state, { path: reply.slice().reverse() });
  assert.deepEqual(game.result(state), { winner: null, reason: "Same position three times" });
});

test("a capture or a man's move forgets the earlier positions", function () {
  var state = game.newGame();
  assert.equal(game.play(state, game.legalMoves(state)[0]).seen.length, 1);
});

test("every level answers with a legal move and leaves the state alone", function () {
  var state = game.newGame();
  var copy = JSON.stringify(state);
  ["easy", "medium", "hard"].forEach(function (level) {
    assert.ok(game.play(state, game.choose(state, level, { time: 50 })), level);
  });
  assert.equal(JSON.stringify(state), copy);
  assert.equal(game.choose(position(pieces([[4, 3, "a"]]), 1), "hard"), null);
});

test("the computer does not hand over a man for nothing", function () {
  // Moving to column 2 walks into the orange man; column 0 is safe.
  var state = position(pieces([[5, 1, "a"], [7, 6, "a"], [3, 3, "b"], [0, 1, "b"]]));
  ["medium", "hard"].forEach(function (level) {
    for (var i = 0; i < 5; i += 1) {
      var move = game.choose(state, level, { time: 100 });
      assert.notEqual(move.path[1], at(4, 2), level);
    }
  });
});
