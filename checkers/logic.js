/* American checkers, with no page attached: the page and the server both use it. */
(function (root, factory) {
  "use strict";

  if (typeof module === "object" && module.exports) {
    module.exports = factory();
  } else {
    root.Checkers = factory();
    // Loaded as a Worker, this file is the computer player, off the page's thread.
    if (typeof root.importScripts === "function") {
      root.onmessage = function (event) {
        var data = event.data;
        root.postMessage({ id: data.id, move: root.Checkers.choose(data.state, data.level) });
      };
    }
  }
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  /* The board is 64 characters, row by row from the top. "." is empty, "a" and
     "A" are player 0's man and king (starting at the bottom, moving up), "b"
     and "B" are player 1's. `quiet` counts half-moves since the last capture or
     man advance, and `seen` lists the positions since then, for repetition. */
  var QUIET_LIMIT = 80; // 40 moves each

  function owner(piece) {
    return piece === "." ? -1 : piece === "a" || piece === "A" ? 0 : 1;
  }

  function isKing(piece) {
    return piece === "A" || piece === "B";
  }

  function newGame() {
    var board = "";
    for (var i = 0; i < 64; i += 1) {
      var row = Math.floor(i / 8);
      var dark = (row + i % 8) % 2 === 1;
      board += !dark ? "." : row < 3 ? "b" : row > 4 ? "a" : ".";
    }
    return { board: board, turn: 0, quiet: 0, seen: [board + "0"] };
  }

  function directions(piece) {
    if (isKing(piece)) {
      return [[-1, -1], [-1, 1], [1, -1], [1, 1]];
    }
    return piece === "a" ? [[-1, -1], [-1, 1]] : [[1, -1], [1, 1]];
  }

  function offset(from, down, across) {
    var row = Math.floor(from / 8) + down;
    var column = from % 8 + across;
    return row >= 0 && row < 8 && column >= 0 && column < 8 ? row * 8 + column : -1;
  }

  function crowns(piece, square) {
    var row = Math.floor(square / 8);
    return (piece === "a" && row === 0) || (piece === "b" && row === 7);
  }

  // Every complete jump sequence from `from`. Jumped pieces stay on the board
  // until the move ends, so none can be jumped twice.
  function jumps(board, piece, start, from, path, taken, found) {
    var extended = false;
    directions(piece).forEach(function (d) {
      var over = offset(from, d[0], d[1]);
      var to = offset(from, 2 * d[0], 2 * d[1]);
      if (to < 0 || taken.indexOf(over) !== -1 || owner(board[over]) !== 1 - owner(piece) ||
          (board[to] !== "." && to !== start)) {
        return;
      }
      extended = true;
      var next = path.concat(to);
      if (crowns(piece, to)) {
        found.push({ path: next }); // being crowned ends the turn
      } else {
        jumps(board, piece, start, to, next, taken.concat(over), found);
      }
    });
    if (!extended && path.length > 1) {
      found.push({ path: path });
    }
  }

  // Squares (0-63) visited, starting square first. Captures are compulsory.
  function legalMoves(state) {
    var board = state.board;
    var captures = [];
    var steps = [];
    for (var from = 0; from < 64; from += 1) {
      var piece = board[from];
      if (owner(piece) !== state.turn) {
        continue;
      }
      jumps(board, piece, from, from, [from], [], captures);
      if (!captures.length) {
        var directionsHere = directions(piece);
        for (var i = 0; i < directionsHere.length; i += 1) {
          var to = offset(from, directionsHere[i][0], directionsHere[i][1]);
          if (to >= 0 && board[to] === ".") {
            steps.push({ path: [from, to] });
          }
        }
      }
    }
    return captures.length ? captures : steps;
  }

  // The squares a move jumps over.
  function captured(path) {
    var squares = [];
    for (var i = 1; i < path.length; i += 1) {
      if (Math.abs(Math.floor(path[i] / 8) - Math.floor(path[i - 1] / 8)) === 2) {
        squares.push((path[i] + path[i - 1]) / 2);
      }
    }
    return squares;
  }

  function result(state) {
    if (!legalMoves(state).length) {
      var left = state.board.split("").some(function (piece) { return owner(piece) === state.turn; });
      return { winner: 1 - state.turn, reason: left ? "No moves left" : "All pieces captured" };
    }
    if (times(state, state.board + state.turn) >= 3) {
      return { winner: null, reason: "Same position three times" };
    }
    if (state.quiet >= QUIET_LIMIT) {
      return { winner: null, reason: "40 moves each without progress" };
    }
    return null;
  }

  function times(state, key) {
    return (state.seen || []).filter(function (k) { return k === key; }).length;
  }

  // The board a legal move leaves, without the history.
  function after(state, path) {
    var from = path[0];
    var to = path[path.length - 1];
    var cells = state.board.split("");
    var piece = cells[from];
    var taken = captured(path);
    cells[from] = ".";
    taken.forEach(function (square) { cells[square] = "."; });
    cells[to] = crowns(piece, to) ? piece.toUpperCase() : piece;
    return {
      board: cells.join(""),
      turn: 1 - state.turn,
      quiet: taken.length || !isKing(piece) ? 0 : state.quiet + 1
    };
  }

  // `move` may be anything at all: it comes from the other browser.
  function play(state, move) {
    if (!move || !Array.isArray(move.path) || result(state)) {
      return null;
    }
    var wanted = move.path;
    var legal = legalMoves(state).filter(function (m) {
      return m.path.length === wanted.length && m.path.every(function (square, i) {
        return square === wanted[i];
      });
    })[0];
    if (!legal) {
      return null;
    }
    var next = after(state, legal.path);
    // Nothing from before a capture or a man's move can ever come back.
    next.seen = (next.quiet ? state.seen || [state.board + state.turn] : [])
      .concat(next.board + next.turn);
    return next;
  }

  /* The computer player: alpha-beta with iterative deepening and a clock. */

  // Depth, the longest to think, and how often to play any move at all.
  var LEVELS = {
    easy: { depth: 2, ms: 100, blunder: 0.3 },
    medium: { depth: 4, ms: 400, blunder: 0 },
    hard: { depth: 30, ms: 1200, blunder: 0 }
  };

  function evaluate(s) {
    var total = [0, 0];
    var spots = [[], []];
    for (var i = 0; i < 64; i += 1) {
      var letter = s.board[i];
      if (letter === ".") {
        continue;
      }
      var side = letter.toLowerCase() === "a" ? 0 : 1;
      var r = Math.floor(i / 8);
      var c = i % 8;
      var value;
      if (letter === "A" || letter === "B") {
        value = 160 + (r > 1 && r < 6 && c > 1 && c < 6 ? 8 : 0);
      } else {
        var advance = side === 0 ? 7 - r : r;
        value = 100 + 3 * advance + (advance === 0 ? 8 : 0) + (c > 1 && c < 6 ? 4 : 0);
      }
      total[side] += value;
      spots[side].push([r, c]);
    }
    var lead = total[s.turn] - total[1 - s.turn];
    // Ahead with few pieces left: close in, or the game drifts to a draw.
    if (spots[0].length + spots[1].length <= 8 && lead !== 0) {
      var distance = 0;
      spots[0].forEach(function (p) {
        spots[1].forEach(function (q) {
          distance += Math.max(Math.abs(p[0] - q[0]), Math.abs(p[1] - q[1]));
        });
      });
      distance /= spots[0].length * spots[1].length || 1;
      lead -= (lead > 0 ? 4 : -4) * distance;
    }
    return lead;
  }

  var TIMEOUT = {};

  function search(s, depth, alpha, beta, ply, deadline) {
    if (Date.now() > deadline) {
      throw TIMEOUT;
    }
    var options = legalMoves(s);
    if (!options.length) {
      return ply - 100000;
    }
    if (s.quiet >= 80) {
      return 0;
    }
    // Never stop in the middle of an exchange.
    if (depth <= 0 && !captured(options[0].path).length) {
      return evaluate(s);
    }
    for (var i = 0; i < options.length; i += 1) {
      var value = -search(after(s, options[i].path), depth - 1, -beta, -alpha, ply + 1, deadline);
      if (value >= beta) {
        return value;
      }
      alpha = Math.max(alpha, value);
    }
    return alpha;
  }

  function choose(state, level, settings) {
    var setup = LEVELS[level] || LEVELS.medium;
    var random = (settings && settings.random) || Math.random;
    var options = result(state) ? [] : legalMoves(state);
    if (!options.length) {
      return null;
    }
    for (var i = options.length - 1; i > 0; i -= 1) {
      var j = Math.floor(random() * (i + 1));
      var swap = options[i];
      options[i] = options[j];
      options[j] = swap;
    }
    if (options.length === 1 || random() < setup.blunder) {
      return options[0];
    }
    var deadline = Date.now() + ((settings && settings.time) || setup.ms);
    var best = options[0];
    try {
      for (var depth = 1; depth <= setup.depth; depth += 1) {
        var alpha = -Infinity;
        var found = null;
        for (var n = 0; n < options.length; n += 1) {
          var next = after(state, options[n].path);
          var before = times(state, next.board + next.turn);
          var value = before >= 2 ? 0
            : -search(next, depth - 1, -Infinity, before ? Infinity : -alpha, 1, deadline);
          // Going back to an old position is no progress when ahead.
          if (before === 1 && value > 0) {
            value = Math.max(0, value - 30);
          }
          if (value > alpha) {
            alpha = value;
            found = options[n];
          }
        }
        best = found;
        // Look at the favourite first next time, which prunes far more.
        options.splice(options.indexOf(best), 1);
        options.unshift(best);
      }
    } catch (error) {
      if (error !== TIMEOUT) {
        throw error;
      }
    }
    return best;
  }

  return {
    choose: choose,
    captured: captured,
    newGame: newGame,
    legalMoves: legalMoves,
    play: play,
    result: result
  };
});
