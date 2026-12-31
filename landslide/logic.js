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
  var LAST_LEVEL = 30; // clearing its rows completes the game
  var INSTANT_LEVEL = 20; // from here pieces are on the floor at once
  // Milliseconds on the floor before a piece sets, from INSTANT_LEVEL up.
  var LATE_LOCKS = [450, 400, 350, 300, 250, 200, 195, 184, 167, 151, 150];
  // Points by rows cleared, before the level.
  var LINES = [0, 100, 300, 500, 800];
  var SPINS = [400, 800, 1200, 1600]; // a T turned into a tight gap
  var MINIS = [100, 200, 400]; // one that only just counts
  var EMPTIED = [0, 800, 1200, 1800, 2000]; // on top, for leaving nothing
  var EMPTIED_AGAIN = 3200; // four rows twice running, leaving nothing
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
      resets: 0,
      spun: false, // whether the last thing it did was turn
      kick: 0 // which try that turn took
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
    piece.spun = false;
    return true;
  }

  // At the top speeds a piece never hangs in the air.
  function settle(state) {
    var far = state.level >= INSTANT_LEVEL ? dropDistance(state) : 0;
    if (far) {
      shift(state, 0, far);
    }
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
    settle(state);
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
      complete: false,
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

  function lockDelay(level) {
    return level < INSTANT_LEVEL ? 500 : LATE_LOCKS[Math.min(level, LAST_LEVEL) - INSTANT_LEVEL];
  }

  function move(state, dx) {
    var moved = shift(state, dx, 0);
    if (moved) {
      settle(state);
    }
    return moved;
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
        piece.spun = true;
        piece.kick = i;
        settle(state);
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

  // "full" or "mini" for a T that was turned into place with three of the four
  // squares around it taken (walls and floor count), otherwise "".
  function spin(board, piece) {
    if (piece.kind !== "t" || !piece.spun) {
      return "";
    }
    // Clockwise from top left; a turn brings the next two round to the front.
    var taken = [[0, 0], [2, 0], [2, 2], [0, 2]].map(function (c) {
      return !fits(board, [c], piece.x, piece.y);
    });
    if (taken.filter(Boolean).length < 3) {
      return "";
    }
    var front = taken[piece.turn] && taken[(piece.turn + 1) % 4];
    // The furthest kick earns the full award either way.
    return front || piece.kick === 4 ? "full" : "mini";
  }

  function lock(state) {
    var piece = state.piece;
    var turned = spin(state.board, piece);
    var cells = squares(piece);
    cells.forEach(function (i) { state.board[i] = piece.kind; });
    var rows = fullRows(state.board);
    var count = rows.length;
    // Four rows and spins are the hard clears; running them together pays.
    var hard = count > 0 && (count === 4 || turned !== "");
    var again = hard && state.streak;
    var points = (turned ? (turned === "full" ? SPINS : MINIS)[count] : LINES[count]) *
      (again ? 1.5 : 1);
    var emptied = false;
    if (count) {
      state.combo += 1;
      points += 50 * state.combo;
      state.streak = hard;
      clearRows(state.board, rows);
      emptied = state.board.every(function (square) { return !square; });
      if (emptied) {
        points += again && count === 4 ? EMPTIED_AGAIN : EMPTIED[count];
      }
    } else {
      state.combo = -1;
    }
    points *= state.level;
    state.score += points;
    state.rows += count;
    var level = 1 + Math.floor(state.rows / ROWS_PER_LEVEL);
    state.level = Math.min(level, LAST_LEVEL);
    state.held = false;
    if (level > LAST_LEVEL) {
      state.complete = true;
      state.over = true;
      state.piece = null;
    }
    // A piece that sets wholly above the well ends the game.
    if (!state.complete && !count && cells.every(function (i) { return i < HIDDEN * COLUMNS; })) {
      state.piece = null;
      state.over = true;
    } else if (!state.complete) {
      spawn(state);
    }
    return {
      rows: rows, count: count, points: points, combo: state.combo, again: again,
      spin: turned, emptied: emptied
    };
  }

  // Whether the clear that brought the total to rows also raised the level.
  function newLevel(rows, count) {
    return Math.floor(rows / ROWS_PER_LEVEL) > Math.floor((rows - count) / ROWS_PER_LEVEL);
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
    if (far) {
      state.piece.spun = false;
    }
    state.score += far * 2;
    return lock(state);
  }

  return {
    COLUMNS: COLUMNS, ROWS: ROWS, HIDDEN: HIDDEN, MAX_RESETS: MAX_RESETS, SHAPES: SHAPES,
    newGame: newGame, makePiece: makePiece, squares: squares, interval: interval, move: move,
    fall: fall, rotate: rotate, hold: hold, lock: lock, softDrop: softDrop, hardDrop: hardDrop,
    dropDistance: dropDistance, fullRows: fullRows, newLevel: newLevel,
    lockDelay: lockDelay, LAST_LEVEL: LAST_LEVEL, INSTANT_LEVEL: INSTANT_LEVEL
  };
});
