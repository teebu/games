var test = require("node:test");
var assert = require("node:assert/strict");
var logic = require("./logic");

test("a fleet fills 17 cells without overlap or wrapping", function () {
  for (var run = 0; run < 200; run += 1) {
    var ships = logic.placeFleet();
    var cells = ships.flatMap(function (ship) { return ship.cells; });
    assert.equal(new Set(cells).size, 17);
    ships.forEach(function (ship) {
      var rows = new Set(ship.cells.map(function (c) { return Math.floor(c / 10); }));
      var columns = new Set(ship.cells.map(function (c) { return c % 10; }));
      assert.ok(rows.size === 1 || columns.size === 1);
    });
  }
});

test("firing reports misses, hits, sinking and repeats", function () {
  var ships = [{ name: "Destroyer", cells: [0, 1] }];
  var shots = logic.emptyShots();
  assert.deepEqual(logic.fire(ships, shots, 5), { hit: false, sunk: null });
  assert.deepEqual(logic.fire(ships, shots, 0), { hit: true, sunk: null });
  assert.equal(logic.fire(ships, shots, 0), null);
  assert.equal(logic.allSunk(ships, shots), false);
  assert.deepEqual(logic.fire(ships, shots, 1), { hit: true, sunk: "Destroyer" });
  assert.equal(logic.allSunk(ships, shots), true);
});

test("hard computer follows a line of hits without wrapping rows", function () {
  var shots = logic.emptyShots();
  shots[8] = shots[9] = "hit";
  assert.equal(logic.chooseShot(shots, "hard"), 7);
});

test("both levels finish a game without repeating a shot", function () {
  ["easy", "hard"].forEach(function (level) {
    var ships = logic.placeFleet();
    var shots = logic.emptyShots();
    var turns = 0;
    while (!logic.allSunk(ships, shots)) {
      assert.ok(logic.fire(ships, shots, logic.chooseShot(shots, level)));
      turns += 1;
    }
    assert.ok(turns <= 100);
  });
});

test("hand placement rejects wrapping, overflow and overlap", function () {
  var ships = [{ name: "Destroyer", cells: [0, 1] }];
  assert.deepEqual(logic.shipCells(ships, 2, 3, false), [2, 3, 4]);
  assert.deepEqual(logic.shipCells(ships, 2, 3, true), [2, 12, 22]);
  assert.equal(logic.shipCells(ships, 8, 3, false), null);
  assert.equal(logic.shipCells(ships, 80, 3, true), null);
  assert.equal(logic.shipCells(ships, 1, 2, true), null);
});
