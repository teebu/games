/* The rules, with no page attached, so they can be tested. */
(function (root, factory) {
  "use strict";

  if (typeof module === "object" && module.exports) {
    module.exports = factory();
  } else {
    root.Lantern = factory();
  }
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  var LENGTH = 5;
  var TRIES = 6;
  var RANK = { dark: 1, flicker: 2, lit: 3 };

  // "lit" is the right letter in the right place, "flicker" is in the word
  // elsewhere, "dark" is not there (or not there that many times).
  function score(guess, answer) {
    var left = {};
    var marks = [];
    var i;
    for (i = 0; i < LENGTH; i += 1) {
      if (guess[i] === answer[i]) {
        marks[i] = "lit";
      } else {
        left[answer[i]] = (left[answer[i]] || 0) + 1;
      }
    }
    // Exact places are claimed first, then spares go left to right.
    for (i = 0; i < LENGTH; i += 1) {
      if (!marks[i]) {
        if (left[guess[i]] > 0) {
          marks[i] = "flicker";
          left[guess[i]] -= 1;
        } else {
          marks[i] = "dark";
        }
      }
    }
    return marks;
  }

  // The best thing known about each letter, for the keyboard.
  function letters(guesses, answer) {
    var known = {};
    guesses.forEach(function (guess) {
      score(guess, answer).forEach(function (mark, i) {
        if (!known[guess[i]] || RANK[mark] > RANK[known[guess[i]]]) {
          known[guess[i]] = mark;
        }
      });
    });
    return known;
  }

  function won(guesses, answer) {
    return guesses.indexOf(answer) !== -1;
  }

  function over(guesses, answer) {
    return won(guesses, answer) || guesses.length >= TRIES;
  }

  // Whole days since 1970 on the player's own calendar, unaffected by clock changes.
  function dayNumber(date) {
    return Math.round(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86400000);
  }

  // A fixed shuffle, so every word comes up once before any repeats.
  function shuffled(words) {
    var list = words.slice();
    var seed = 20261230;
    for (var i = list.length - 1; i > 0; i -= 1) {
      seed = (seed * 48271) % 2147483647;
      var at = seed % (i + 1);
      var held = list[i];
      list[i] = list[at];
      list[at] = held;
    }
    return list;
  }

  function dailyAnswer(words, day) {
    var list = shuffled(words);
    return list[((day % list.length) + list.length) % list.length];
  }

  // Saved guesses may be damaged or edited; keep only a playable run of them.
  function clean(guesses, answer) {
    var kept = [];
    if (!Array.isArray(guesses)) {
      return kept;
    }
    for (var i = 0; i < guesses.length && !over(kept, answer); i += 1) {
      if (typeof guesses[i] !== "string" || !/^[a-z]{5}$/.test(guesses[i])) {
        break;
      }
      kept.push(guesses[i]);
    }
    return kept;
  }

  function newStats(saved) {
    var from = saved || {};
    function count(name) {
      return from[name] > 0 ? Math.floor(from[name]) : 0;
    }
    return {
      played: count("played"), wins: count("wins"), streak: count("streak"),
      best: count("best"), last: count("last")
    };
  }

  // Adds a finished game. With a day (the daily puzzle) each day counts once,
  // and a skipped day ends the streak. Without one, only a loss does.
  function record(stats, win, day) {
    var next = newStats(stats);
    if (day !== undefined && day <= next.last) {
      return next;
    }
    next.played += 1;
    if (win) {
      next.wins += 1;
      next.streak = day === undefined || next.last === day - 1 ? next.streak + 1 : 1;
    } else {
      next.streak = 0;
    }
    if (day !== undefined) {
      next.last = day;
    }
    next.best = Math.max(next.best, next.streak);
    return next;
  }

  // The daily streak as it stands today.
  function liveStreak(stats, today) {
    return stats.last >= today - 1 ? stats.streak : 0;
  }

  return {
    LENGTH: LENGTH, TRIES: TRIES, score: score, letters: letters, won: won, over: over,
    dayNumber: dayNumber, shuffled: shuffled, dailyAnswer: dailyAnswer, clean: clean,
    newStats: newStats, record: record, liveStreak: liveStreak
  };
});
