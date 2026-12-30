/* The rules and the computer player, with no page attached. The server uses
   newGame, legalMoves, play and result as the referee.
   Squares run 0 (a8) to 63 (h1). Upper case is White (player 0). */
(function (root, factory) {
  "use strict";

  if (typeof module === "object" && module.exports) {
    module.exports = factory();
  } else {
    root.Chess = factory();
    // Loaded as a Worker, this file is the computer player, off the page's thread.
    if (typeof root.importScripts === "function") {
      root.onmessage = function (event) {
        var data = event.data;
        root.postMessage({ id: data.id, move: root.Chess.choose(data.state, data.level) });
      };
    }
  }
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  var START = "rnbqkbnr" + "pppppppp" + "................................" +
    "PPPPPPPP" + "RNBQKBNR";
  var PROMOTIONS = ["q", "r", "b", "n"];

  function targets(steps) {
    var table = [];
    for (var square = 0; square < 64; square += 1) {
      var found = [];
      for (var i = 0; i < steps.length; i += 1) {
        var r = (square >> 3) + steps[i][0];
        var c = (square & 7) + steps[i][1];
        if (r >= 0 && r < 8 && c >= 0 && c < 8) {
          found.push(r * 8 + c);
        }
      }
      table.push(found);
    }
    return table;
  }

  function rays(steps) {
    var table = [];
    for (var square = 0; square < 64; square += 1) {
      table.push(steps.map(function (step) {
        var ray = [];
        var r = (square >> 3) + step[0];
        var c = (square & 7) + step[1];
        while (r >= 0 && r < 8 && c >= 0 && c < 8) {
          ray.push(r * 8 + c);
          r += step[0];
          c += step[1];
        }
        return ray;
      }));
    }
    return table;
  }

  var STRAIGHT = [[-1, 0], [1, 0], [0, -1], [0, 1]];
  var DIAGONAL = [[-1, -1], [-1, 1], [1, -1], [1, 1]];
  var KNIGHT = targets([[-2, -1], [-2, 1], [-1, -2], [-1, 2], [1, -2], [1, 2], [2, -1], [2, 1]]);
  var KING = targets(STRAIGHT.concat(DIAGONAL));
  var ROOK_RAYS = rays(STRAIGHT);
  var BISHOP_RAYS = rays(DIAGONAL);
  // Where a pawn of each colour captures.
  var PAWN = [targets([[-1, -1], [-1, 1]]), targets([[1, -1], [1, 1]])];

  function colorOf(piece) {
    return piece === "." ? -1 : piece < "a" ? 0 : 1;
  }

  // The working form of a state: the board as an array that can be changed.
  function toPosition(state) {
    var board = state.board.split("");
    return {
      board: board,
      kings: [board.indexOf("K"), board.indexOf("k")],
      turn: state.turn,
      castle: state.castle,
      ep: state.ep,
      half: state.half
    };
  }

  function slides(board, rayList, by, first, second) {
    for (var i = 0; i < 4; i += 1) {
      var ray = rayList[i];
      for (var j = 0; j < ray.length; j += 1) {
        var piece = board[ray[j]];
        if (piece !== ".") {
          if (piece === first || piece === second) {
            return true;
          }
          break;
        }
      }
    }
    return false;
  }

  function attacked(board, square, by) {
    var white = by === 0;
    var i;
    // A pawn attacks this square if it sits where the other colour would capture.
    var from = PAWN[1 - by][square];
    for (i = 0; i < from.length; i += 1) {
      if (board[from[i]] === (white ? "P" : "p")) {
        return true;
      }
    }
    for (i = 0; i < KNIGHT[square].length; i += 1) {
      if (board[KNIGHT[square][i]] === (white ? "N" : "n")) {
        return true;
      }
    }
    for (i = 0; i < KING[square].length; i += 1) {
      if (board[KING[square][i]] === (white ? "K" : "k")) {
        return true;
      }
    }
    return slides(board, ROOK_RAYS[square], by, white ? "R" : "r", white ? "Q" : "q") ||
      slides(board, BISHOP_RAYS[square], by, white ? "B" : "b", white ? "Q" : "q");
  }

  function inCheck(position, color) {
    return attacked(position.board, position.kings[color], 1 - color);
  }

  // Moves by the rules of the pieces, some of which may leave the king in check.
  function pseudo(position) {
    var board = position.board;
    var turn = position.turn;
    var moves = [];

    function add(from, to) {
      moves.push({ from: from, to: to });
    }

    function addPawn(from, to) {
      if (to < 8 || to > 55) {
        for (var i = 0; i < 4; i += 1) {
          moves.push({ from: from, to: to, promotion: PROMOTIONS[i] });
        }
      } else {
        add(from, to);
      }
    }

    function steps(from, list) {
      for (var i = 0; i < list.length; i += 1) {
        if (colorOf(board[list[i]]) !== turn) {
          add(from, list[i]);
        }
      }
    }

    function slide(from, rayList) {
      for (var i = 0; i < 4; i += 1) {
        var ray = rayList[i];
        for (var j = 0; j < ray.length; j += 1) {
          var color = colorOf(board[ray[j]]);
          if (color !== turn) {
            add(from, ray[j]);
          }
          if (color !== -1) {
            break;
          }
        }
      }
    }

    function castle(from) {
      var home = turn === 0 ? 60 : 4;
      var rook = turn === 0 ? "R" : "r";
      var other = 1 - turn;
      if (from !== home || attacked(board, home, other)) {
        return;
      }
      if (position.castle.indexOf(turn === 0 ? "K" : "k") !== -1 &&
          board[home + 1] === "." && board[home + 2] === "." && board[home + 3] === rook &&
          !attacked(board, home + 1, other) && !attacked(board, home + 2, other)) {
        add(home, home + 2);
      }
      if (position.castle.indexOf(turn === 0 ? "Q" : "q") !== -1 &&
          board[home - 1] === "." && board[home - 2] === "." && board[home - 3] === "." &&
          board[home - 4] === rook &&
          !attacked(board, home - 1, other) && !attacked(board, home - 2, other)) {
        add(home, home - 2);
      }
    }

    for (var from = 0; from < 64; from += 1) {
      var piece = board[from];
      if (colorOf(piece) !== turn) {
        continue;
      }
      switch (piece.toLowerCase()) {
        case "p":
          var forward = turn === 0 ? -8 : 8;
          var one = from + forward;
          if (board[one] === ".") {
            addPawn(from, one);
            var startRow = turn === 0 ? 6 : 1;
            if ((from >> 3) === startRow && board[one + forward] === ".") {
              add(from, one + forward);
            }
          }
          var takes = PAWN[turn][from];
          for (var i = 0; i < takes.length; i += 1) {
            if (colorOf(board[takes[i]]) === 1 - turn || takes[i] === position.ep) {
              addPawn(from, takes[i]);
            }
          }
          break;
        case "n":
          steps(from, KNIGHT[from]);
          break;
        case "b":
          slide(from, BISHOP_RAYS[from]);
          break;
        case "r":
          slide(from, ROOK_RAYS[from]);
          break;
        case "q":
          slide(from, ROOK_RAYS[from]);
          slide(from, BISHOP_RAYS[from]);
          break;
        default:
          steps(from, KING[from]);
          castle(from);
      }
    }
    return moves;
  }

  function loseCastle(rights, square) {
    var lost = square === 60 ? "KQ" : square === 4 ? "kq" : square === 63 ? "K" :
      square === 56 ? "Q" : square === 7 ? "k" : square === 0 ? "q" : "";
    for (var i = 0; i < lost.length; i += 1) {
      rights = rights.replace(lost[i], "");
    }
    return rights;
  }

  // Applies a move in place and returns what unmake needs.
  function make(position, move) {
    var board = position.board;
    var from = move.from;
    var to = move.to;
    var piece = board[from];
    var turn = position.turn;
    var pawn = piece === "P" || piece === "p";
    var king = piece === "K" || piece === "k";
    var at = pawn && to === position.ep ? to + (turn === 0 ? 8 : -8) : to;
    var undo = {
      piece: piece, captured: board[at], at: at,
      castle: position.castle, ep: position.ep, half: position.half
    };
    board[at] = ".";
    board[from] = ".";
    board[to] = move.promotion
      ? (turn === 0 ? move.promotion.toUpperCase() : move.promotion)
      : piece;
    if (king) {
      position.kings[turn] = to;
      if (to - from === 2) {
        board[from + 1] = board[from + 3];
        board[from + 3] = ".";
      } else if (from - to === 2) {
        board[from - 1] = board[from - 4];
        board[from - 4] = ".";
      }
    }
    if (position.castle) {
      position.castle = loseCastle(loseCastle(position.castle, from), to);
    }
    position.ep = pawn && Math.abs(to - from) === 16 ? (from + to) / 2 : -1;
    position.half = pawn || undo.captured !== "." ? 0 : position.half + 1;
    position.turn = 1 - turn;
    return undo;
  }

  function unmake(position, move, undo) {
    var board = position.board;
    var from = move.from;
    var to = move.to;
    var turn = 1 - position.turn;
    board[to] = ".";
    board[from] = undo.piece;
    board[undo.at] = undo.captured;
    if (undo.piece === "K" || undo.piece === "k") {
      position.kings[turn] = from;
      if (to - from === 2) {
        board[from + 3] = board[from + 1];
        board[from + 1] = ".";
      } else if (from - to === 2) {
        board[from - 4] = board[from - 1];
        board[from - 1] = ".";
      }
    }
    position.castle = undo.castle;
    position.ep = undo.ep;
    position.half = undo.half;
    position.turn = turn;
  }

  function legal(position) {
    var color = position.turn;
    return pseudo(position).filter(function (move) {
      var undo = make(position, move);
      var safe = !inCheck(position, color);
      unmake(position, move, undo);
      return safe;
    });
  }

  // En passant only counts towards repetition when it can really be played.
  function realEp(position) {
    if (position.ep < 0) {
      return -1;
    }
    var usable = legal(position).some(function (move) {
      var piece = position.board[move.from];
      return move.to === position.ep && (piece === "P" || piece === "p");
    });
    return usable ? position.ep : -1;
  }

  function keyOf(position) {
    return position.board.join("") + position.turn + position.castle + "," + position.ep;
  }

  function toState(position, seen) {
    var key = keyOf(position);
    return {
      board: position.board.join(""),
      turn: position.turn,
      castle: position.castle,
      ep: position.ep,
      half: position.half,
      // Positions since the last capture or pawn move; none earlier can recur.
      seen: position.half === 0 ? [key] : seen.concat(key)
    };
  }

  function newGame() {
    var position = toPosition({ board: START, turn: 0, castle: "KQkq", ep: -1, half: 0 });
    return toState(position, []);
  }

  function insufficient(board) {
    var knights = 0;
    var shades = [0, 0];
    for (var i = 0; i < 64; i += 1) {
      var piece = board[i].toLowerCase();
      if (piece === "p" || piece === "r" || piece === "q") {
        return false;
      }
      if (piece === "n") {
        knights += 1;
      } else if (piece === "b") {
        shades[((i >> 3) + i) & 1] += 1;
      }
    }
    var bishops = shades[0] + shades[1];
    // A lone knight, or any number of bishops that all share one colour.
    return knights ? knights === 1 && !bishops : !(shades[0] && shades[1]);
  }

  function result(state) {
    var position = toPosition(state);
    if (!legal(position).length) {
      return inCheck(position, position.turn)
        ? { winner: 1 - position.turn, reason: "Checkmate" }
        : { winner: null, reason: "Stalemate" };
    }
    if (insufficient(position.board)) {
      return { winner: null, reason: "Insufficient material" };
    }
    if (state.half >= 100) {
      return { winner: null, reason: "Fifty-move rule" };
    }
    var key = state.seen[state.seen.length - 1];
    var times = state.seen.filter(function (k) { return k === key; }).length;
    return times >= 3 ? { winner: null, reason: "Threefold repetition" } : null;
  }

  function legalMoves(state) {
    return result(state) ? [] : legal(toPosition(state));
  }

  function play(state, move) {
    if (!move || typeof move !== "object") {
      return null;
    }
    var found = legalMoves(state).filter(function (m) {
      return m.from === move.from && m.to === move.to && m.promotion === move.promotion;
    })[0];
    if (!found) {
      return null;
    }
    var position = toPosition(state);
    make(position, found);
    position.ep = realEp(position);
    return toState(position, state.seen);
  }

  function inCheckState(state) {
    return inCheck(toPosition(state), state.turn);
  }

  // Counts the move tree, the standard test of a move generator.
  function perft(state, depth) {
    var position = toPosition(state);
    function count(left) {
      if (!left) {
        return 1;
      }
      var moves = legal(position);
      if (left === 1) {
        return moves.length;
      }
      var total = 0;
      for (var i = 0; i < moves.length; i += 1) {
        var undo = make(position, moves[i]);
        total += count(left - 1);
        unmake(position, moves[i], undo);
      }
      return total;
    }
    return count(depth);
  }

  /* The computer player: alpha-beta with iterative deepening and a clock. */

  var VALUES = { p: 100, n: 320, b: 330, r: 500, q: 900, k: 0 };
  var MATE = 100000;
  var LEVELS = {
    // noise blurs the scores so weaker levels do not always find the best move.
    easy: { depth: 1, time: 200, noise: 160, quiet: false },
    medium: { depth: 3, time: 500, noise: 20, quiet: true },
    hard: { depth: 20, time: 1200, noise: 0, quiet: true }
  };

  function evaluate(position) {
    var board = position.board;
    var score = 0;
    var heavy = 0;
    var i;
    for (i = 0; i < 64; i += 1) {
      var lower = board[i].toLowerCase();
      if (lower === "q" || lower === "r" || lower === "b" || lower === "n") {
        heavy += VALUES[lower];
      }
    }
    var endgame = heavy <= 2600;
    for (i = 0; i < 64; i += 1) {
      var piece = board[i];
      if (piece === ".") {
        continue;
      }
      var color = colorOf(piece);
      var type = piece.toLowerCase();
      var row = color === 0 ? i >> 3 : 7 - (i >> 3); // 7 is home
      var column = i & 7;
      // 0 in the corners, 6 in the middle.
      var center = 7 - Math.abs(2 * column - 7) / 2 - Math.abs(2 * row - 7) / 2 - 1;
      var value = VALUES[type];
      if (type === "p") {
        value += (6 - row) * (endgame ? 14 : 6) + (column > 1 && column < 6 ? center * 4 : 0);
      } else if (type === "n") {
        value += center * 9 - (row === 7 ? 15 : 0);
      } else if (type === "b") {
        value += center * 5 - (row === 7 ? 15 : 0);
      } else if (type === "r") {
        value += row === 1 ? 20 : 0;
      } else if (type === "q") {
        value += center * 2;
      } else if (endgame) {
        value += center * 10;
      } else {
        value += (row === 7 ? 20 : row * 5 - 40) + (column < 3 || column > 5 ? 20 : -10);
      }
      score += color === 0 ? value : -value;
    }
    score += mopUp(position);
    return position.turn === 0 ? score : -score;
  }

  // With the other side all but bare, drive its king to the edge and bring ours up.
  // Without this a won ending drifts into the fifty-move rule.
  function mopUp(position) {
    var material = [0, 0];
    for (var i = 0; i < 64; i += 1) {
      if (position.board[i] !== ".") {
        material[colorOf(position.board[i])] += VALUES[position.board[i].toLowerCase()];
      }
    }
    var strong = material[0] >= material[1] ? 0 : 1;
    if (material[1 - strong] > 330 || material[strong] - material[1 - strong] < 400) {
      return 0;
    }
    var weak = position.kings[1 - strong];
    var near = position.kings[strong];
    var edge = Math.abs(2 * (weak & 7) - 7) + Math.abs(2 * (weak >> 3) - 7);
    var apart = Math.abs((weak & 7) - (near & 7)) + Math.abs((weak >> 3) - (near >> 3));
    var bonus = edge * 10 + (14 - apart) * 8;
    return strong === 0 ? bonus : -bonus;
  }

  // Likely good moves first, so alpha-beta can cut the rest.
  function order(position, moves) {
    var board = position.board;
    function rank(move) {
      var target = board[move.to];
      var gain = target === "." ? 0 : 10 * VALUES[target.toLowerCase()] + 1000 -
        VALUES[board[move.from].toLowerCase()] / 10;
      return gain + (move.promotion ? VALUES[move.promotion] : 0);
    }
    return moves.sort(function (a, b) { return rank(b) - rank(a); });
  }

  function choose(state, level, options) {
    var setup = LEVELS[level] || LEVELS.medium;
    var random = (options && options.random) || Math.random;
    var roots = legalMoves(state);
    if (!roots.length) {
      return null;
    }
    var position = toPosition(state);
    var deadline = Date.now() + ((options && options.time) || setup.time);
    var nodes = 0;
    var timed = false;
    var TIMEOUT = {};

    function tick() {
      nodes += 1;
      if (timed && (nodes & 511) === 0 && Date.now() > deadline) {
        throw TIMEOUT;
      }
    }

    // Plays out captures so a search never stops halfway through an exchange.
    function quiesce(alpha, beta, left) {
      tick();
      var best = evaluate(position);
      if (!setup.quiet || best >= beta || !left) {
        return best;
      }
      alpha = Math.max(alpha, best);
      var color = position.turn;
      var moves = order(position, pseudo(position).filter(function (move) {
        return position.board[move.to] !== "." || move.promotion === "q";
      }));
      for (var i = 0; i < moves.length; i += 1) {
        var undo = make(position, moves[i]);
        var score = inCheck(position, color) ? -Infinity : -quiesce(-beta, -alpha, left - 1);
        unmake(position, moves[i], undo);
        best = Math.max(best, score);
        alpha = Math.max(alpha, score);
        if (alpha >= beta) {
          break;
        }
      }
      return best;
    }

    function search(depth, alpha, beta, ply) {
      tick();
      if (position.half >= 100) {
        return 0;
      }
      var color = position.turn;
      // A check is looked at one move further, so mates are not cut off.
      if (depth <= 0 && ply < 8 && inCheck(position, color)) {
        depth = 1;
      }
      if (depth <= 0) {
        return quiesce(alpha, beta, 6);
      }
      var moves = order(position, pseudo(position));
      var best = -Infinity;
      for (var i = 0; i < moves.length; i += 1) {
        var undo = make(position, moves[i]);
        if (inCheck(position, color)) {
          unmake(position, moves[i], undo);
          continue;
        }
        var score = -search(depth - 1, -beta, -alpha, ply + 1);
        unmake(position, moves[i], undo);
        best = Math.max(best, score);
        alpha = Math.max(alpha, score);
        if (alpha >= beta) {
          break;
        }
      }
      if (best === -Infinity) {
        // No legal move: mate (sooner is worse) or stalemate.
        return inCheck(position, color) ? ply - MATE : 0;
      }
      return best;
    }

    var ranked = order(position, roots).map(function (move) {
      return { move: move, noise: random() * setup.noise, score: 0 };
    });
    var chosen = ranked[0].move;

    for (var depth = 1; depth <= setup.depth; depth += 1) {
      var best = -Infinity;
      var bestMove = null;
      // Depth 1 always finishes, so there is always a considered move.
      timed = depth > 1;
      try {
        for (var i = 0; i < ranked.length; i += 1) {
          var entry = ranked[i];
          var undo = make(position, entry.move);
          var key = keyOf(position);
          var before = state.seen.filter(function (k) { return k === key; }).length;
          var floor = best === -Infinity ? -Infinity : best - entry.noise;
          var score = before >= 2 || insufficient(position.board) ? 0
            : -search(depth - 1, -Infinity, before ? Infinity : -floor, 1);
          // Going back to an old position is no progress when ahead.
          if (before === 1 && score > 0) {
            score = Math.max(0, score - 60);
          }
          unmake(position, entry.move, undo);
          entry.score = score + entry.noise;
          if (entry.score > best) {
            best = entry.score;
            bestMove = entry.move;
          }
        }
      } catch (error) {
        if (error !== TIMEOUT) {
          throw error;
        }
        // The position is left mid-search, but nothing reads it again.
        return chosen;
      }
      chosen = bestMove;
      // Try the best line first next time round.
      ranked.sort(function (a, b) {
        return (b.move === bestMove) - (a.move === bestMove) || b.score - a.score;
      });
      if (best > MATE - 100) {
        break;
      }
    }
    return chosen;
  }

  return {
    newGame: newGame,
    legalMoves: legalMoves,
    play: play,
    result: result,
    // Extras for the page and the tests.
    inCheck: inCheckState,
    perft: perft,
    choose: choose
  };
});
