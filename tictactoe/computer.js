(function (root, factory) {
  "use strict";

  if (typeof module === "object" && module.exports) {
    module.exports = factory();
  } else {
    root.TicTacToeAI = factory();
  }
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  var WINNING_LINES = [
    [0, 1, 2],
    [3, 4, 5],
    [6, 7, 8],
    [0, 3, 6],
    [1, 4, 7],
    [2, 5, 8],
    [0, 4, 8],
    [2, 4, 6]
  ];
  var MOVE_PREFERENCE = [4, 0, 2, 6, 8, 1, 3, 5, 7];

  function hasWinner(board, mark) {
    return WINNING_LINES.some(function (line) {
      return board[line[0]] === mark &&
        board[line[1]] === mark &&
        board[line[2]] === mark;
    });
  }

  // Scores the position for the player about to move. Larger magnitudes mean
  // the game ends sooner, so wins are taken early and losses put off.
  function scorePosition(board, mark, cache) {
    var other = mark === "O" ? "X" : "O";
    var empty = board.filter(function (cell) {
      return cell === "";
    }).length;

    if (hasWinner(board, other)) {
      return -(empty + 1);
    }
    if (empty === 0) {
      return 0;
    }

    var key = mark + board.map(function (cell) {
      return cell || "-";
    }).join("");
    if (cache[key] === undefined) {
      cache[key] = bestMove(board, mark, cache).score;
    }
    return cache[key];
  }

  // Ties go to the earliest square in MOVE_PREFERENCE.
  function bestMove(board, mark, cache) {
    var other = mark === "O" ? "X" : "O";
    var best = { index: null, score: -Infinity };

    MOVE_PREFERENCE.forEach(function (index) {
      if (board[index] !== "") {
        return;
      }

      var candidate = board.slice();
      candidate[index] = mark;
      var score = -scorePosition(candidate, other, cache);
      if (score > best.score) {
        best = { index: index, score: score };
      }
    });

    return best;
  }

  var positionCache = {};

  function emptySquares(board) {
    return MOVE_PREFERENCE.filter(function (index) {
      return board[index] === "";
    });
  }

  function findWinningMove(board, mark) {
    var move = emptySquares(board).filter(function (index) {
      var candidate = board.slice();
      candidate[index] = mark;
      return hasWinner(candidate, mark);
    })[0];
    return move === undefined ? null : move;
  }

  function randomMove(board, random) {
    var open = emptySquares(board);
    return open.length ? open[Math.floor(random() * open.length)] : null;
  }

  // "easy" only takes its own wins, "medium" also blocks, and "hard" (the
  // default) searches the whole game and cannot be beaten.
  function chooseComputerMove(board, level, random) {
    if (!Array.isArray(board) || board.length !== 9 || hasWinner(board, "X") || hasWinner(board, "O")) {
      return null;
    }

    if (level !== "easy" && level !== "medium") {
      return bestMove(board, "O", positionCache).index;
    }

    var move = findWinningMove(board, "O");
    if (move === null && level === "medium") {
      move = findWinningMove(board, "X");
    }
    return move !== null ? move : randomMove(board, random || Math.random);
  }

  return { chooseComputerMove: chooseComputerMove };
});
