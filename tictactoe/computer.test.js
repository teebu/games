"use strict";

var assert = require("node:assert/strict");
var chooseComputerMove = require("./computer").chooseComputerMove;

assert.equal(
  chooseComputerMove(["O", "O", "", "X", "X", "", "", "", ""]),
  2,
  "computer takes an available winning move"
);

assert.equal(
  chooseComputerMove(["X", "X", "", "O", "", "", "", "", ""]),
  2,
  "computer blocks an immediate human win"
);

assert.equal(
  chooseComputerMove(["", "", "", "", "", "", "", "", ""]),
  4,
  "computer prefers the center for its fallback move"
);

assert.equal(
  chooseComputerMove(["", "", "", "", "O", "", "", "", ""]),
  0,
  "computer prefers a corner when the center is occupied"
);

assert.equal(
  chooseComputerMove(["X", "O", "O", "O", "X", "X", "X", "", "O"]),
  7,
  "computer takes an available side when center and corners are occupied"
);

assert.equal(
  chooseComputerMove(["X", "O", "X", "O", "X", "O", "O", "X", "X"]),
  null,
  "computer has no move on a full board"
);

// X holds opposite corners around O's centre: taking a corner here loses to a fork.
assert.ok(
  [1, 3, 5, 7].indexOf(
    chooseComputerMove(["X", "", "", "", "O", "", "", "", "X"])
  ) !== -1,
  "computer answers the opposite-corner fork with a side"
);

var first = function () { return 0; };
var threat = ["X", "X", "", "", "O", "", "", "", ""];

assert.equal(chooseComputerMove(threat, "medium", first), 2, "medium blocks");
var last = function () { return 0.99; };
assert.equal(chooseComputerMove(threat, "easy", last), 7, "easy ignores threats");
["easy", "medium"].forEach(function (level) {
  assert.equal(
    chooseComputerMove(["O", "O", "", "X", "X", "", "", "", ""], level, first),
    2,
    level + " takes its own win"
  );
});

console.log("Computer move logic tests passed.");
