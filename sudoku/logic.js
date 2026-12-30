/* The rules, with no page attached, so they can be tested. */
(function (root, factory) {
  "use strict";

  if (typeof module === "object" && module.exports) {
    module.exports = factory();
  } else {
    root.Sudoku = factory();
  }
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  // Easy and medium can be finished by singles alone; hard cannot.
  var LEVELS = {
    easy: { clues: 40 },
    medium: { clues: 32 },
    hard: { clues: 22 }
  };
  var ALL = 511; // one bit for each digit, 1 to 9

  var UNITS = [];
  var PEERS = [];
  (function () {
    var i, n, row, column, box;
    for (n = 0; n < 9; n += 1) {
      row = [];
      column = [];
      box = [];
      for (i = 0; i < 9; i += 1) {
        row.push(n * 9 + i);
        column.push(i * 9 + n);
        box.push((Math.floor(n / 3) * 3 + Math.floor(i / 3)) * 9 + (n % 3) * 3 + (i % 3));
      }
      UNITS.push(row, column, box);
    }
    for (i = 0; i < 81; i += 1) {
      var found = [];
      UNITS.forEach(function (unit) {
        if (unit.indexOf(i) !== -1) {
          unit.forEach(function (j) {
            if (j !== i && found.indexOf(j) === -1) {
              found.push(j);
            }
          });
        }
      });
      PEERS.push(found);
    }
  })();

  function shuffle(list, random) {
    for (var i = list.length - 1; i > 0; i -= 1) {
      var at = Math.floor(random() * (i + 1));
      var held = list[i];
      list[i] = list[at];
      list[at] = held;
    }
    return list;
  }

  function candidates(values, index) {
    var mask = ALL;
    var peers = PEERS[index];
    for (var i = 0; i < peers.length; i += 1) {
      if (values[peers[i]]) {
        mask &= ~(1 << (values[peers[i]] - 1));
      }
    }
    return mask;
  }

  function digitsIn(mask) {
    var digits = [];
    for (var d = 1; d <= 9; d += 1) {
      if (mask & (1 << (d - 1))) {
        digits.push(d);
      }
    }
    return digits;
  }

  // Which cells clash with another in their row, column or box.
  function conflicts(values) {
    return values.map(function (value, i) {
      return Boolean(value) && PEERS[i].some(function (j) { return values[j] === value; });
    });
  }

  // Depth first, always on the tightest cell. Stops once `limit` answers are found.
  function search(values, limit, random, found) {
    var best = -1;
    var bestDigits = null;
    for (var i = 0; i < 81; i += 1) {
      if (values[i]) {
        continue;
      }
      var digits = digitsIn(candidates(values, i));
      if (!digits.length) {
        return;
      }
      if (!bestDigits || digits.length < bestDigits.length) {
        best = i;
        bestDigits = digits;
        if (digits.length === 1) {
          break;
        }
      }
    }
    if (best < 0) {
      found.push(values.slice());
      return;
    }
    if (random) {
      shuffle(bestDigits, random);
    }
    for (var n = 0; n < bestDigits.length && found.length < limit; n += 1) {
      values[best] = bestDigits[n];
      search(values, limit, random, found);
    }
    values[best] = 0;
  }

  // Up to `limit` solutions of a grid (81 numbers, 0 for empty).
  function solve(values, limit, random) {
    var found = [];
    if (!conflicts(values).some(Boolean)) {
      search(values.slice(), limit || 1, random, found);
    }
    return found;
  }

  // True if naked and hidden singles are enough to finish it.
  function solvableBySingles(puzzle) {
    var values = puzzle.slice();
    var moved = true;
    function hidden(unit) {
      for (var d = 1; d <= 9; d += 1) {
        var places = unit.filter(function (i) {
          return !values[i] && candidates(values, i) & (1 << (d - 1));
        });
        if (places.length === 1) {
          values[places[0]] = d;
          moved = true;
        }
      }
    }
    while (moved) {
      moved = false;
      for (var i = 0; i < 81; i += 1) {
        if (!values[i]) {
          var digits = digitsIn(candidates(values, i));
          if (digits.length === 1) {
            values[i] = digits[0];
            moved = true;
          }
        }
      }
      if (!moved) {
        UNITS.forEach(hidden);
      }
    }
    return values.every(Boolean);
  }

  // Takes clues away in pairs, opposite each other, while the answer stays unique.
  function carve(solution, clues, keep, random) {
    var puzzle = solution.slice();
    var order = [];
    for (var i = 0; i <= 40; i += 1) {
      order.push(i);
    }
    shuffle(order, random);
    var left = 81;
    order.forEach(function (index) {
      var pair = index === 40 ? [40] : [index, 80 - index];
      if (left - pair.length < clues) {
        return;
      }
      var saved = pair.map(function (j) { return puzzle[j]; });
      pair.forEach(function (j) { puzzle[j] = 0; });
      if (solve(puzzle, 2).length === 1 && keep(puzzle)) {
        left -= pair.length;
      } else {
        pair.forEach(function (j, n) { puzzle[j] = saved[n]; });
      }
    });
    return puzzle;
  }

  function generate(level, random) {
    var pick = random || Math.random;
    var clues = LEVELS[level].clues;
    var hard = level === "hard";
    var keep = hard ? function () { return true; } : solvableBySingles;
    var puzzle, solution;
    // A few hard grids give way to singles; draw again when one does.
    for (var tries = 0; tries < (hard ? 30 : 1); tries += 1) {
      solution = solve(new Array(81).fill(0), 1, pick)[0];
      puzzle = carve(solution, clues, keep, pick);
      if (!hard || !solvableBySingles(puzzle)) {
        break;
      }
    }
    return { puzzle: puzzle, solution: solution };
  }

  // notes[i] is a bit mask of pencilled digits. history holds what each move replaced.
  function newGame(level, random) {
    var made = generate(level, random);
    return {
      level: level,
      puzzle: made.puzzle,
      solution: made.solution,
      values: made.puzzle.slice(),
      notes: new Array(81).fill(0),
      history: [],
      time: 0
    };
  }

  function solved(game) {
    return game.values.every(function (value, i) { return value === game.solution[i]; });
  }

  function editable(game, index) {
    return index >= 0 && index < 81 && !game.puzzle[index] && !solved(game);
  }

  function before(game, index) {
    return [index, game.values[index], game.notes[index]];
  }

  // Writes a digit, and rubs that digit out of the notes it now rules out.
  function place(game, index, digit) {
    if (!editable(game, index) || game.values[index] === digit) {
      return false;
    }
    var bit = 1 << (digit - 1);
    var step = [before(game, index)];
    PEERS[index].forEach(function (j) {
      if (game.notes[j] & bit) {
        step.push(before(game, j));
        game.notes[j] &= ~bit;
      }
    });
    game.values[index] = digit;
    game.notes[index] = 0;
    game.history.push(step);
    return true;
  }

  function note(game, index, digit) {
    if (!editable(game, index) || game.values[index]) {
      return false;
    }
    game.history.push([before(game, index)]);
    game.notes[index] ^= 1 << (digit - 1);
    return true;
  }

  function erase(game, index) {
    if (!editable(game, index) || (!game.values[index] && !game.notes[index])) {
      return false;
    }
    game.history.push([before(game, index)]);
    game.values[index] = 0;
    game.notes[index] = 0;
    return true;
  }

  // Returns the square it went back on, or -1.
  function undo(game) {
    if (solved(game) || !game.history.length) {
      return -1;
    }
    var step = game.history.pop();
    step.forEach(function (was) {
      game.values[was[0]] = was[1];
      game.notes[was[0]] = was[2];
    });
    return step[0][0];
  }

  // Fills in one right answer: the chosen square if it still needs one, else a
  // wrong entry, else the easiest empty square. Returns the square, or -1.
  function hint(game, index) {
    if (solved(game)) {
      return -1;
    }
    var open = game.values.map(function (value, i) { return i; })
      .filter(function (i) { return game.values[i] !== game.solution[i]; });
    var at = open.indexOf(index) !== -1 ? index : [
      function (i) { return game.values[i]; },
      function (i) { return digitsIn(candidates(game.values, i)).length === 1; }
    ].reduce(function (found, wanted) {
      return found !== undefined ? found : open.filter(wanted)[0];
    }, undefined);
    if (at === undefined) {
      at = open[0];
    }
    place(game, at, game.solution[at]);
    game.hints = (game.hints || 0) + 1;
    return at;
  }

  function remaining(game, digit) {
    var used = game.values.filter(function (value) { return value === digit; }).length;
    return Math.max(0, 9 - used);
  }

  function isWhole(number, low, high) {
    return typeof number === "number" && number % 1 === 0 && number >= low && number <= high;
  }

  function isGrid(list, high) {
    return Array.isArray(list) && list.length === 81 &&
      list.every(function (n) { return isWhole(n, 0, high); });
  }

  // A saved game back from text, or null if it cannot be trusted.
  function restore(text) {
    var game;
    try {
      game = JSON.parse(text);
    } catch (error) {
      return null;
    }
    var sound = game && LEVELS.hasOwnProperty(game.level) &&
      isGrid(game.puzzle, 9) && isGrid(game.solution, 9) && isGrid(game.values, 9) &&
      isGrid(game.notes, ALL) && game.solution.every(Boolean) &&
      !conflicts(game.solution).some(Boolean) &&
      game.puzzle.every(function (clue, i) {
        return !clue || (clue === game.solution[i] && game.values[i] === clue);
      }) &&
      (game.hints === undefined || isWhole(game.hints, 0, 1e6)) &&
      typeof game.time === "number" && game.time >= 0 && isFinite(game.time) &&
      Array.isArray(game.history) && game.history.every(function (step) {
        return Array.isArray(step) && step.length > 0 && step.every(function (was) {
          return Array.isArray(was) && isWhole(was[0], 0, 80) && !game.puzzle[was[0]] &&
            isWhole(was[1], 0, 9) && isWhole(was[2], 0, ALL);
        });
      });
    return sound ? game : null;
  }

  function clock(seconds) {
    var whole = Math.floor(seconds);
    var hours = Math.floor(whole / 3600);
    var minutes = Math.floor(whole / 60) % 60;
    var rest = ("0" + (whole % 60)).slice(-2);
    return hours ? hours + ":" + ("0" + minutes).slice(-2) + ":" + rest : minutes + ":" + rest;
  }

  return {
    LEVELS: LEVELS, PEERS: PEERS, UNITS: UNITS, digitsIn: digitsIn, conflicts: conflicts,
    solve: solve, solvableBySingles: solvableBySingles, generate: generate, newGame: newGame,
    solved: solved, place: place, note: note, erase: erase, undo: undo,
    hint: hint, remaining: remaining, restore: restore, clock: clock
  };
});
