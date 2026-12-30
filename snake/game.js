(function () {
  "use strict";

  var logic = window.Snake;
  var BEST_KEY = "snake.best";
  var SPEED_KEY = "snake.speed";
  var MUTE_KEY = "snake.muted";
  var SWIPE_PX = 12;
  var MIN_GAP = 45; // the soonest a turn can follow the last step
  var KEYS = {
    ArrowUp: "up", ArrowDown: "down", ArrowLeft: "left", ArrowRight: "right",
    KeyW: "up", KeyS: "down", KeyA: "left", KeyD: "right"
  };

  var board = document.getElementById("board");
  var canvas = document.getElementById("canvas");
  var context = canvas.getContext("2d");
  var status = document.getElementById("status");
  var playButton = document.getElementById("play");
  var soundToggle = document.getElementById("sound-toggle");
  var reset = document.getElementById("score-reset");
  var optionsToggle = document.getElementById("options-toggle");
  var sound = window.GameSound.createSoundEngine(window);

  var game;
  var phase; // "ready", "running", "paused" or "over"
  var timer = 0;
  var record = -1; // the best score when this game began
  var swipe = null;
  var frame = 0;
  var last = null; // what the latest step changed, while it is still on its way
  var stepped = 0; // when that step was taken
  var spent = 0; // how much of the current step had passed at a pause
  var still = window.matchMedia("(prefers-reduced-motion: reduce)");

  function read(key) {
    try {
      return window.localStorage.getItem(key);
    } catch (error) {
      return null;
    }
  }

  function write(key, value) {
    try {
      window.localStorage.setItem(key, value);
    } catch (error) {
      // Still counts for this visit.
    }
  }

  var best = {};
  try {
    best = JSON.parse(read(BEST_KEY)) || {};
  } catch (error) {
    best = {};
  }

  function chosen(name) {
    return document.querySelector('input[name="' + name + '"]:checked').value;
  }

  // Bests are kept apart for every speed.
  function mode() {
    return chosen("speed") + "-wrap";
  }

  function showNumbers() {
    var top = best[mode()];
    document.getElementById("score").textContent = game.score;
    document.getElementById("best").textContent = top > 0 ? top : "–";
    reset.setAttribute("aria-disabled", Object.keys(best).length ? "false" : "true");
  }

  function draw() {
    var width = canvas.clientWidth;
    var ratio = window.devicePixelRatio || 1;
    var pixels = Math.round(width * ratio);
    if (!width) {
      return;
    }
    if (canvas.width !== pixels) {
      canvas.width = pixels;
      canvas.height = pixels;
    }
    var styles = window.getComputedStyle(document.documentElement);
    function colour(name) {
      return styles.getPropertyValue(name).trim();
    }
    var cell = width / game.size;
    function middle(n) {
      return (n + 0.5) * cell;
    }
    function dot(x, y, radius, fill) {
      context.beginPath();
      context.arc(x, y, radius, 0, Math.PI * 2);
      context.fillStyle = fill;
      context.fill();
    }

    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    context.clearRect(0, 0, width, width);

    var progress = 1;
    if (last && !still.matches) {
      var passed = phase === "running" ? window.performance.now() - stepped : spent;
      progress = Math.min(1, passed / (duration() * 0.6));
    }
    function apple(at) {
      dot(middle(at.x), middle(at.y), cell * 0.34, colour("--food"));
    }
    if (game.food) {
      apple(game.food);
    }
    // The bite stays until the head gets there.
    if (last && last.eaten && progress < 0.6) {
      apple(last.eaten);
    }

    // One rounded ribbon, broken where the snake wraps round an edge.
    var lines = logic.segments(game, last && last.tail, progress);
    var end = null;
    context.beginPath();
    lines.forEach(function (line) {
      var from = line[0];
      var to = line[1];
      if (!end || end.x !== from.x || end.y !== from.y) {
        context.moveTo(middle(from.x), middle(from.y));
      }
      context.lineTo(middle(to.x), middle(to.y));
      end = to;
    });
    context.lineWidth = cell * 0.72;
    context.lineCap = "round";
    context.lineJoin = "round";
    context.strokeStyle = colour("--snake");
    context.stroke();

    // The last line is the head's; through an edge, take whichever is on the board.
    var head = lines[lines.length - 1][1];
    if (head.x < -0.5 || head.y < -0.5 || head.x > game.size - 0.5 || head.y > game.size - 0.5) {
      head = lines[lines.length - 2][1];
    }
    // A slightly fuller, brighter tip is enough to show which end leads.
    dot(middle(head.x), middle(head.y), cell * 0.44, colour("--head"));
  }

  function duration() {
    return logic.interval(chosen("speed"), game.score);
  }

  function animate() {
    draw();
    if (phase === "running") {
      frame = window.requestAnimationFrame(animate);
    }
  }

  function setPhase(next, message) {
    // A pause holds the step part way, so pausing over and over buys no time.
    if (phase === "running" && next === "paused") {
      spent = Math.min(duration(), window.performance.now() - stepped);
    }
    var resumed = phase === "paused" && next === "running";
    phase = next;
    window.clearTimeout(timer);
    window.cancelAnimationFrame(frame);
    if (next === "running") {
      var done = resumed ? spent : 0;
      stepped = window.performance.now() - done;
      timer = window.setTimeout(tick, duration() - done);
      frame = window.requestAnimationFrame(animate);
    }
    playButton.textContent =
      { ready: "Play", running: "Pause", paused: "Resume", over: "Play again" }[next];
    // "Play again" says it all once a game is over.
    document.getElementById("restart").hidden = next === "over";
    status.textContent = message;
    status.classList.toggle("finished", next === "over");
  }

  function newGame() {
    game = logic.newGame({ wrap: true });
    record = best[mode()] || 0;
    last = null;
    setPhase("ready", "Click, swipe or press an arrow to start.");
    showNumbers();
    draw();
  }

  function start() {
    if (phase === "over") {
      newGame();
    }
    setPhase("running", "");
  }

  function pause() {
    if (phase === "running") {
      setPhase("paused", "Paused");
    }
  }

  function tick() {
    var tail = game.snake[game.snake.length - 1];
    var food = game.food;
    var result = logic.step(game);
    stepped = window.performance.now();
    last = result === "dead" ? null :
      result === "move" ? { tail: tail, eaten: null } : { tail: null, eaten: food };
    if (result === "eat" || result === "won") {
      if (!(best[mode()] >= game.score)) {
        best[mode()] = game.score;
        write(BEST_KEY, JSON.stringify(best));
      }
      showNumbers();
    }
    if (result === "dead" || result === "won") {
      var message = result === "won" ? "You filled the board" :
        "Game over";
      status.dataset.detail = "You scored " + game.score + "." +
        (game.score > record ? " That’s your best yet." : "");
      last = null;
      setPhase("over", message);
      draw();
      sound.play(result === "won" ? "win" : "lose");
      return;
    }
    if (result === "eat") {
      sound.play("eat");
    }
    timer = window.setTimeout(tick, duration());
  }

  function steer(direction) {
    if (phase === "over") {
      return;
    }
    var queued = logic.turn(game, direction);
    // Pressing the way it already faces is enough to set off.
    if (phase !== "running" && (queued || direction === game.direction)) {
      start();
    }
    // Turn now rather than at the next beat. A very quick second turn waits a
    // moment, so both can be seen and tapping cannot be used to race.
    if (queued && phase === "running") {
      window.clearTimeout(timer);
      timer = window.setTimeout(tick,
        Math.max(0, MIN_GAP - (window.performance.now() - stepped)));
    }
  }

  // A click turns the snake towards it: left or right of the head when it is
  // moving up or down, above or below when it is moving sideways.
  function steerToward(x, y) {
    var box = canvas.getBoundingClientRect();
    var cell = box.width / game.size;
    var head = game.snake[0];
    var dx = x - (box.left + (head.x + 0.5) * cell);
    var dy = y - (box.top + (head.y + 0.5) * cell);
    var facing = game.queue.length ? game.queue[game.queue.length - 1] : game.direction;
    var sideways = facing === "left" || facing === "right";
    var off = sideways ? dy : dx;
    if (Math.abs(off) < cell / 2) {
      start(); // straight ahead: just set off
      return;
    }
    steer(sideways ? (off < 0 ? "up" : "down") : (off < 0 ? "left" : "right"));
  }

  function optionsOpen() {
    return optionsToggle.getAttribute("aria-expanded") === "true";
  }

  document.addEventListener("keydown", function (event) {
    if (event.ctrlKey || event.metaKey || event.altKey || optionsOpen()) {
      return;
    }
    var direction = KEYS[event.key] || KEYS[event.code];
    if (direction) {
      event.preventDefault();
      steer(direction);
      return;
    }
    // A focused button or link already answers Space itself.
    var onControl = event.target.closest && event.target.closest("button, a, input");
    if (event.code === "KeyP" || (!onControl && (event.key === " " || event.key === "Enter"))) {
      event.preventDefault();
      if (!event.repeat) {
        if (phase === "running") {
          pause();
        } else {
          start();
        }
      }
    }
  });

  board.addEventListener("pointerdown", function (event) {
    if (!event.isPrimary || event.button > 0) {
      return;
    }
    swipe = { id: event.pointerId, x: event.clientX, y: event.clientY, moved: false };
    // A mouse turns on the press. A finger waits, in case it is a swipe.
    if (event.pointerType === "mouse" && phase !== "over") {
      steerToward(event.clientX, event.clientY);
    }
    if (board.setPointerCapture) {
      board.setPointerCapture(event.pointerId);
    }
  });
  board.addEventListener("pointermove", function (event) {
    if (!swipe || event.pointerId !== swipe.id) {
      return;
    }
    var across = event.clientX - swipe.x;
    var down = event.clientY - swipe.y;
    if (Math.max(Math.abs(across), Math.abs(down)) < SWIPE_PX) {
      return;
    }
    // Measure the next turn from here, so one drag can steer many times.
    swipe.x = event.clientX;
    swipe.y = event.clientY;
    swipe.moved = true;
    steer(Math.abs(across) > Math.abs(down) ?
      (across > 0 ? "right" : "left") : (down > 0 ? "down" : "up"));
  });
  board.addEventListener("pointerup", function (event) {
    if (!swipe || event.pointerId !== swipe.id) {
      return;
    }
    // A plain tap sets off or carries on, but never discards a finished game.
    if (!swipe.moved && event.pointerType !== "mouse" && phase !== "over") {
      steerToward(event.clientX, event.clientY);
    }
    swipe = null;
  });
  board.addEventListener("pointercancel", function () {
    swipe = null;
  });

  // A mouse click leaves focus alone, so Space still pauses afterwards
  // instead of pressing the button again.
  Array.prototype.forEach.call(document.querySelectorAll(".actions button"), function (button) {
    button.addEventListener("mousedown", function (event) { event.preventDefault(); });
  });
  playButton.addEventListener("click", function () {
    if (phase === "running") {
      pause();
    } else {
      start();
    }
  });
  document.getElementById("restart").addEventListener("click", newGame);

  document.addEventListener("visibilitychange", function () {
    if (document.hidden) {
      pause();
    }
  });
  window.addEventListener("pagehide", pause);
  window.addEventListener("blur", pause);
  window.addEventListener("help-open", pause);
  // The snake must not run on behind the Options panel.
  new MutationObserver(function () {
    if (optionsOpen()) {
      pause();
    }
  }).observe(optionsToggle, { attributes: true, attributeFilter: ["aria-expanded"] });
  new MutationObserver(draw)
    .observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  window.addEventListener("resize", draw);

  function showSound() {
    soundToggle.setAttribute("aria-checked", sound.isMuted() ? "false" : "true");
  }
  sound.setMuted(read(MUTE_KEY) === "1");
  showSound();
  soundToggle.addEventListener("click", function () {
    var muted = sound.setMuted(!sound.isMuted());
    write(MUTE_KEY, muted ? "1" : "0");
    showSound();
  });
  reset.addEventListener("click", function () {
    best = {};
    record = 0;
    write(BEST_KEY, "{}");
    showNumbers();
  });
  [["speed", SPEED_KEY]].forEach(function (setting) {
    var inputs = document.querySelectorAll('input[name="' + setting[0] + '"]');
    Array.prototype.forEach.call(inputs, function (input) {
      if (input.value === read(setting[1])) {
        input.checked = true;
      }
      input.addEventListener("change", function () {
        write(setting[1], input.value);
        newGame();
      });
    });
  });

  newGame();
})();
