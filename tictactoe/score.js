(function (root, factory) {
  "use strict";

  if (typeof module === "object" && module.exports) {
    module.exports = factory();
  } else {
    root.TicTacToeScore = factory();
  }
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  var STORAGE_KEY = "tictactoe.score";
  var COUNTERS = ["x", "o", "draws"];

  function safeCount(value) {
    return Number.isSafeInteger(value) && value >= 0 ? value : 0;
  }

  function normalize(value) {
    if (!value || typeof value !== "object" || Array.isArray(value)) {
      return null;
    }

    return {
      x: safeCount(value.x),
      o: safeCount(value.o),
      draws: safeCount(value.draws)
    };
  }

  function readStoredScore(storage) {
    if (!storage || typeof storage.getItem !== "function") {
      return null;
    }

    try {
      var raw = storage.getItem(STORAGE_KEY);
      if (typeof raw !== "string") {
        return null;
      }
      return normalize(JSON.parse(raw));
    } catch (error) {
      return null;
    }
  }

  function copyScore(score) {
    return { x: score.x, o: score.o, draws: score.draws };
  }

  function createScoreTracker(globalObject) {
    var win = globalObject || {};
    var doc = win.document || (typeof document !== "undefined" ? document : null);
    var storage = null;
    var canPersist = true;
    var memory = { x: 0, o: 0, draws: 0 };
    var saved = null; // the offline score, set aside during a match with a friend

    try {
      storage = win.localStorage || null;
    } catch (error) {
      storage = null;
    }

    var stored = readStoredScore(storage);
    if (stored) {
      memory = stored;
    }

    function element(id) {
      return doc && typeof doc.getElementById === "function"
        ? doc.getElementById(id)
        : null;
    }

    var scoreElements = {
      x: element("score-x"),
      o: element("score-o"),
      draws: element("score-draws")
    };
    var resetButton = element("score-reset");
    var announcement = element("score-announcement");

    function isZero(score) {
      return score.x === 0 && score.o === 0 && score.draws === 0;
    }

    function persist() {
      if (saved) {
        return;
      }
      if (!canPersist || !storage || typeof storage.setItem !== "function") {
        canPersist = false;
        return;
      }

      try {
        storage.setItem(STORAGE_KEY, JSON.stringify(memory));
      } catch (error) {
        // Keep the in-memory score when storage is unavailable or full.
        canPersist = false;
      }
    }

    function render() {
      COUNTERS.forEach(function (key) {
        if (scoreElements[key]) {
          scoreElements[key].textContent = String(memory[key]);
          if (scoreElements[key].setAttribute) {
            scoreElements[key].setAttribute("data-value", String(memory[key]));
          }
        }
      });

      if (resetButton) {
        resetButton.setAttribute("aria-disabled", isZero(memory) ? "true" : "false");
      }
    }

    function read() {
      if (saved || !canPersist) {
        return copyScore(memory);
      }

      var storedScore = readStoredScore(storage);
      if (storedScore) {
        memory = storedScore;
      }
      return copyScore(memory);
    }

    function record(kind) {
      if (COUNTERS.indexOf(kind) === -1) {
        return copyScore(memory);
      }

      read();
      memory[kind] += 1;
      persist();
      render();
      return copyScore(memory);
    }

    function reset() {
      if (isZero(memory)) {
        return copyScore(memory);
      }

      memory = { x: 0, o: 0, draws: 0 };
      persist();
      render();
      if (announcement) {
        announcement.textContent = "Score reset.";
      }
      return copyScore(memory);
    }

    // Each friend starts at zero; the offline score is left as it was.
    function startMatch() {
      saved = saved || copyScore(memory);
      memory = { x: 0, o: 0, draws: 0 };
      render();
    }

    function endMatch() {
      if (saved) {
        memory = saved;
        saved = null;
        render();
      }
    }

    if (resetButton && typeof resetButton.addEventListener === "function") {
      resetButton.addEventListener("click", function () {
        read();
        render();
        if (isZero(memory)) {
          return;
        }
        reset();
      });
    }

    render();

    return {
      read: read,
      record: record,
      reset: reset,
      startMatch: startMatch,
      endMatch: endMatch,
      render: render
    };
  }

  return {
    STORAGE_KEY: STORAGE_KEY,
    createScoreTracker: createScoreTracker
  };
});
