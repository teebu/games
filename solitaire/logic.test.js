var test = require("node:test");
var assert = require("node:assert/strict");
var game = require("./logic");

// card("hearts", "K")
function card(suit, rank) {
  return game.SUITS.indexOf(suit) * 13 + game.RANKS.indexOf(rank);
}

function table(piles) {
  var state = { draw: 1, stock: [], waste: [], hidden: [0, 0, 0, 0, 0, 0, 0] };
  for (var f = 0; f < 4; f += 1) state["f" + f] = [];
  for (var t = 0; t < 7; t += 1) state["t" + t] = [];
  return Object.assign(state, piles);
}

function run(suit, length) {
  var cards = [];
  for (var r = 0; r < length; r += 1) cards.push(card(suit, game.RANKS[r]));
  return cards;
}

test("a deal uses every card once, in the usual shape", function () {
  var state = game.deal(3);
  var all = state.stock.slice();
  for (var t = 0; t < 7; t += 1) {
    assert.equal(state["t" + t].length, t + 1);
    assert.equal(state.hidden[t], t);
    all = all.concat(state["t" + t]);
  }
  assert.equal(state.stock.length, 24);
  assert.equal(new Set(all).size, 52);
  assert.equal(state.draw, 3);
  assert.equal(game.deal("nonsense").draw, 1);
});

test("columns take the other colour, one lower; only kings fill a space", function () {
  var state = table({ t0: [card("spades", "8")], waste: [card("hearts", "7")] });
  assert.equal(game.canMove(state, "waste", 0, "t0"), true);
  state.waste = [card("clubs", "7")];
  assert.equal(game.canMove(state, "waste", 0, "t0"), false);
  assert.equal(game.canMove(state, "waste", 0, "t1"), false);
  state.waste = [card("clubs", "K")];
  assert.equal(game.canMove(state, "waste", 0, "t1"), true);
});

test("foundations build up by suit, one card at a time", function () {
  var state = table({ f2: run("hearts", 1), t0: [card("hearts", "2")], t1: [card("spades", "2")] });
  assert.equal(game.canMove(state, "t0", 0, "f2"), true);
  assert.equal(game.canMove(state, "t1", 0, "f2"), false);
  state.t3 = [card("hearts", "2"), card("spades", "A")];
  assert.equal(game.canMove(state, "t3", 0, "f2"), false);
});

test("only a face-up run or the top card can be picked up", function () {
  var state = table({ t0: [card("spades", "9"), card("hearts", "8"), card("clubs", "7")], waste: [0, 1] });
  state.hidden[0] = 1;
  assert.equal(game.movable(state, "t0", 0), null);
  assert.equal(game.movable(state, "t0", 1).length, 2);
  assert.equal(game.movable(state, "waste", 0), null);
  assert.equal(game.movable(state, "stock", 0), null);
  assert.equal(game.movable(state, "t0", 3), null);
  state.t0.push(card("clubs", "2"));
  assert.equal(game.movable(state, "t0", 1), null);
});

test("moving a run turns up the card beneath", function () {
  var state = table({ t0: [card("spades", "2"), card("hearts", "8"), card("clubs", "7")], t1: [card("clubs", "9")] });
  state.hidden[0] = 1;
  assert.equal(game.move(state, "t0", 1, "t1"), true);
  assert.equal(state.t1.length, 3);
  assert.equal(state.hidden[0], 0);
});

test("draw 3 turns three, takes what is left, then recycles in order", function () {
  var state = table({ draw: 3, stock: [1, 2, 3, 4] });
  game.drawStock(state);
  assert.deepEqual(state.waste, [4, 3, 2]);
  game.drawStock(state);
  assert.deepEqual(state.waste, [4, 3, 2, 1]);
  game.drawStock(state);
  assert.deepEqual(state.stock, [1, 2, 3, 4]);
  assert.deepEqual(state.waste, []);
  assert.equal(game.drawStock(table()), false);
});

test("a tap prefers a foundation and never shuffles a lone king about", function () {
  var state = table({ t0: [card("hearts", "A")], t1: [card("spades", "2")], t2: [card("clubs", "K")] });
  assert.equal(game.autoTarget(state, "t0", 0), "f0");
  assert.equal(game.autoTarget(state, "t2", 0), null);
  state.waste = [card("hearts", "K")];
  assert.equal(game.autoTarget(state, "waste", 0), "t3");
});

test("a clone does not share piles", function () {
  var state = game.deal(1);
  var copy = game.clone(state);
  game.drawStock(copy);
  copy.hidden[6] = 0;
  assert.equal(state.stock.length, 24);
  assert.equal(state.hidden[6], 6);
});

test("finishing plays out face-up cards, including those in the stock", function () {
  var state = table({
    f0: run("spades", 11), f1: run("hearts", 13), f2: run("clubs", 13), f3: run("diamonds", 13),
    stock: [card("spades", "K")], t0: [card("spades", "Q")]
  });
  var steps = game.finishPlan(state);
  assert.deepEqual(steps.map(function (s) { return s.from; }), ["t0", "stock", "waste"]);
  assert.equal(state.t0.length, 1, "the plan must not change the table");
});

