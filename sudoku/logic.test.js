var test = require("node:test");
var assert = require("node:assert/strict");
var sudoku = require("./logic");

// Repeatable randomness, so a failure can be run again.
function seeded(seed) {
  return function () {
    seed = (seed * 48271) % 2147483647;
    return seed / 2147483647;
  };
}

function blank(game) {
  return game.puzzle.indexOf(0);
}

test("every level gives a puzzle with exactly one solution", function () {
  Object.keys(sudoku.LEVELS).forEach(function (level) {
    for (var seed = 1; seed <= 15; seed += 1) {
      var made = sudoku.generate(level, seeded(seed * 977));
      var answers = sudoku.solve(made.puzzle, 2);
      assert.equal(answers.length, 1, level + " " + seed);
      assert.deepEqual(answers[0], made.solution);
      assert.equal(sudoku.conflicts(made.solution).some(Boolean), false);
      assert.ok(made.puzzle.filter(Boolean).length >= sudoku.LEVELS[level].clues);
    }
  });
});

test("easy and medium fall to singles, hard does not", function () {
  for (var seed = 1; seed <= 15; seed += 1) {
    assert.ok(sudoku.solvableBySingles(sudoku.generate("easy", seeded(seed)).puzzle));
    assert.ok(sudoku.solvableBySingles(sudoku.generate("medium", seeded(seed)).puzzle));
    assert.ok(!sudoku.solvableBySingles(sudoku.generate("hard", seeded(seed * 31)).puzzle));
  }
});

test("harder levels give fewer clues", function () {
  var counts = ["easy", "medium", "hard"].map(function (level) {
    return sudoku.generate(level, seeded(5)).puzzle.filter(Boolean).length;
  });
  assert.ok(counts[0] > counts[1] && counts[1] > counts[2], counts.join());
});

test("an empty grid has many solutions and a clashing one has none", function () {
  var empty = new Array(81).fill(0);
  assert.equal(sudoku.solve(empty, 2).length, 2);
  empty[0] = empty[1] = 5;
  assert.equal(sudoku.solve(empty, 2).length, 0);
});

test("conflicts mark both cells, in rows, columns and boxes", function () {
  [[0, 8], [0, 72], [0, 20]].forEach(function (pair) {
    var values = new Array(81).fill(0);
    values[pair[0]] = values[pair[1]] = 3;
    var marked = sudoku.conflicts(values);
    assert.equal(marked.filter(Boolean).length, 2);
    assert.ok(marked[pair[0]] && marked[pair[1]]);
  });
  var apart = new Array(81).fill(0);
  apart[0] = apart[40] = 3;
  assert.equal(sudoku.conflicts(apart).some(Boolean), false);
});

test("clues cannot be changed", function () {
  var game = sudoku.newGame("easy", seeded(2));
  var clue = game.puzzle.findIndex(Boolean);
  assert.equal(sudoku.place(game, clue, game.puzzle[clue] % 9 + 1), false);
  assert.equal(sudoku.erase(game, clue), false);
  assert.equal(sudoku.note(game, clue, 1), false);
  assert.equal(game.history.length, 0);
});

test("placing a digit clears it from peers' notes, and undo brings them back", function () {
  var game = sudoku.newGame("hard", seeded(3));
  var cell = blank(game);
  var peer = sudoku.PEERS[cell].find(function (i) { return !game.puzzle[i]; });
  sudoku.note(game, peer, 4);
  sudoku.note(game, peer, 7);
  sudoku.note(game, cell, 2);
  assert.ok(sudoku.place(game, cell, 4));
  assert.deepEqual(sudoku.digitsIn(game.notes[peer]), [7]);
  assert.equal(game.notes[cell], 0);
  assert.equal(sudoku.undo(game), cell);
  assert.equal(game.values[cell], 0);
  assert.deepEqual(sudoku.digitsIn(game.notes[peer]), [4, 7]);
  assert.deepEqual(sudoku.digitsIn(game.notes[cell]), [2]);
});

test("moves that change nothing leave nothing to undo", function () {
  var game = sudoku.newGame("easy", seeded(4));
  var cell = blank(game);
  assert.equal(sudoku.erase(game, cell), false);
  assert.equal(sudoku.undo(game), -1);
  sudoku.place(game, cell, 1);
  assert.equal(sudoku.place(game, cell, 1), false);
  assert.equal(sudoku.note(game, cell, 2), false);
  assert.equal(game.history.length, 1);
});

test("the last correct digit solves it and locks the board", function () {
  var game = sudoku.newGame("easy", seeded(6));
  game.puzzle.forEach(function (clue, i) {
    if (!clue) {
      assert.equal(sudoku.solved(game), false);
      sudoku.place(game, i, game.solution[i]);
    }
  });
  assert.ok(sudoku.solved(game));
  assert.equal(sudoku.undo(game), -1);
  assert.equal(sudoku.erase(game, blank(game)), false);
  assert.equal(sudoku.remaining(game, 5), 0);
});

test("a saved game comes back, a damaged one does not", function () {
  var game = sudoku.newGame("medium", seeded(7));
  var cell = blank(game);
  sudoku.note(game, cell, 9);
  sudoku.place(game, cell, 9);
  game.time = 12.5;
  assert.deepEqual(sudoku.restore(JSON.stringify(game)), game);
  [null, "", "{", "null", "[]", "{}"].forEach(function (text) {
    assert.equal(sudoku.restore(text), null);
  });
  [
    { level: "toString" }, { values: [1] }, { time: -1 }, { history: [[[99, 0, 0]]] },
    { history: [null] }, { puzzle: game.solution.map(function (n) { return n % 9 + 1; }) },
    { solution: new Array(81).fill(1) }
  ].forEach(function (damage) {
    assert.equal(sudoku.restore(JSON.stringify(Object.assign({}, game, damage))), null);
  });
});

test("the clock reads minutes and seconds", function () {
  assert.equal(sudoku.clock(0), "0:00");
  assert.equal(sudoku.clock(65.9), "1:05");
  assert.equal(sudoku.clock(3725), "1:02:05");
});

test("a hint fills the chosen square, fixes a mistake, and survives saving", function () {
  var game = sudoku.newGame("hard", seeded(9));
  var cell = blank(game);
  assert.equal(sudoku.hint(game, cell), cell);
  assert.equal(game.values[cell], game.solution[cell]);
  var other = game.values.indexOf(0);
  sudoku.place(game, other, game.solution[other] % 9 + 1);
  // The chosen square is already right, so the wrong entry is mended instead.
  assert.equal(sudoku.hint(game, cell), other);
  assert.equal(game.values[other], game.solution[other]);
  assert.equal(game.hints, 2);
  assert.equal(sudoku.restore(JSON.stringify(game)).hints, 2);
  while (!sudoku.solved(game)) {
    assert.ok(sudoku.hint(game, 0) >= 0);
  }
  assert.equal(sudoku.hint(game, 0), -1);
});
