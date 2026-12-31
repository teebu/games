"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const logic = require("./logic.js");

const { COLUMNS, ROWS, HIDDEN } = logic;

function game() {
  let n = 0;
  return logic.newGame(() => (n = (n + 0.37) % 1));
}

// Fills the bottom rows, leaving one column open.
function stack(state, count, gap) {
  for (let row = ROWS - count; row < ROWS; row += 1) {
    for (let column = 0; column < COLUMNS; column += 1) {
      if (column !== gap) state.board[row * COLUMNS + column] = "o";
    }
  }
}

function upright(state, column) {
  state.piece = logic.makePiece("i");
  state.piece.y = HIDDEN;
  logic.rotate(state, 1);
  while (logic.move(state, -1));
  for (let i = 0; i < column; i += 1) logic.move(state, 1);
}

test("a new game has a piece in view, three to come and an empty well", () => {
  const state = game();
  assert.equal(state.queue.length, 3);
  assert.ok(logic.squares(state.piece).some((i) => i >= HIDDEN * COLUMNS));
  assert.ok(state.board.every((square) => square === null));
});

test("every run of seven pieces holds all seven", () => {
  const state = game();
  const seen = [state.piece.kind];
  for (let i = 0; i < 6; i += 1) {
    state.board.fill(null);
    logic.hardDrop(state);
    seen.push(state.piece.kind);
  }
  assert.equal(new Set(seen).size, 7);
});

test("pieces stop at the walls", () => {
  const state = game();
  let steps = 0;
  while (logic.move(state, -1)) steps += 1;
  assert.ok(steps > 0 && steps < COLUMNS);
  assert.ok(logic.squares(state.piece).some((i) => i % COLUMNS === 0));
});

test("four turns either way come back to the start", () => {
  for (const kind of Object.keys(logic.SHAPES)) {
    for (const way of [1, -1]) {
      const state = game();
      state.piece = logic.makePiece(kind);
      state.piece.y = 5;
      const before = logic.squares(state.piece).sort((a, b) => a - b);
      for (let i = 0; i < 4; i += 1) logic.rotate(state, way);
      assert.deepEqual(logic.squares(state.piece).sort((a, b) => a - b), before, kind);
    }
  }
});

test("a turn against a wall nudges the piece off it", () => {
  const state = game();
  upright(state, 0);
  assert.equal(logic.rotate(state, 1), true);
  assert.ok(logic.squares(state.piece).every((i) => i >= 0 && i % COLUMNS < 4));
});

test("full rows clear and the rows above move down as they are", () => {
  const state = game();
  stack(state, 2, 0);
  state.board[(ROWS - 3) * COLUMNS + 5] = "t";
  upright(state, 0);
  const result = logic.hardDrop(state);
  assert.equal(result.count, 2);
  assert.equal(result.points, 300);
  assert.equal(state.rows, 2);
  assert.equal(state.board[(ROWS - 1) * COLUMNS + 5], "t");
  assert.equal(state.board.length, COLUMNS * ROWS);
});

test("two four-row clears running are worth half as much again", () => {
  const state = game();
  state.board[(ROWS - 5) * COLUMNS + 9] = "t"; // left over, so never empty
  stack(state, 4, 0);
  upright(state, 0);
  assert.equal(logic.hardDrop(state).points, 800);
  state.board[(ROWS - 5) * COLUMNS + 9] = "t";
  stack(state, 4, 0);
  upright(state, 0);
  const second = logic.hardDrop(state);
  assert.equal(second.again, true);
  assert.equal(second.points, 800 * 1.5 + 50);
});

test("the level rises every ten rows and the fall speeds up", () => {
  const state = game();
  state.rows = 8;
  stack(state, 2, 0);
  upright(state, 0);
  logic.hardDrop(state);
  assert.equal(state.level, 2);
  assert.ok(logic.interval(2) < logic.interval(1));
  assert.ok(logic.interval(99) >= 30);
});

test("a piece can be held once until the next one lands", () => {
  const state = game();
  const first = state.piece.kind;
  const second = state.queue[0];
  assert.equal(logic.hold(state), true);
  assert.equal(state.hold, first);
  assert.equal(state.piece.kind, second);
  assert.equal(logic.hold(state), false);
  logic.hardDrop(state);
  const current = state.piece.kind;
  assert.equal(logic.hold(state), true);
  assert.equal(state.piece.kind, first);
  assert.equal(state.hold, current);
});

test("dropping by hand scores a point a row, two for a hard drop", () => {
  const state = game();
  assert.equal(logic.softDrop(state), true);
  assert.equal(state.score, 1);
  const far = logic.dropDistance(state);
  logic.hardDrop(state);
  assert.equal(state.score, 1 + far * 2);
});

test("the game ends when the stack reaches the top", () => {
  const state = game();
  for (let i = 0; i < 60 && !state.over; i += 1) logic.hardDrop(state);
  assert.equal(state.over, true);
  assert.equal(state.piece, null);
});

test("a new level is every tenth row", () => {
  assert.strictEqual(logic.newLevel(9, 1), false);
  assert.strictEqual(logic.newLevel(10, 1), true);
  assert.strictEqual(logic.newLevel(12, 4), true);
  assert.strictEqual(logic.newLevel(14, 4), false);
});

// A T pointing down into a notch in the bottom row, under an overhang.
function notch(state) {
  stack(state, 1, 4);
  for (const column of [0, 1, 2, 6, 7, 8, 9]) state.board[(ROWS - 2) * COLUMNS + column] = "o";
  state.board[(ROWS - 2) * COLUMNS + 2] = null;
  state.board[(ROWS - 3) * COLUMNS + 3] = "o";
  state.piece = logic.makePiece("t");
  logic.rotate(state, 1);
  logic.rotate(state, 1);
  state.piece.x = 3;
  state.piece.y = ROWS - 3;
}

test("a T turned into a tight gap is a T-spin", () => {
  const state = game();
  notch(state);
  const result = logic.lock(state);
  assert.equal(result.spin, "full");
  assert.equal(result.count, 1);
  assert.equal(result.points, 800);
});

test("the same place reached by moving is not", () => {
  const state = game();
  notch(state);
  state.piece.spun = false;
  const result = logic.lock(state);
  assert.equal(result.spin, "");
  assert.equal(result.points, 100);
});

test("emptying the board earns a bonus", () => {
  const state = game();
  stack(state, 2, 0);
  upright(state, 0);
  state.board[(ROWS - 3) * COLUMNS] = null;
  stack(state, 4, 0);
  const result = logic.hardDrop(state);
  assert.equal(result.emptied, true);
  assert.equal(result.points, 800 + 2000);
});

test("from level 20 pieces land at once and set sooner", () => {
  const state = game();
  state.level = 20;
  logic.move(state, -1);
  assert.equal(logic.dropDistance(state), 0);
  assert.equal(logic.lockDelay(19), 500);
  assert.equal(logic.lockDelay(20), 450);
  assert.equal(logic.lockDelay(30), 150);
});

test("the game is completed after the rows of level 30", () => {
  const state = game();
  state.rows = 298;
  state.level = 30;
  stack(state, 2, 0);
  upright(state, 0);
  logic.hardDrop(state);
  assert.equal(state.complete, true);
  assert.equal(state.over, true);
  assert.equal(state.level, 30);
});
