"use strict";

var test = require("node:test");
var assert = require("node:assert");
var chess = require("./logic.js");

function at(name) {
  return (8 - Number(name[1])) * 8 + "abcdefgh".indexOf(name[0]);
}

function fen(text) {
  var parts = text.split(" ");
  var board = parts[0].replace(/\//g, "").replace(/\d/g, function (n) {
    return ".".repeat(Number(n));
  });
  var state = {
    board: board,
    turn: parts[1] === "w" ? 0 : 1,
    castle: parts[2] === "-" ? "" : parts[2],
    ep: parts[3] === "-" ? -1 : at(parts[3]),
    half: Number(parts[4] || 0)
  };
  state.seen = [board + state.turn + state.castle + "," + state.ep];
  return state;
}

function run(state, moves) {
  moves.split(" ").forEach(function (text) {
    var move = { from: at(text.slice(0, 2)), to: at(text.slice(2, 4)) };
    if (text[4]) {
      move.promotion = text[4];
    }
    state = chess.play(state, move);
    assert.ok(state, "illegal move " + text);
  });
  return state;
}

function has(state, from, to) {
  return chess.legalMoves(state).some(function (m) {
    return m.from === at(from) && m.to === at(to);
  });
}

test("perft from the start position", function () {
  var state = chess.newGame();
  assert.deepStrictEqual([1, 2, 3, 4].map(function (d) { return chess.perft(state, d); }),
    [20, 400, 8902, 197281]);
});

// Published positions that exercise castling, pins, en passant and promotion.
[
  ["r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq -", [48, 2039, 97862]],
  ["8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - -", [14, 191, 2812, 43238]],
  ["r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq -", [6, 264, 9467]],
  ["rnbq1k1r/pp1Pbppp/2p5/8/2B5/8/PPP1NnPP/RNBQK2R w KQ -", [44, 1486, 62379]]
].forEach(function (entry) {
  test("perft " + entry[0], function () {
    entry[1].forEach(function (nodes, i) {
      assert.strictEqual(chess.perft(fen(entry[0]), i + 1), nodes);
    });
  });
});

test("state is JSON and survives a round trip", function () {
  var state = run(chess.newGame(), "e2e4 e7e5 g1f3");
  assert.deepStrictEqual(JSON.parse(JSON.stringify(state)), state);
  assert.strictEqual(state.turn, 1);
});

test("play rejects anything that is not a legal move and never mutates", function () {
  var state = chess.newGame();
  var before = JSON.stringify(state);
  [null, undefined, 5, "e2e4", [], {}, { from: "52", to: "36" }, { from: 52, to: 20 },
    { from: 52, to: 36, promotion: "q" }, { from: -1, to: 99 },
    { from: 12, to: 28 }].forEach(function (move) {
    assert.strictEqual(chess.play(state, move), null);
  });
  assert.ok(chess.play(state, { from: 52, to: 36, extra: "ignored" }));
  assert.strictEqual(JSON.stringify(state), before);
});

test("castling both sides moves the rook and is lost after moving", function () {
  var start = fen("r3k2r/8/8/8/8/8/8/R3K2R w KQkq -");
  var next = run(start, "e1g1 e8c8");
  assert.strictEqual(next.board[at("f1")], "R");
  assert.strictEqual(next.board[at("g1")], "K");
  assert.strictEqual(next.board[at("d8")], "r");
  assert.strictEqual(next.board[at("c8")], "k");
  assert.strictEqual(next.castle, "");
  assert.strictEqual(run(start, "h1h8").castle, "Qq");
});

test("no castling out of, through or into check", function () {
  assert.ok(!has(fen("4k3/4r3/8/8/8/8/8/R3K2R w KQ -"), "e1", "g1"));
  assert.ok(!has(fen("4k3/5r2/8/8/8/8/8/R3K2R w KQ -"), "e1", "g1"));
  assert.ok(!has(fen("4k3/6r1/8/8/8/8/8/R3K2R w KQ -"), "e1", "g1"));
  // Only the rook passes b1, so an attack there does not matter.
  assert.ok(has(fen("4k3/1r6/8/8/8/8/8/R3K2R w KQ -"), "e1", "c1"));
});

test("en passant is only available at once", function () {
  var state = run(chess.newGame(), "e2e4 a7a6 e4e5 d7d5");
  assert.strictEqual(state.ep, at("d6"));
  var taken = run(state, "e5d6");
  assert.strictEqual(taken.board[at("d5")], ".");
  assert.ok(!has(run(state, "h2h3 a6a5"), "e5", "d6"));
});

