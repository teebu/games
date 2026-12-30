/* The rules, with no page attached, so they can be tested. */
(function (root, factory) {
  "use strict";

  if (typeof module === "object" && module.exports) {
    module.exports = factory();
  } else {
    root.Solitaire = factory();
  }
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  // A card is 0 to 51: thirteen ranks (ace first) for each suit in turn.
  var SUITS = ["spades", "hearts", "clubs", "diamonds"];
  var RANKS = ["A", "2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K"];
  var NAMES = ["ace", "2", "3", "4", "5", "6", "7", "8", "9", "10", "jack", "queen", "king"];

  function suit(card) { return Math.floor(card / 13); }
  function rank(card) { return card % 13; }
  function red(card) { return suit(card) % 2 === 1; }
  function name(card) { return NAMES[rank(card)] + " of " + SUITS[suit(card)]; }

  function shuffle(random) {
    var pick = random || Math.random;
    var deck = [];
    for (var i = 0; i < 52; i += 1) {
      deck.push(i);
    }
    for (var n = 51; n > 0; n -= 1) {
      var at = Math.floor(pick() * (n + 1));
      var held = deck[n];
      deck[n] = deck[at];
      deck[at] = held;
    }
    return deck;
  }

  // Piles are "stock", "waste", "f0" to "f3" and "t0" to "t6". The last card is on top.
  // hidden[n] is how many cards at the bottom of column n are face down.
  function deal(draw, random) {
    var deck = shuffle(random);
    var state = { draw: draw === 3 ? 3 : 1, stock: null, waste: [], hidden: [] };
    for (var f = 0; f < 4; f += 1) {
      state["f" + f] = [];
    }
    for (var t = 0; t < 7; t += 1) {
      state["t" + t] = deck.splice(0, t + 1);
      state.hidden.push(t);
    }
    state.stock = deck;
    return state;
  }

  function clone(state) {
    var copy = { draw: state.draw };
    Object.keys(state).forEach(function (key) {
      if (key !== "draw") {
        copy[key] = state[key].slice();
      }
    });
    return copy;
  }

  // The cards that would travel together if picked up at this place, or null.
  function movable(state, from, index) {
    var pile = state[from];
    if (from === "stock" || !pile || index < 0 || index >= pile.length) {
      return null;
    }
    if (from.charAt(0) !== "t") {
      return index === pile.length - 1 ? [pile[index]] : null;
    }
    if (index < state.hidden[Number(from.slice(1))]) {
      return null;
    }
    for (var i = index + 1; i < pile.length; i += 1) {
      if (!stacks(pile[i], pile[i - 1])) {
        return null;
      }
    }
    return pile.slice(index);
  }

  // In a column: one rank lower and the other colour.
  function stacks(card, onto) {
    return rank(card) === rank(onto) - 1 && red(card) !== red(onto);
  }

  function canMove(state, from, index, to) {
    var cards = movable(state, from, index);
    var target = state[to];
    if (!cards || !target || from === to || to === "stock" || to === "waste") {
      return false;
    }
    var card = cards[0];
    var top = target[target.length - 1];
    if (to.charAt(0) === "f") {
      // Each foundation takes whichever suit's ace arrives first.
      return cards.length === 1 && rank(card) === target.length &&
        (!target.length || suit(card) === suit(top));
    }
    return target.length ? stacks(card, top) : rank(card) === 12;
  }

  // Turns up the last card of a column once nothing covers it.
  function flip(state, from) {
    if (from.charAt(0) !== "t") {
      return;
    }
    var n = Number(from.slice(1));
    if (state.hidden[n] && state.hidden[n] >= state[from].length) {
      state.hidden[n] = state[from].length - 1;
    }
  }

  function move(state, from, index, to) {
    if (!canMove(state, from, index, to)) {
      return false;
    }
    Array.prototype.push.apply(state[to], state[from].splice(index));
    flip(state, from);
    return true;
  }

  // Turns cards from the stock, or gathers the waste back once the stock is out.
  function drawStock(state) {
    if (state.stock.length) {
      for (var n = 0; n < state.draw && state.stock.length; n += 1) {
        state.waste.push(state.stock.pop());
      }
      return true;
    }
    if (state.waste.length) {
      state.stock = state.waste.reverse();
      state.waste = [];
      return true;
    }
    return false;
  }

  // Where a tap should send these cards: a foundation, then a card, then a space.
  function autoTarget(state, from, index) {
    var targets = [];
    if (from.charAt(0) !== "f") {
      targets.push("f0", "f1", "f2", "f3");
    }
    var columns = ["t0", "t1", "t2", "t3", "t4", "t5", "t6"];
    targets = targets.concat(
      columns.filter(function (to) { return state[to].length; }),
      // Moving a king from one empty space to another achieves nothing.
      from.charAt(0) === "t" && index === 0 ? [] : columns.filter(function (to) { return !state[to].length; })
    );
    for (var i = 0; i < targets.length; i += 1) {
      if (canMove(state, from, index, targets[i])) {
        return targets[i];
      }
    }
    return null;
  }

  function won(state) {
    return state.f0.length + state.f1.length + state.f2.length + state.f3.length === 52;
  }

  var FOUNDATIONS = ["f0", "f1", "f2", "f3"];
  var COLUMNS = ["t0", "t1", "t2", "t3", "t4", "t5", "t6"];

  // The first of these piles that will take the cards, as a move, or null.
  function moveOnto(state, from, index, targets) {
    for (var i = 0; i < targets.length; i += 1) {
      if (canMove(state, from, index, targets[i])) {
        return { from: from, index: index, to: targets[i] };
      }
    }
    return null;
  }

  function firstOf(list, find) {
    for (var i = 0; i < list.length; i += 1) {
      var found = find(list[i], i);
      if (found) {
        return found;
      }
    }
    return null;
  }

  // Is there a king that would gain from an empty column?
  function kingWaiting(state) {
    function king(card) { return rank(card) === 12; }
    return state.stock.some(king) || state.waste.some(king) || COLUMNS.some(function (from) {
      return state[from].some(function (card, i) { return i > 0 && king(card); });
    });
  }

  // A move that turns up a card, or clears a space that a king can use.
  function uncovering(state, targets) {
    return firstOf(COLUMNS, function (from, n) {
      var index = state.hidden[n];
      if (!state[from].length || (!index && !kingWaiting(state))) {
        return null;
      }
      var found = moveOnto(state, from, index, targets.filter(function (to) {
        // A king that is already at the foot of a column has nowhere to gain.
        return index || state[to].length;
      }));
      return found;
    });
  }

  // A move on the table as it stands that gets the game somewhere, or null.
  function progress(state) {
    var sources = ["waste"].concat(COLUMNS);
    return firstOf(sources, function (from) {
      return moveOnto(state, from, state[from].length - 1, FOUNDATIONS);
    }) || uncovering(state, COLUMNS) ||
      moveOnto(state, "waste", state.waste.length - 1, COLUMNS) ||
      // Part of a run moves aside so the card under it can go home.
      firstOf(COLUMNS, function (from, n) {
        for (var i = state.hidden[n] + 1; i < state[from].length; i += 1) {
          var found = moveOnto(state, from, i, COLUMNS);
          if (found && FOUNDATIONS.some(function (to) {
            var under = state[from][i - 1];
            return rank(under) === state[to].length &&
              (!state[to].length || suit(state[to][0]) === suit(under));
          })) {
            return found;
          }
        }
        return null;
      });
  }

  // A card brought back from a foundation so that another can be laid on it.
  function withdrawal(state) {
    return firstOf(FOUNDATIONS, function (from) {
      return firstOf(COLUMNS, function (to) {
        var index = state[from].length - 1;
        if (!canMove(state, from, index, to)) {
          return null;
        }
        var after = clone(state);
        move(after, from, index, to);
        var useful = canMove(after, "waste", after.waste.length - 1, to) || uncovering(after, [to]);
        return useful ? { from: from, index: index, to: to } : null;
      });
    });
  }

  // A suggestion for the player: a move, { from: "stock" } to turn cards, or
  // null when nothing left on the table or in the stock can help.
  function hint(state) {
    if (won(state)) {
      return null;
    }
    var found = progress(state) || withdrawal(state);
    if (found) {
      return found;
    }
    // Turn right through the stock and see whether anything comes up.
    var copy = clone(state);
    var turns = 2 * Math.ceil((copy.stock.length + copy.waste.length) / copy.draw) + 2;
    for (var n = 0; n < turns && drawStock(copy); n += 1) {
      var top = copy.waste.length - 1;
      if (top >= 0 && (moveOnto(copy, "waste", top, FOUNDATIONS.concat(COLUMNS)) || withdrawal(copy))) {
        return { from: "stock" };
      }
    }
    return null;
  }

  function isPile(list) {
    return Array.isArray(list) && list.every(function (card) {
      return typeof card === "number" && card % 1 === 0 && card >= 0 && card < 52;
    });
  }

  function isState(state) {
    if (!state || (state.draw !== 1 && state.draw !== 3) ||
        !Array.isArray(state.hidden) || state.hidden.length !== 7) {
      return false;
    }
    var piles = ["stock", "waste"].concat(FOUNDATIONS, COLUMNS);
    if (!piles.every(function (key) { return isPile(state[key]); })) {
      return false;
    }
    var all = [].concat.apply([], piles.map(function (key) { return state[key]; }));
    return all.length === 52 && all.every(function (card, i) { return all.indexOf(card) === i; }) &&
      state.hidden.every(function (n, i) {
        return n % 1 === 0 && n >= 0 && n <= Math.max(0, state["t" + i].length - 1);
      });
  }

  function isCount(number) {
    return typeof number === "number" && number >= 0 && isFinite(number);
  }

  // A saved game back from text, or null if it cannot be trusted.
  function restore(text) {
    var game;
    try {
      game = JSON.parse(text);
    } catch (error) {
      return null;
    }
    var sound = game && isState(game.state) && !won(game.state) &&
      isCount(game.moves) && isCount(game.seconds) && typeof game.started === "boolean" &&
      Array.isArray(game.history) && game.history.every(function (before) {
        return before && isCount(before.moves) && isState(before.state) &&
          before.state.draw === game.state.draw;
      });
    return sound ? game : null;
  }

  // One step towards the foundations: a card moved up, or the waste card laid on
  // a column to reach the one beneath, or else a turn of the stock.
  function finishStep(state) {
    var sources = ["waste", "t0", "t1", "t2", "t3", "t4", "t5", "t6"];
    for (var s = 0; s < sources.length; s += 1) {
      var index = state[sources[s]].length - 1;
      for (var f = 0; f < 4; f += 1) {
        if (canMove(state, sources[s], index, "f" + f)) {
          return { from: sources[s], index: index, to: "f" + f };
        }
      }
    }
    return moveOnto(state, "waste", state.waste.length - 1, COLUMNS) ||
      (state.stock.length || state.waste.length ? { from: "stock" } : null);
  }

  // Every step left to the win, or null if it cannot be played out unaided.
  function finishPlan(state) {
    if (won(state) || state.hidden.some(function (n) { return n > 0; })) {
      return null;
    }
    var copy = clone(state);
    var steps = [];
    var idle = 0;
    while (!won(copy)) {
      var step = finishStep(copy);
      // A whole pass through the stock with nothing to place means stuck.
      if (!step || idle > copy.stock.length + copy.waste.length + 1) {
        return null;
      }
      if (step.from === "stock") {
        drawStock(copy);
        idle += 1;
      } else {
        move(copy, step.from, step.index, step.to);
        idle = 0;
      }
      steps.push(step);
    }
    return steps;
  }

  function emptyStats() {
    return { played: 0, won: 0, streak: 0, bestStreak: 0, bestTime: null, fewestMoves: null, open: false };
  }

  // Counted at the first move. A game still open then was abandoned.
  function startGame(stats) {
    if (stats.open) {
      stats.streak = 0;
    }
    stats.open = true;
    stats.played += 1;
    return stats;
  }

  function winGame(stats, time, moves) {
    stats.open = false;
    stats.won += 1;
    stats.streak += 1;
    stats.bestStreak = Math.max(stats.bestStreak, stats.streak);
    stats.bestTime = stats.bestTime === null ? time : Math.min(stats.bestTime, time);
    stats.fewestMoves = stats.fewestMoves === null ? moves : Math.min(stats.fewestMoves, moves);
    return stats;
  }

  return {
    SUITS: SUITS, RANKS: RANKS, suit: suit, rank: rank, red: red, name: name,
    shuffle: shuffle, deal: deal, clone: clone, movable: movable, canMove: canMove,
    move: move, drawStock: drawStock, autoTarget: autoTarget, won: won,
    finishPlan: finishPlan, hint: hint, restore: restore, emptyStats: emptyStats, startGame: startGame, winGame: winGame
  };
});
