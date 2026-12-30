/* The rules, with no page attached, so they can be tested. */
(function (root, factory) {
  "use strict";

  if (typeof module === "object" && module.exports) {
    module.exports = factory();
  } else {
    root.Bloom = factory();
  }
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  var SIZES = [4, 5];
  var WIN = 2048;
  var DIRECTIONS = ["left", "right", "up", "down"];

  // The cells of each row or column, listed from the edge being slid towards.
  function lines(size, direction) {
    var found = [];
    for (var a = 0; a < size; a += 1) {
      var line = [];
      for (var b = 0; b < size; b += 1) {
        var c = direction === "right" || direction === "down" ? size - 1 - b : b;
        line.push(direction === "left" || direction === "right" ? a * size + c : c * size + a);
      }
      found.push(line);
    }
    return found;
  }

  // Each tile merges at most once per slide, nearest the edge first.
  function slide(cells, size, direction) {
    var next = new Array(cells.length).fill(0);
    var moves = [];
    var gained = 0;
    var changed = false;
    lines(size, direction).forEach(function (line) {
      var filled = 0;
      var open = null; // the last tile placed, while it can still merge
      line.forEach(function (from) {
        var value = cells[from];
        if (!value) {
          return;
        }
        var to;
        if (open && open.value === value) {
          to = open.to;
          next[to] = value * 2;
          gained += value * 2;
          open.move.merged = true;
          moves.push({ from: from, to: to, merged: true });
          open = null;
          changed = true;
        } else {
          to = line[filled];
          filled += 1;
          next[to] = value;
          var move = { from: from, to: to, merged: false };
          moves.push(move);
          open = { value: value, to: to, move: move };
          changed = changed || to !== from;
        }
      });
    });
    return { cells: next, moves: moves, gained: gained, changed: changed };
  }

  // Puts a 2 (nine times in ten) or a 4 on an empty cell.
  function spawn(cells, random) {
    var pick = random || Math.random;
    var empty = [];
    cells.forEach(function (value, i) {
      if (!value) {
        empty.push(i);
      }
    });
    if (!empty.length) {
      return -1;
    }
    var index = empty[Math.floor(pick() * empty.length)];
    cells[index] = pick() < 0.9 ? 2 : 4;
    return index;
  }

  function newGame(size, random) {
    var cells = new Array(size * size).fill(0);
    spawn(cells, random);
    spawn(cells, random);
    return { size: size, cells: cells, score: 0, won: false, keepGoing: false, previous: null };
  }

  function canMove(cells, size) {
    return DIRECTIONS.some(function (direction) {
      return slide(cells, size, direction).changed;
    });
  }

  function isOver(game) {
    return !canMove(game.cells, game.size);
  }

  // Waiting on the player to choose between stopping and carrying on.
  function awaitingChoice(game) {
    return game.won && !game.keepGoing;
  }

  function snapshot(game) {
    return { cells: game.cells.slice(), score: game.score, won: game.won, keepGoing: game.keepGoing };
  }

  // Returns what happened, or null if nothing did.
  function move(game, direction, random) {
    if (DIRECTIONS.indexOf(direction) === -1 || awaitingChoice(game)) {
      return null;
    }
    var result = slide(game.cells, game.size, direction);
    if (!result.changed) {
      return null;
    }
    game.previous = snapshot(game);
    game.cells = result.cells;
    game.score += result.gained;
    var justWon = !game.won && result.cells.some(function (value) { return value >= WIN; });
    game.won = game.won || justWon;
    var spawned = spawn(game.cells, random);
    return { moves: result.moves, gained: result.gained, spawned: spawned, justWon: justWon };
  }

  // One step only.
  function undo(game) {
    var before = game.previous;
    if (!before) {
      return false;
    }
    game.cells = before.cells;
    game.score = before.score;
    game.won = before.won;
    game.keepGoing = before.keepGoing;
    game.previous = null;
    return true;
  }

  function keepGoing(game) {
    if (!awaitingChoice(game)) {
      return false;
    }
    game.keepGoing = true;
    return true;
  }

  function validBoard(saved, size) {
    return Boolean(saved) && Array.isArray(saved.cells) && saved.cells.length === size * size &&
      saved.cells.every(function (v) {
        return v === 0 || (Number.isSafeInteger(v) && v >= 2 && Number.isInteger(Math.log2(v)));
      }) &&
      saved.cells.some(Boolean) &&
      Number.isSafeInteger(saved.score) && saved.score >= 0;
  }

  function copy(saved) {
    return {
      cells: saved.cells.slice(),
      score: saved.score,
      won: saved.won === true,
      keepGoing: saved.keepGoing === true
    };
  }

  // Rebuilds a saved game, or returns null if it is not one of this size.
  function restore(saved, size) {
    if (!validBoard(saved, size)) {
      return null;
    }
    var game = copy(saved);
    game.size = size;
    game.previous = validBoard(saved.previous, size) ? copy(saved.previous) : null;
    return game;
  }

  return {
    SIZES: SIZES, WIN: WIN, slide: slide, spawn: spawn, newGame: newGame, move: move,
    undo: undo, keepGoing: keepGoing, awaitingChoice: awaitingChoice, canMove: canMove,
    isOver: isOver, restore: restore
  };
});