test("en passant that would expose the king is illegal and not recorded", function () {
  var state = run(fen("8/8/8/8/k2p3R/8/4P3/4K3 w - -"), "e2e4");
  assert.strictEqual(state.ep, -1);
  assert.ok(!has(state, "d4", "e3"));
});

test("promotion needs a piece and can under-promote", function () {
  var state = fen("8/P6k/8/8/8/8/8/K7 w - -");
  assert.strictEqual(chess.play(state, { from: at("a7"), to: at("a8") }), null);
  assert.strictEqual(chess.play(state, { from: at("a7"), to: at("a8"), promotion: "k" }), null);
  assert.strictEqual(run(state, "a7a8n").board[at("a8")], "N");
});

test("checkmate names the winner and ends the game", function () {
  var state = run(chess.newGame(), "f2f3 e7e5 g2g4 d8h4");
  assert.deepStrictEqual(chess.result(state), { winner: 1, reason: "Checkmate" });
  assert.deepStrictEqual(chess.legalMoves(state), []);
  assert.strictEqual(chess.play(state, { from: at("a2"), to: at("a3") }), null);
  assert.ok(chess.inCheck(state));
});

test("stalemate is a draw", function () {
  assert.deepStrictEqual(chess.result(fen("7k/5Q2/6K1/8/8/8/8/8 b - -")),
    { winner: null, reason: "Stalemate" });
});

test("fifty-move rule, unless the last move mates", function () {
  var quiet = run(fen("4k3/8/8/8/8/8/8/R3K3 w - - 99"), "a1a2");
  assert.strictEqual(chess.result(quiet).reason, "Fifty-move rule");
  var mate = run(fen("7k/8/6K1/8/8/8/8/R7 w - - 99"), "a1a8");
  assert.strictEqual(chess.result(mate).reason, "Checkmate");
});

test("threefold repetition", function () {
  var shuffle = "g1f3 g8f6 f3g1 f6g8";
  var twice = run(chess.newGame(), shuffle);
  assert.strictEqual(chess.result(twice), null);
  var thrice = run(twice, shuffle);
  assert.strictEqual(chess.result(thrice).reason, "Threefold repetition");
  assert.strictEqual(chess.play(thrice, { from: at("e2"), to: at("e4") }), null);
});

test("the history is cleared by pawn moves and captures", function () {
  var state = run(chess.newGame(), "g1f3 g8f6 e2e4");
  assert.strictEqual(state.seen.length, 1);
});

test("insufficient material", function () {
  ["4k3/8/8/8/8/8/8/4K3", "4k3/8/8/8/8/8/8/3NK3", "4k3/8/8/8/8/8/8/2B1K3",
    "4kb2/8/8/8/8/8/8/2B1K3"].forEach(function (board) {
    assert.strictEqual(chess.result(fen(board + " w - -")).reason, "Insufficient material", board);
  });
  ["2b1k3/8/8/8/8/8/8/2B1K3", "4k3/8/8/8/8/8/8/2NNK3", "4k3/8/8/8/8/8/4P3/4K3",
    "4kn2/8/8/8/8/8/8/2B1K3"].forEach(function (board) {
    assert.strictEqual(chess.result(fen(board + " w - -")), null, board);
  });
});

test("the computer finds mate in one and takes a free queen", function () {
  var mate = chess.choose(fen("6k1/5ppp/8/8/8/8/5PPP/R5K1 w - -"), "hard");
  assert.deepStrictEqual(mate, { from: at("a1"), to: at("a8") });
  var free = chess.choose(fen("4k3/8/8/3q4/8/8/8/3RK3 w - -"), "medium");
  assert.deepStrictEqual(free, { from: at("d1"), to: at("d5") });
});

test("every level answers with a legal move in bounded time", function () {
  var state = fen("r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq -");
  ["easy", "medium", "hard"].forEach(function (level) {
    var before = JSON.stringify(state);
    var started = Date.now();
    var move = chess.choose(state, level);
    assert.ok(Date.now() - started < 2500, level);
    assert.ok(chess.play(state, move), level);
    assert.strictEqual(JSON.stringify(state), before);
  });
  assert.strictEqual(chess.choose(fen("7k/5Q2/6K1/8/8/8/8/8 b - -"), "hard"), null);
});

test("the computer can finish off a bare king", function () {
  ["4k3/8/8/8/8/8/8/3QK3", "4k3/8/8/8/8/8/8/R3K3"].forEach(function (board) {
    var state = fen(board + " w - -");
    var plies = 0;
    while (!chess.result(state) && plies < 100) {
      state = chess.play(state, chess.choose(state, "medium", { time: 5000 }));
      plies += 1;
    }
    assert.strictEqual(chess.result(state).reason, "Checkmate", board);
  });
});
