(function () {
  "use strict";

  var logic = window.MemoryMatch;
  var BEST_KEY = "memory.best";
  var SIZE_KEY = "memory.size";
  var PLAYERS_KEY = "memory.players";
  var LEVEL_KEY = "memory.level";
  var SHOW_MS = 1000; // how long a missed pair stays up
  var THINK_MS = 600; // the computer's pause before each card

  // Pictures that differ in outline and colour at a glance, drawn by the
  // device's own emoji font.
  var SYMBOLS = [
    ["Apple", "\u{1F34E}"], ["Dog", "\u{1F436}"], ["Rocket", "\u{1F680}"], ["Guitar", "\u{1F3B8}"],
    ["Cactus", "\u{1F335}"], ["Football", "\u26BD"], ["Pizza", "\u{1F355}"], ["Octopus", "\u{1F419}"],
    ["Rainbow", "\u{1F308}"], ["Key", "\u{1F511}"], ["Mushroom", "\u{1F344}"], ["Balloon", "\u{1F388}"],
    ["Bicycle", "\u{1F6B2}"], ["Frog", "\u{1F438}"], ["Sailboat", "\u26F5"], ["Moon", "\u{1F319}"]
  ];

  var field = document.getElementById("field");
  var status = document.getElementById("status");
  var announce = document.getElementById("announce");
  var soundToggle = document.getElementById("sound-toggle");
  var reset = document.getElementById("score-reset");
  var sound = window.GameSound.createSoundEngine(window);

  var game, size, started, clock, pending, seconds, thinking;
  var versus = false; // player 2 is the computer
  var friend = null;
  var me = 1; // which player this screen is; 2 only for an online guest
  var sent = false; // a card asked for, not yet turned by the server
  var forfeited = false;
  var seen = []; // the cards the computer still remembers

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
    var saved = JSON.parse(read(BEST_KEY)) || {};
    Object.keys(logic.SIZES).forEach(function (key) {
      if (saved[key] && saved[key].moves > 0 && saved[key].time >= 0) {
        best[key] = saved[key];
      }
    });
  } catch (error) {
    best = {};
  }

  function byId(id) {
    return document.getElementById(id);
  }

  function chosen(name) {
    return document.querySelector('input[name="' + name + '"]:checked').value;
  }

  function showTime() {
    seconds = started ? Math.floor((Date.now() - started) / 1000) : seconds;
    byId("time").textContent = logic.clock(seconds);
  }

  function online() {
    return chosen("players") === "online";
  }

  function ended() {
    return forfeited || logic.done(game);
  }

  // Scores and outlines are shown from this screen's side: "1" is always the left.
  function side(player) {
    return !player ? 0 : player === me ? 1 : 2;
  }

  function showNumbers() {
    var two = game.players === 2;
    document.querySelector(".game").classList.toggle("versus", two);
    byId("left-label").textContent = versus || online() ? "You" : two ? "Player 1" : "Moves";
    byId("left").textContent = two ? game.scores[me - 1] : game.moves;
    byId("right-label").textContent = versus ? "Computer" : online() ? "Friend" : two ? "Player 2" : "Best";
    byId("right").textContent = two ? game.scores[2 - me] : best[size] ? best[size].moves : "–";
    byId("right-note").textContent = !two && best[size] ? logic.clock(best[size].time) : "";
    var playing = two && !ended() && (!online() || Boolean(friend && friend.connected()));
    byId("left-item").classList.toggle("turn", playing && game.turn === me);
    byId("right-item").classList.toggle("turn", playing && game.turn !== me);
    // Online, a new game is offered only once this one is over.
    byId("restart").hidden = online() && !ended();
    reset.setAttribute("aria-disabled", Object.keys(best).length ? "false" : "true");
  }

  function render() {
    Array.prototype.forEach.call(field.children, function (card, i) {
      var up = logic.faceUp(game, i);
      var owner = game.owner[i];
      // Online, a card's face is unknown until it has been turned.
      var name = up ? SYMBOLS[game.cards[i]][0] : "";
      card.classList.toggle("up", up);
      card.classList.toggle("matched", owner > 0);
      card.setAttribute("aria-disabled", up ? "true" : "false");
      // Whose pair it is shows as the outline; the label says it in words.
      card.dataset.owner = owner && game.players === 2 ? side(owner) : "";
      card.setAttribute("aria-label", "Row " + (Math.floor(i / game.columns) + 1) +
        ", column " + (i % game.columns + 1) + ", " +
        (!up ? "face down" : name + (owner ? ", matched" +
          (game.players === 2 ? " by " + playerName(owner) : "") : "")));
    });
    showNumbers();
  }

  function playerName(number) {
    if (online()) {
      return number === me ? "you" : "your friend";
    }
    if (versus) {
      return number === 1 ? "you" : "the computer";
    }
    return "player " + number;
  }

  function turnText() {
    if (online() && !(friend && friend.connected())) {
      return "Play a friend online";
    }
    if (game.players === 2) {
      var whose = online() ? (game.turn === me ? "Your" : "Friend’s") :
        !versus ? "Player " + game.turn + "’s" : game.turn === 1 ? "Your" : "Computer’s";
      return whose + " turn · " + game.moves + (game.moves === 1 ? " move" : " moves");
    }
    return game.moves || game.open.length ? "Keep going." : "Flip any two cards.";
  }

  function settle() {
    window.clearTimeout(pending);
    if (logic.settle(game)) {
      status.textContent = turnText();
      render();
      think();
    }
  }

  function computersTurn() {
    return versus && game.turn === 2 && !logic.done(game);
  }

  // Queues the computer's next card when it is its go.
  function think() {
    window.clearTimeout(thinking);
    if (computersTurn() && game.open.length < 2) {
      thinking = window.setTimeout(function () {
        turnUp(logic.choose(game, seen));
      }, THINK_MS);
    }
  }

  function finish() {
    showTime();
    window.clearInterval(clock);
    started = 0;
    var text;
    if (game.players === 2) {
      var won = logic.winner(game);
      var high = Math.max(game.scores[0], game.scores[1]);
      var low = Math.min(game.scores[0], game.scores[1]);
      text = !won ? "It’s a tie, " + high + "–" + low :
        (online() ? (won === me ? "You win " : "Your friend wins ")
          : !versus ? "Player " + won + " wins " : won === 1 ? "You win " : "Computer wins ") +
        high + "–" + low;
      sound.play(!won ? "draw" : (versus && won === 2) || (online() && won !== me) ? "lose" : "win");
    } else {
      var result = { moves: game.moves, time: seconds };
      text = "All matched in " + game.moves + " moves";
      if (logic.better(result, best[size])) {
        text = "New best: " + game.moves + " moves";
        best[size] = result;
        write(BEST_KEY, JSON.stringify(best));
      }
      sound.play("win");
    }
    status.textContent = text;
    status.classList.add("finished");
  }

  function act(index) {
    if (online()) {
      ask(index);
      return;
    }
    // Choosing the next card does not wait for a missed pair to turn back,
    // unless the turn is about to pass to the computer.
    if (game.open.length === 2 && !logic.faceUp(game, index) &&
        (!versus || game.turn === 2)) {
      settle();
    }
    if (!computersTurn()) {
      turnUp(index);
    }
  }

  function turnUp(index) {
    var outcome = logic.flip(game, index);
    if (!outcome) {
      return;
    }
    if (versus) {
      seen = logic.remember(seen, index, logic.RECALL[chosen("level")]);
    }
    if (!started) {
      started = Date.now();
      clock = window.setInterval(showTime, 250);
    }
    var name = SYMBOLS[game.cards[index]][0];
    announce.textContent = name + (outcome === "match" ? ", a match" :
      outcome === "miss" ? ", no match" : "");
    if (logic.done(game)) {
      finish();
    } else {
      status.textContent = turnText();
      sound.play(outcome === "match" ? "match" : outcome === "miss" ? "miss" : "soft");
    }
    if (outcome === "miss") {
      pending = window.setTimeout(settle, SHOW_MS);
    }
    render();
    think();
  }

  // Online, the server turns the card; this only asks.
  function ask(index) {
    if (!friend || !friend.connected() || sent || ended() || logic.faceUp(game, index)) {
      return;
    }
    // A missed pair still showing has already passed the turn.
    var missed = game.open.length === 2;
    if ((missed ? 3 - game.turn : game.turn) !== me) {
      return;
    }
    if (missed) {
      settle();
    }
    sent = true;
    friend.send({ type: "flip", index: index });
  }

  function setFace(card, symbol) {
    var face = card.querySelector(".face");
    var picture = document.createElement("span");
    picture.className = "picture";
    picture.textContent = SYMBOLS[symbol][1];
    face.textContent = "";
    face.appendChild(picture);
  }

  function makeCard(symbol, index) {
    var card = document.createElement("button");
    card.type = "button";
    card.className = "card";
    card.dataset.index = index;
    card.tabIndex = index ? -1 : 0;
    card.innerHTML = '<span class="flipper" aria-hidden="true"><span class="side back"></span>' +
      '<span class="side face"></span></span>';
    if (symbol !== null) {
      setFace(card, symbol);
    }
    return card;
  }

  // A board of unknown cards, to be learned one flip at a time.
  function blank(columns, rows) {
    var cards = new Array(columns * rows).fill(null);
    return {
      columns: columns, rows: rows, cards: cards, owner: cards.map(function () { return 0; }),
      open: [], players: 2, turn: 1, scores: [0, 0], moves: 0
    };
  }

  function newGame(dealt) {
    window.clearInterval(clock);
    window.clearTimeout(pending);
    window.clearTimeout(thinking);
    size = chosen("size");
    versus = chosen("players") === "computer";
    seen = [];
    byId("difficulty").hidden = !versus;
    sent = false;
    forfeited = false;
    if (!online()) {
      me = 1;
      game = logic.newGame(size, versus ? 2 : Number(chosen("players")));
    } else {
      var shape = dealt || logic.SIZES[size];
      game = blank(shape.columns, shape.rows);
    }
    started = 0;
    seconds = 0;
    showTime();
    field.textContent = "";
    field.style.setProperty("--columns", game.columns);
    field.style.setProperty("--rows", game.rows);
    game.cards.forEach(function (symbol, i) {
      field.appendChild(makeCard(symbol, i));
    });
    status.textContent = turnText();
    status.classList.remove("finished");
    announce.textContent = "";
    render();
  }

  function indexOf(event) {
    var card = event.target.closest(".card");
    return card ? Number(card.dataset.index) : -1;
  }

  field.addEventListener("click", function (event) {
    var index = indexOf(event);
    if (index >= 0) {
      act(index);
    }
  });
  field.addEventListener("keydown", function (event) {
    var from = indexOf(event);
    var steps = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -game.columns, ArrowDown: game.columns };
    var step = steps[event.key];
    if (from < 0 || !step) {
      return;
    }
    event.preventDefault();
    var to = from + step;
    var sameRow = Math.floor(to / game.columns) === Math.floor(from / game.columns);
    if (to < 0 || to >= game.cards.length || (Math.abs(step) === 1 && !sameRow)) {
      return;
    }
    field.children[to].focus();
  });
  // The arrow keys and Tab both come back to the card last visited.
  field.addEventListener("focusin", function (event) {
    Array.prototype.forEach.call(field.children, function (card) {
      card.tabIndex = card === event.target ? 0 : -1;
    });
  });

  // What the server says happened.
  function receive(message) {
    if (message.type === "deal") {
      newGame(message);
    } else if (message.type === "flip" && !ended()) {
      if (game.open.length === 2) {
        settle();
      }
      sent = false;
      game.cards[message.index] = message.symbol;
      setFace(field.children[message.index], message.symbol);
      turnUp(message.index);
    } else if (message.type === "skip" && !ended()) {
      window.clearTimeout(pending);
      sent = false;
      game.open = [];
      game.turn = message.yours ? me : 3 - me;
      status.textContent = turnText();
      render();
    } else if (message.type === "forfeit" && !ended()) {
      forfeited = true;
      window.clearTimeout(pending);
      window.clearInterval(clock);
      status.textContent = message.won ? "Your friend ran out of time. You win!"
        : "Time ran out. Your friend wins";
      status.classList.add("finished");
      sound.play(message.won ? "win" : "lose");
      render();
    } else if (message.type === "restart") {
      newGame();
    }
  }

  byId("restart").addEventListener("click", function () {
    if (online() && friend) {
      friend.send({ type: "restart" });
    }
    newGame();
  });
  soundToggle.addEventListener("click", function () {
    var muted = !sound.isMuted();
    sound.setMuted(muted);
    soundToggle.setAttribute("aria-checked", muted ? "false" : "true");
  });
  reset.addEventListener("click", function () {
    best = {};
    write(BEST_KEY, "{}");
    showNumbers();
  });
  [["size", SIZE_KEY], ["players", PLAYERS_KEY], ["level", LEVEL_KEY]].forEach(function (setting) {
    var inputs = document.querySelectorAll('input[name="' + setting[0] + '"]');
    Array.prototype.forEach.call(inputs, function (input) {
      if (input.value === read(setting[1])) {
        input.checked = true;
      }
      input.addEventListener("change", function () {
        // A reload cannot resume an online game, so that choice is not saved.
        if (input.value !== "online") {
          write(setting[1], input.value);
        }
        if (setting[0] === "players") {
          if (friend) {
            friend.stop();
          }
          newGame();
          if (online() && friend) {
            friend.start();
          }
        } else if (setting[0] === "size" && online() && friend && friend.connected()) {
          // Takes effect with the next deal, not in the middle of this one.
          return;
        } else {
          newGame();
        }
      });
    });
  });

  function choose(value) {
    document.querySelector('input[name="players"][value="' + value + '"]').checked = true;
  }

  // Back to whichever offline choice was last made.
  function offline() {
    choose(read(PLAYERS_KEY) || "1");
    friend.stop();
    newGame();
  }

  if (window.Friend) {
    friend = window.Friend({
      game: "memory",
      mount: field,
      accept: function () {
        return { size: chosen("size") };
      },
      onCancel: offline,
      onConnect: function (host) {
        me = host ? 1 : 2;
        newGame();
      },
      onData: receive,
      onLeave: function () {
        newGame();
      }
    });
  }
  if (friend && window.Friend.invited()) {
    choose("online");
    newGame();
    friend.start();
  } else {
    newGame();
  }
})();
