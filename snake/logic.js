/* The rules, with no page attached, so they can be tested. */
(function (root, factory) {
  "use strict";

  if (typeof module === "object" && module.exports) {
    module.exports = factory();
  } else {
    root.Snake = factory();
  }
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  var SIZE = 17;
  // Milliseconds per step.
  var SPEEDS = { slow: 190, normal: 135, fast: 90 };
  var DIRECTIONS = {
    up: { x: 0, y: -1 },
    down: { x: 0, y: 1 },
    left: { x: -1, y: 0 },
    right: { x: 1, y: 0 }
  };
  // The fastest the snake gets, and how much each bite shortens a step.
  var QUICKEST = 0.7;
  var QUICKEN = 0.008;
  // Turns remembered ahead of the snake: enough for a quick U-turn.
  var QUEUE = 3;

  function opposite(a, b) {
    return DIRECTIONS[a].x + DIRECTIONS[b].x === 0 && DIRECTIONS[a].y + DIRECTIONS[b].y === 0;
  }

  function occupies(cells, x, y) {
    return cells.some(function (cell) { return cell.x === x && cell.y === y; });
  }

  // A random empty square, or null when the snake fills the board.
  function placeFood(game, random) {
    var taken = {};
    game.snake.forEach(function (cell) { taken[cell.y * game.size + cell.x] = true; });
    var free = [];
    for (var i = 0; i < game.size * game.size; i += 1) {
      if (!taken[i]) {
        free.push(i);
      }
    }
    if (!free.length) {
      return null;
    }
    var at = free[Math.floor((random || Math.random)() * free.length)];
    return { x: at % game.size, y: Math.floor(at / game.size) };
  }

  // The snake is a list of squares, head first.
  function newGame(options, random) {
    var settings = options || {};
    var size = settings.size || SIZE;
    var middle = Math.floor(size / 2);
    var head = Math.floor(size / 3);
    var game = {
      size: size,
      wrap: Boolean(settings.wrap),
      snake: [
        { x: head, y: middle },
        { x: head - 1, y: middle },
        { x: head - 2, y: middle }
      ],
      direction: "right",
      queue: [],
      food: null,
      score: 0,
      over: false,
      won: false
    };
    game.food = placeFood(game, random);
    return game;
  }

  // Each turn is checked against the one before it, not against the way the
  // snake is moving now, so two quick presses can never fold it into itself.
  function turn(game, direction) {
    var last = game.queue.length ? game.queue[game.queue.length - 1] : game.direction;
    if (game.over || !DIRECTIONS[direction] || game.queue.length >= QUEUE ||
        direction === last || opposite(direction, last)) {
      return false;
    }
    game.queue.push(direction);
    return true;
  }

  // Moves one square. Returns "move", "eat", "dead", "won", or null once over.
  function step(game, random) {
    if (game.over) {
      return null;
    }
    if (game.queue.length) {
      game.direction = game.queue.shift();
    }
    var by = DIRECTIONS[game.direction];
    var x = game.snake[0].x + by.x;
    var y = game.snake[0].y + by.y;
    if (game.wrap) {
      x = (x + game.size) % game.size;
      y = (y + game.size) % game.size;
    }
    var eating = Boolean(game.food) && game.food.x === x && game.food.y === y;
    // The tail moves out of the way, unless the snake is growing.
    var body = eating ? game.snake : game.snake.slice(0, -1);
    if (x < 0 || y < 0 || x >= game.size || y >= game.size || occupies(body, x, y)) {
      game.over = true;
      game.queue = [];
      return "dead";
    }
    game.snake = [{ x: x, y: y }].concat(body);
    if (!eating) {
      return "move";
    }
    game.score += 1;
    game.food = placeFood(game, random);
    if (!game.food) {
      game.over = true;
      game.won = true;
      return "won";
    }
    return "eat";
  }

  // Milliseconds per step: the chosen speed, a little quicker with every bite.
  function interval(speed, score) {
    return Math.round(SPEEDS[speed] * Math.max(QUICKEST, 1 - score * QUICKEN));
  }

  // The body as lines to draw, in squares, with the last step only `progress`
  // done. `tail` is the square the tail left on that step, or null. A step
  // through an edge is drawn twice: leaving one side and entering the other.
  function segments(game, tail, progress) {
    var lines = [];
    function add(a, b, from, to) {
      function delta(d) {
        return Math.abs(d) > 1 ? -Math.sign(d) : d;
      }
      var dx = delta(b.x - a.x);
      var dy = delta(b.y - a.y);
      lines.push([{ x: a.x + dx * from, y: a.y + dy * from }, { x: a.x + dx * to, y: a.y + dy * to }]);
      if (dx !== b.x - a.x || dy !== b.y - a.y) {
        lines.push([{ x: b.x - dx * (1 - from), y: b.y - dy * (1 - from) },
          { x: b.x - dx * (1 - to), y: b.y - dy * (1 - to) }]);
      }
    }
    var body = game.snake;
    if (body.length === 1) {
      return [[body[0], body[0]]];
    }
    if (tail) {
      add(tail, body[body.length - 1], progress, 1);
    }
    for (var i = body.length - 1; i > 1; i -= 1) {
      add(body[i], body[i - 1], 0, 1);
    }
    add(body[1], body[0], 0, progress);
    return lines;
  }

  return {
    interval: interval, segments: segments,
    SIZE: SIZE, SPEEDS: SPEEDS, DIRECTIONS: DIRECTIONS,
    opposite: opposite, newGame: newGame, placeFood: placeFood, turn: turn, step: step
  };
});