test("finishing is not offered with face-down cards, or when stuck", function () {
  var state = table({ t0: [1, 0] });
  state.hidden[0] = 1;
  assert.equal(game.finishPlan(state), null);
  // The ace is under the two, and nothing can lift the two off it.
  assert.equal(game.finishPlan(table({ t0: [0, 1] })), null);
  // Draw 3 can only ever reach the top of this group, which is not the next card.
  assert.equal(game.finishPlan(table({ draw: 3, stock: [2, 0, 1] })), null);
});

test("won only with all 52 cards home", function () {
  var state = table({ f0: run("spades", 13), f1: run("hearts", 13), f2: run("clubs", 13), f3: run("diamonds", 12) });
  assert.equal(game.won(state), false);
  state.f3 = run("diamonds", 13);
  assert.equal(game.won(state), true);
});

test("stats keep bests, and an abandoned game breaks the streak", function () {
  var stats = game.emptyStats();
  game.winGame(game.startGame(stats), 200, 120);
  game.winGame(game.startGame(stats), 300, 100);
  assert.deepEqual([stats.streak, stats.bestTime, stats.fewestMoves], [2, 200, 100]);
  game.startGame(stats);
  game.startGame(stats);
  assert.deepEqual([stats.played, stats.won, stats.streak, stats.bestStreak], [4, 2, 0, 2]);
});

test("a hint goes home first, then uncovers, then turns the stock", function () {
  var state = table({ t0: [card("hearts", "A")], t1: [card("clubs", "9")] });
  assert.deepEqual(game.hint(state), { from: "t0", index: 0, to: "f0" });
  state = table({ t0: [card("spades", "2"), card("hearts", "8")], t1: [card("clubs", "9")] });
  state.hidden[0] = 1;
  assert.deepEqual(game.hint(state), { from: "t0", index: 1, to: "t1" });
  assert.deepEqual(game.hint(table({ stock: [card("hearts", "A")] })), { from: "stock" });
});

test("no hint when nothing can help, even with cards still to turn", function () {
  var state = table({ t0: [card("spades", "9")], stock: [card("clubs", "5"), card("spades", "5")] });
  assert.equal(game.hint(state), null);
  // Draw 3 never reaches the ace in the middle of the group.
  assert.equal(game.hint(table({ draw: 3, stock: [2, 0, 1] })), null);
  // Shifting a run between two matching cards gets nowhere.
  state = table({ t0: [card("spades", "9"), card("hearts", "8")], t1: [card("clubs", "9")] });
  assert.equal(game.hint(state), null);
});

test("part of a run moves aside to free a card for home", function () {
  var state = table({
    f0: run("hearts", 7),
    t0: [card("hearts", "8"), card("spades", "7")], t1: [card("diamonds", "8")]
  });
  assert.deepEqual(game.hint(state), { from: "t0", index: 1, to: "t1" });
});

test("finishing lays a waste card on a column to reach the one beneath", function () {
  var state = table({
    draw: 3, f0: run("spades", 11), f1: run("hearts", 11), f2: run("clubs", 13), f3: run("diamonds", 13),
    t0: [card("hearts", "K")],
    stock: [card("spades", "K"), card("spades", "Q"), card("hearts", "Q")]
  });
  var steps = game.finishPlan(state);
  assert.ok(steps.some(function (s) { return s.from === "waste" && s.to.charAt(0) === "t"; }));
});

test("following hints only ever reaches legal positions", function () {
  var seed = 7;
  function random() {
    seed = (seed * 48271) % 2147483647;
    return seed / 2147483647;
  }
  for (var n = 0; n < 60; n += 1) {
    var state = game.deal(n % 2 ? 3 : 1, random);
    for (var moves = 0; moves < 600; moves += 1) {
      var step = game.hint(state);
      if (!step) break;
      assert.ok(step.from === "stock" ? game.drawStock(state) : game.move(state, step.from, step.index, step.to));
    }
    var saved = { state: state, history: [], moves: 1, seconds: 0, started: true };
    assert.equal(game.restore(JSON.stringify(saved)) !== null, !game.won(state));
  }
});

test("a damaged saved game is refused", function () {
  var saved = { state: game.deal(1), history: [], moves: 0, seconds: 0, started: false };
  assert.deepEqual(game.restore(JSON.stringify(saved)), saved);
  [null, "", "{", "null", "{}"].forEach(function (text) {
    assert.equal(game.restore(text), null);
  });
  [{ moves: -1 }, { history: [null] }, { state: null }, { started: 1 },
    { state: Object.assign({}, saved.state, { waste: [saved.state.stock[0]] }) },
    { state: Object.assign({}, saved.state, { hidden: [1, 1, 2, 3, 4, 5, 6] }) }
  ].forEach(function (damage) {
    assert.equal(game.restore(JSON.stringify(Object.assign({}, saved, damage))), null);
  });
});
