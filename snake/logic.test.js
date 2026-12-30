var test = require("node:test");
var assert = require("node:assert/strict");
var snake = require("./logic");

function cells(list) {
  return list.map(function (pair) { return { x: pair[0], y: pair[1] }; });
}

// A game with the snake and food exactly where the test wants them.
function rigged(body, direction, options) {
  var game = snake.newGame(options);
  game.snake = cells(body);
  game.direction = direction;
  game.food = { x: game.size - 1, y: game.size - 1 };
  return game;
}

test("starts three long, heading right, with food off the snake", function () {
  for (var run = 0; run < 200; run += 1) {
    var game = snake.newGame();
    assert.equal(game.snake.length, 3);
    assert.equal(game.direction, "right");
    assert.ok(!game.snake.some(function (c) { return c.x === game.food.x && c.y === game.food.y; }));
  }
});

test("cannot reverse, directly or with two fast turns in one step", function () {
  var game = rigged([[5, 5], [4, 5], [3, 5]], "right");
  assert.equal(snake.turn(game, "left"), false);
  assert.equal(snake.turn(game, "up"), true);
  assert.equal(snake.turn(game, "down"), false);
  assert.equal(snake.turn(game, "left"), true);
  assert.equal(snake.step(game), "move");
  assert.deepEqual(game.snake[0], { x: 5, y: 4 });
  assert.equal(snake.step(game), "move");
  assert.deepEqual(game.snake[0], { x: 4, y: 4 });
});

test("the queue ignores repeats and nonsense, and is limited", function () {
  var game = rigged([[5, 5], [4, 5], [3, 5]], "right");
  assert.equal(snake.turn(game, "right"), false);
  assert.equal(snake.turn(game, "sideways"), false);
  ["up", "left", "down"].forEach(function (d) { assert.equal(snake.turn(game, d), true); });
  assert.equal(snake.turn(game, "right"), false);
  assert.equal(game.queue.length, 3);
});

test("walls end the game at all four edges, and nothing moves afterwards", function () {
  [[[16, 5], "right"], [[0, 5], "left"], [[5, 0], "up"], [[5, 16], "down"]].forEach(function (edge) {
    var game = rigged([edge[0]], edge[1]);
    assert.equal(snake.step(game), "dead");
    assert.equal(game.over, true);
    assert.equal(snake.step(game), null);
    assert.equal(snake.turn(game, "up"), false);
  });
});

test("wrap mode comes out of the opposite edge", function () {
  [[[16, 5], "right", [0, 5]], [[0, 5], "left", [16, 5]],
    [[5, 0], "up", [5, 16]], [[5, 16], "down", [5, 0]]].forEach(function (edge) {
    var game = rigged([edge[0]], edge[1], { wrap: true });
    assert.equal(snake.step(game), "move");
    assert.deepEqual(game.snake[0], cells([edge[2]])[0]);
  });
});

test("eating grows by one, scores, and puts new food on an empty square", function () {
  var game = rigged([[5, 5], [4, 5], [3, 5]], "right");
  game.food = { x: 6, y: 5 };
  assert.equal(snake.step(game, function () { return 0; }), "eat");
  assert.equal(game.score, 1);
  assert.equal(game.snake.length, 4);
  assert.deepEqual(game.food, { x: 0, y: 0 });
});

test("following the tail is safe, hitting the body is not", function () {
  var loop = rigged([[5, 5], [5, 6], [4, 6], [4, 5]], "up");
  snake.turn(loop, "left");
  assert.equal(snake.step(loop), "move");
  var longer = rigged([[5, 5], [5, 6], [4, 6], [4, 5], [3, 5]], "up");
  snake.turn(longer, "left");
  assert.equal(snake.step(longer), "dead");
});

test("filling the board wins", function () {
  var game = rigged([[0, 0], [0, 1], [1, 1]], "right", { size: 2 });
  game.food = { x: 1, y: 0 };
  assert.equal(snake.step(game), "won");
  assert.equal(game.won, true);
  assert.equal(game.food, null);
});

test("each bite quickens the step, down to a limit", function () {
  assert.equal(snake.interval("normal", 0), snake.SPEEDS.normal);
  assert.ok(snake.interval("normal", 10) < snake.interval("normal", 9));
  assert.equal(snake.interval("slow", 500), Math.round(snake.SPEEDS.slow * 0.7));
});

test("part way through a step the head and tail are between squares", function () {
  var game = rigged([[5, 5], [4, 5], [3, 5]], "right");
  var lines = snake.segments(game, { x: 2, y: 5 }, 0.5);
  assert.deepEqual(lines[0], cells([[2.5, 5], [3, 5]]));
  assert.deepEqual(lines[lines.length - 1], cells([[4, 5], [4.5, 5]]));
});

test("a step through an edge is drawn on both sides", function () {
  var game = rigged([[0, 5], [16, 5], [15, 5]], "right", { wrap: true });
  assert.deepEqual(snake.segments(game, null, 0.5).slice(-2),
    [cells([[16, 5], [16.5, 5]]), cells([[-1, 5], [-0.5, 5]])]);
});
