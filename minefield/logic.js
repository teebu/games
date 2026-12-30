/* The rules, with no page attached, so they can be tested. */
(function (root, factory) {
  "use strict";

  if (typeof module === "object" && module.exports) {
    module.exports = factory();
  } else {
    root.Minefield = factory();
  }
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  // Never wider than 10, so squares stay big enough to tap on a phone.
  var LEVELS = {
    easy: { columns: 8, rows: 8, mines: 10 },
    medium: { columns: 9, rows: 12, mines: 18 },
    hard: { columns: 10, rows: 16, mines: 32 }
  };

  function neighbors(board, index) {
    var row = Math.floor(index / board.columns);
    var column = index % board.columns;
    var found = [];
    for (var down = -1; down <= 1; down += 1) {
      for (var across = -1; across <= 1; across += 1) {
        var r = row + down;
        var c = column + across;
        if ((down || across) && r >= 0 && r < board.rows && c >= 0 && c < board.columns) {
          found.push(r * board.columns + c);
        }
      }
    }
    return found;
  }

  // "hidden", "flag", "open", or "boom" for the mine that was stepped on.
  function newBoard(level) {
    var size = LEVELS[level];
    var cells = size.columns * size.rows;
    return {
      columns: size.columns,
      rows: size.rows,
      count: size.mines,
      mines: null, // laid on the first dig
      state: new Array(cells).fill("hidden")
    };
  }

  // The first dig and the squares around it are always clear.
  function layMines(board, safe, random) {
    var pick = random || Math.random;
    var clear = [safe].concat(neighbors(board, safe));
    var open = [];
    for (var i = 0; i < board.state.length; i += 1) {
      if (clear.indexOf(i) === -1) {
        open.push(i);
      }
    }
    board.mines = new Array(board.state.length).fill(false);
    for (var n = 0; n < board.count; n += 1) {
      var at = Math.floor(pick() * open.length);
      board.mines[open.splice(at, 1)[0]] = true;
    }
  }

  function around(board, index) {
    return neighbors(board, index).filter(function (i) { return board.mines[i]; }).length;
  }

  function won(board) {
    return Boolean(board.mines) && board.state.every(function (state, i) {
      return board.mines[i] || state === "open";
    });
  }

  function lost(board) {
    return board.state.indexOf("boom") !== -1;
  }

  // Opens a square, spreading across empty ground. Returns true if it changed anything.
  function dig(board, index, random) {
    if (board.state[index] !== "hidden" || won(board) || lost(board)) {
      return false;
    }
    if (!board.mines) {
      layMines(board, index, random);
    }
    if (board.mines[index]) {
      board.state[index] = "boom";
      return true;
    }
    var queue = [index];
    while (queue.length) {
      var next = queue.pop();
      if (board.state[next] !== "hidden") {
        continue;
      }
      board.state[next] = "open";
      if (!around(board, next)) {
        queue.push.apply(queue, neighbors(board, next));
      }
    }
    return true;
  }

  // On a number with that many flags beside it, opens the other neighbours.
  function chord(board, index) {
    if (board.state[index] !== "open") {
      return false;
    }
    var near = neighbors(board, index);
    var flags = near.filter(function (i) { return board.state[i] === "flag"; }).length;
    if (!flags || flags !== around(board, index)) {
      return false;
    }
    return near.reduce(function (changed, i) { return dig(board, i) || changed; }, false);
  }

  function flag(board, index) {
    var state = board.state[index];
    if (won(board) || lost(board) || (state !== "hidden" && state !== "flag")) {
      return false;
    }
    board.state[index] = state === "flag" ? "hidden" : "flag";
    return true;
  }

  return {
    LEVELS: LEVELS, neighbors: neighbors, newBoard: newBoard, layMines: layMines,
    around: around, dig: dig, chord: chord, flag: flag, won: won, lost: lost
  };
});
