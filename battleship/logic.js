(function (root) {
  "use strict";

  var SIZE = 10;
  var FLEET = [
    { name: "Carrier", length: 5 },
    { name: "Battleship", length: 4 },
    { name: "Cruiser", length: 3 },
    { name: "Submarine", length: 3 },
    { name: "Destroyer", length: 2 }
  ];

  function pick(list, random) {
    return list[Math.floor(random() * list.length)];
  }

  // Every straight run of `length` cells that avoids the taken ones.
  function placements(length, taken) {
    var result = [];
    for (var start = 0; start < SIZE * SIZE; start += 1) {
      [1, SIZE].forEach(function (step) {
        var fits = step === 1
          ? (start % SIZE) + length <= SIZE
          : Math.floor(start / SIZE) + length <= SIZE;
        if (!fits) {
          return;
        }
        var cells = [];
        for (var i = 0; i < length; i += 1) {
          cells.push(start + i * step);
        }
        if (cells.every(function (cell) { return !taken[cell]; })) {
          result.push(cells);
        }
      });
    }
    return result;
  }

  function placeFleet(random) {
    var rng = random || Math.random;
    var taken = {};
    return FLEET.map(function (ship) {
      var cells = pick(placements(ship.length, taken), rng);
      cells.forEach(function (cell) { taken[cell] = true; });
      return { name: ship.name, cells: cells };
    });
  }

  // The cells a ship would cover from `start`, or null if it cannot go there.
  function shipCells(ships, start, length, vertical) {
    var step = vertical ? SIZE : 1;
    var from = vertical ? Math.floor(start / SIZE) : start % SIZE;
    if (from + length > SIZE) {
      return null;
    }
    var cells = [];
    for (var i = 0; i < length; i += 1) {
      cells.push(start + i * step);
    }
    var blocked = ships.some(function (ship) {
      return ship.cells.some(function (cell) { return cells.indexOf(cell) !== -1; });
    });
    return blocked ? null : cells;
  }

  // `shots` holds null, "miss", "hit" or "sunk" for each cell.
  function emptyShots() {
    var shots = [];
    for (var i = 0; i < SIZE * SIZE; i += 1) {
      shots.push(null);
    }
    return shots;
  }

  function fire(ships, shots, index) {
    if (shots[index]) {
      return null;
    }
    var ship = ships.filter(function (candidate) {
      return candidate.cells.indexOf(index) !== -1;
    })[0];
    if (!ship) {
      shots[index] = "miss";
      return { hit: false, sunk: null };
    }
    shots[index] = "hit";
    var sunk = ship.cells.every(function (cell) { return Boolean(shots[cell]); });
    if (sunk) {
      ship.cells.forEach(function (cell) { shots[cell] = "sunk"; });
    }
    return { hit: true, sunk: sunk ? ship.name : null };
  }

  function allSunk(ships, shots) {
    return ships.every(function (ship) {
      return ship.cells.every(function (cell) { return shots[cell] === "sunk"; });
    });
  }

  function neighbor(index, rowStep, columnStep) {
    var row = Math.floor(index / SIZE) + rowStep;
    var column = (index % SIZE) + columnStep;
    return row < 0 || row >= SIZE || column < 0 || column >= SIZE
      ? -1
      : row * SIZE + column;
  }

  // Chooses from what has been revealed only; it never sees the ships.
  function chooseShot(shots, level, random) {
    var rng = random || Math.random;
    var open = [];
    var hits = [];
    shots.forEach(function (shot, index) {
      if (!shot) {
        open.push(index);
      } else if (shot === "hit") {
        hits.push(index);
      }
    });
    if (open.length === 0) {
      return -1;
    }
    if (level === "easy") {
      return pick(open, rng);
    }

    var inLine = [];
    var beside = [];
    hits.forEach(function (hit) {
      [[0, 1], [0, -1], [1, 0], [-1, 0]].forEach(function (step) {
        var next = neighbor(hit, step[0], step[1]);
        if (next < 0 || shots[next]) {
          return;
        }
        beside.push(next);
        var behind = neighbor(hit, -step[0], -step[1]);
        if (behind >= 0 && shots[behind] === "hit") {
          inLine.push(next);
        }
      });
    });
    if (inLine.length > 0) {
      return pick(inLine, rng);
    }
    if (beside.length > 0) {
      return pick(beside, rng);
    }

    // The smallest ship is two long, so every other square is enough.
    var checkered = open.filter(function (index) {
      return (Math.floor(index / SIZE) + (index % SIZE)) % 2 === 0;
    });
    return pick(checkered.length > 0 ? checkered : open, rng);
  }

  var api = {
    SIZE: SIZE,
    FLEET: FLEET,
    placeFleet: placeFleet,
    shipCells: shipCells,
    emptyShots: emptyShots,
    fire: fire,
    allSunk: allSunk,
    chooseShot: chooseShot
  };

  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  } else {
    root.Battleship = api;
  }
})(this);
