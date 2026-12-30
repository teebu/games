/* The rules, with no page attached, so they can be tested. */
(function (root, factory) {
  "use strict";

  if (typeof module === "object" && module.exports) {
    module.exports = factory();
  } else {
    root.MemoryMatch = factory();
  }
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  // Never wider than 5, so cards stay big enough to tap on a phone.
  var SIZES = {
    small: { columns: 3, rows: 4 },
    medium: { columns: 4, rows: 4 },
    large: { columns: 5, rows: 6 }
  };

  // How many different symbols there are to deal from.
  var SYMBOLS = 16;

  function shuffle(list, random) {
    var pick = random || Math.random;
    for (var i = list.length - 1; i > 0; i -= 1) {
      var j = Math.floor(pick() * (i + 1));
      var held = list[i];
      list[i] = list[j];
      list[j] = held;
    }
    return list;
  }

  function newGame(size, players, random) {
    var shape = SIZES[size];
    var pairs = shape.columns * shape.rows / 2;
    var symbols = [];
    for (var s = 0; s < SYMBOLS; s += 1) {
      symbols.push(s);
    }
    var chosen = shuffle(symbols, random).slice(0, pairs);
    var cards = shuffle(chosen.concat(chosen), random);
    return {
      columns: shape.columns,
      rows: shape.rows,
      cards: cards,
      // 0 while unmatched, otherwise the number of the player who took it.
      owner: cards.map(function () { return 0; }),
      open: [], // face up and not yet matched: at most two
      players: players === 2 ? 2 : 1,
      turn: 1,
      scores: [0, 0],
      moves: 0
    };
  }

  function faceUp(game, index) {
    return game.owner[index] > 0 || game.open.indexOf(index) !== -1;
  }

  function done(game) {
    return game.owner.every(Boolean);
  }

  // Turns a card up. Returns "first", "match" or "miss", or null if nothing
  // happened. A miss stays face up until settle().
  function flip(game, index) {
    if (!(index >= 0 && index < game.cards.length) || faceUp(game, index) || game.open.length > 1) {
      return null;
    }
    game.open.push(index);
    if (game.open.length === 1) {
      return "first";
    }
    game.moves += 1;
    var first = game.open[0];
    if (game.cards[first] !== game.cards[index]) {
      return "miss";
    }
    game.owner[first] = game.owner[index] = game.turn;
    game.scores[game.turn - 1] += 1;
    game.open = [];
    return "match";
  }

  // Turns a missed pair back down and passes the turn. A match keeps it.
  function settle(game) {
    if (game.open.length < 2) {
      return false;
    }
    game.open = [];
    if (game.players === 2) {
      game.turn = 3 - game.turn;
    }
    return true;
  }

  // How many of the last cards turned up the computer can still place.
  var RECALL = { easy: 4, hard: 12 };

  // Adds a card that was turned up, newest last, forgetting the oldest.
  function remember(seen, index, limit) {
    return seen.filter(function (i) { return i !== index; }).concat(index).slice(-limit);
  }

  // The computer's next card. It knows only the faces in `seen` and those up.
  function choose(game, seen, random) {
    var pick = random || Math.random;
    var down = game.cards.map(function (_, i) { return i; }).filter(function (i) {
      return !faceUp(game, i);
    });
    if (!down.length || game.open.length > 1) {
      return -1;
    }
    var known = seen.filter(function (i) { return down.indexOf(i) !== -1; });
    var wanted = game.open.length ? [game.open[0]] : known;
    for (var w = 0; w < wanted.length; w += 1) {
      for (var k = 0; k < known.length; k += 1) {
        if (known[k] !== wanted[w] && game.cards[known[k]] === game.cards[wanted[w]]) {
          return known[k];
        }
      }
    }
    var fresh = down.filter(function (i) { return known.indexOf(i) === -1; });
    var from = fresh.length ? fresh : down;
    return from[Math.floor(pick() * from.length)];
  }

  // 1 or 2 for the winner of a two player game, 0 for a tie.
  function winner(game) {
    var lead = game.scores[0] - game.scores[1];
    return lead > 0 ? 1 : lead < 0 ? 2 : 0;
  }

  // Fewer moves is better; time settles equal moves.
  function better(result, best) {
    return !best || result.moves < best.moves ||
      (result.moves === best.moves && result.time < best.time);
  }

  function clock(seconds) {
    var rest = seconds % 60;
    return Math.floor(seconds / 60) + ":" + (rest < 10 ? "0" : "") + rest;
  }

  return {
    SIZES: SIZES, SYMBOLS: SYMBOLS, shuffle: shuffle, newGame: newGame, faceUp: faceUp,
    RECALL: RECALL, remember: remember, choose: choose,
    flip: flip, settle: settle, done: done, winner: winner, better: better, clock: clock
  };
});
