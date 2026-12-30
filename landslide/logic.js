/* The rules, with no page attached, so they can be tested. */
(function (root, factory) {
  "use strict";

  if (typeof module === "object" && module.exports) {
    module.exports = factory();
  } else {
    root.Landslide = factory();
  }
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  var COLUMNS = 10;
  var HIDDEN = 2; // rows above the well where pieces appear
  var ROWS = 20 + HIDDEN;
  var ROWS_PER_LEVEL = 10;
  var MAX_RESETS = 15;
  var QUEUE = 3;

  // Each piece in the square box it turns in, as [column, row].
  var SHAPES = {
    i: { size: 4, cells: [[0, 1], [1, 1], [2, 1], [3, 1]] },
    o: { size: 2, cells: [[0, 0], [1, 0], [0, 1], [1, 1]] },
    t: { size: 3, cells: [[1, 0], [0, 1], [1, 1], [2, 1]] },
    s: { size: 3, cells: [[1, 0], [2, 0], [0, 1], [1, 1]] },
    z: { size: 3, cells: [[0, 0], [1, 0], [1, 1], [2, 1]] },
    j: { size: 3, cells: [[0, 0], [0, 1], [1, 1], [2, 1]] },
    l: { size: 3, cells: [[2, 0], [0, 1], [1, 1], [2, 1]] }
  };

  // Where to try a turn that doesn't fit, by "from>to". Down is positive.
  var KICKS = {
    "0>1": [[0, 0], [-1, 0], [-1, -1], [0, 2], [-1, 2]],
    "1>0": [[0, 0], [1, 0], [1, 1], [0, -2], [1, -2]],
    "1>2": [[0, 0], [1, 0], [1, 1], [0, -2], [1, -2]],
    "2>1": [[0, 0], [-1, 0], [-1, -1], [0, 2], [-1, 2]],
    "2>3": [[0, 0], [1, 0], [1, -1], [0, 2], [1, 2]],
    "3>2": [[0, 0], [-1, 0], [-1, 1], [0, -2], [-1, -2]],
    "3>0": [[0, 0], [-1, 0], [-1, 1], [0, -2], [-1, -2]],
    "0>3": [[0, 0], [1, 0], [1, -1], [0, 2], [1, 2]]
  };
  var LONG_KICKS = {
    "0>1": [[0, 0], [-2, 0], [1, 0], [-2, 1], [1, -2]],
    "1>0": [[0, 0], [2, 0], [-1, 0], [2, -1], [-1, 2]],
    "1>2": [[0, 0], [-1, 0], [2, 0], [-1, -2], [2, 1]],
    "2>1": [[0, 0], [1, 0], [-2, 0], [1, 2], [-2, -1]],
    "2>3": [[0, 0], [2, 0], [-1, 0], [2, -1], [-1, 2]],
    "3>2": [[0, 0], [-2, 0], [1, 0], [-2, 1], [1, -2]],
    "3>0": [[0, 0], [1, 0], [-2, 0], [1, 2], [-2, -1]],
    "0>3": [[0, 0], [-1, 0], [2, 0], [-1, -2], [2, 1]]
  };

  // All seven in every seven, so none goes missing for long.
  function draw(state) {
    if (!state.bag.length) {
      var rest = Object.keys(SHAPES);
      while (rest.length) {
        state.bag.push(rest.splice(Math.floor(state.random() * rest.length), 1)[0]);
      }
    }
    return state.bag.pop();
  }

  function makePiece(kind) {
    var shape = SHAPES[kind];
    return {
      kind: kind,
      turn: 0,
      cells: shape.cells.map(function (c) { return c.slice(); }),
      x: Math.floor((COLUMNS - shape.size) / 2),
      // Wholly in view; the long one lies in the second row of its box.
      y: kind === "i" ? HIDDEN - 1 : HIDDEN,
      resets: 0
    };
  }

  function squares(piece) {
    return piece.cells.map(function (c) { return (piece.y + c[1]) * COLUMNS + piece.x + c[0]; });
  }

  function fits(board, cells, x, y) {
    return cells.every(function (c) {
      var column = x + c[0];
      var row = y + c[1];
      return column >= 0 && column < COLUMNS && row >= 0 && row < ROWS && !board[row * COLUMNS + column];
    });
  }

  function shift(state, dx, dy) {
    var piece = state.piece;
    if (state.over || !piece || !fits(state.board, piece.cells, piece.x + dx, piece.y + dy)) {
      return false;
    }
    piece.x += dx;
    piece.y += dy;
    return true;
  }

  function enter(state, kind) {
    var piece = makePiece(kind);
    // A tall stack pushes the new piece up out of the well, as far as it can go.
    var lowest = piece.y;
    while (piece.y > lowest - HIDDEN && !fits(state.board, piece.cells, piece.x, piece.y)) {
      piece.y -= 1;
    }
    state.over = !fits(state.board, piece.cells, piece.x, piece.y);
    state.piece = state.over ? null : piece;
  }

  function spawn(state) {
    var kind = state.queue.shift();
    state.queue.push(draw(state));
    enter(state, kind);
  }

  function newGame(random) {
    var state = {
      board: new Array(COLUMNS * ROWS).fill(null),
      random: random || Math.random,
      bag: [],
      piece: null,
      queue: [],
      hold: null,
      held: false,
      score: 0,
      rows: 0,
      level: 1,
      combo: -1,
      streak: false,
      over: false
    };
    while (state.queue.length < QUEUE) {
      state.queue.push(draw(state));
    }
    spawn(state);
    return state;
  }

  // Milliseconds between one-row falls.
  function interval(level) {
    var step = Math.min(level, 20) - 1;
    return Math.max(30, Math.round(800 * Math.pow(0.8 - step * 0.007, step)));
  }

  function move(state, dx) {
    return shift(state, dx, 0);
  }

  function fall(state) {
    return shift(state, 0, 1);
  }

  // way is 1 for clockwise, -1 for the other way.
  function rotate(state, way) {
    var piece = state.piece;
    if (state.over || !piece || piece.kind === "o") {
      return false;
    }
    var size = SHAPES[piece.kind].size;
    var clockwise = way !== -1;
    var cells = piece.cells.map(function (c) {
      return clockwise ? [size - 1 - c[1], c[0]] : [c[1], size - 1 - c[0]];
    });
    var turn = (piece.turn + (clockwise ? 1 : 3)) % 4;
    var tries = (piece.kind === "i" ? LONG_KICKS : KICKS)[piece.turn + ">" + turn];
    for (var i = 0; i < tries.length; i += 1) {
      if (fits(state.board, cells, piece.x + tries[i][0], piece.y + tries[i][1])) {
        piece.cells = cells;
        piece.turn = turn;
        piece.x += tries[i][0];
        piece.y += tries[i][1];
        return true;
      }
    }
    return false;
  }

  // Sets the piece aside, once per piece.
  function hold(state) {
    if (state.over || !state.piece || state.held) {
      return false;
    }
    var kept = state.hold;
    state.hold = state.piece.kind;
    state.held = true;
    if (kept) {
      enter(state, kept);
    } else {
      spawn(state);
    }
    return true;
  }

  function fullRows(board) {
    var found = [];
    for (var row = 0; row < ROWS; row += 1) {
      if (board.slice(row * COLUMNS, (row + 1) * COLUMNS).every(Boolean)) {
        found.push(row);
      }
    }
    return found;
  }

  // Takes out full rows; everything above moves down.
  function clearRows(board, rows) {
    rows.forEach(function (row) {
      board.splice(row * COLUMNS, COLUMNS);
      Array.prototype.unshift.apply(board, new Array(COLUMNS).fill(null));
    });
  }

  function lock(state) {
    var piece = state.piece;
    var cells = squares(piece);
    cells.forEach(function (i) { state.board[i] = piece.kind; });
    var rows = fullRows(state.board);
    var count = rows.length;
    var points = 0;
    var again = count === 4 && state.streak;
    if (count) {
      state.combo += 1;
      points = [0, 100, 300, 500, 800][count] * state.level * (again ? 1.5 : 1) +
        50 * state.combo * state.level;
      state.streak = count === 4;
      clearRows(state.board, rows);
    } else {
      state.combo = -1;
    }
    state.score += points;
    state.rows += count;
    state.level = 1 + Math.floor(state.rows / ROWS_PER_LEVEL);
    state.held = false;
    // A piece that sets wholly above the well ends the game.
    if (!count && cells.every(function (i) { return i < HIDDEN * COLUMNS; })) {
      state.piece = null;
      state.over = true;
    } else {
      spawn(state);
    }
    return { rows: rows, count: count, points: points, combo: state.combo, again: again };
  }

  // A point for each row pushed down by hand.
  function softDrop(state) {
    if (!shift(state, 0, 1)) {
      return false;
    }
    state.score += 1;
    return true;
  }

  function dropDistance(state) {
    var piece = state.piece;
    var far = 0;
    while (piece && fits(state.board, piece.cells, piece.x, piece.y + far + 1)) {
      far += 1;
    }
    return far;
  }

  // Two points a row, and it locks at once.
  function hardDrop(state) {
    if (state.over || !state.piece) {
      return null;
    }
    var far = dropDistance(state);
    state.piece.y += far;
    state.score += far * 2;
    return lock(state);
  }

  return {
    COLUMNS: COLUMNS, ROWS: ROWS, HIDDEN: HIDDEN, MAX_RESETS: MAX_RESETS, SHAPES: SHAPES,
    newGame: newGame, makePiece: makePiece, squares: squares, interval: interval, move: move,
    fall: fall, rotate: rotate, hold: hold, lock: lock, softDrop: softDrop, hardDrop: hardDrop,
    dropDistance: dropDistance, fullRows: fullRows
  };
});
