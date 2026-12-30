(function () {
  "use strict";

  var logic = window.Lantern;
  var answers = window.LanternWords.answers;
  var allowed = new Set(window.LanternWords.allowed);
  var DAILY_KEY = "lantern.daily";
  var PRACTICE_KEY = "lantern.practice";
  var STATS_KEY = "lantern.stats";
  var MODE_KEY = "lantern.mode";
  var WORDS = { lit: "right spot", flicker: "wrong spot", dark: "not in the word" };
  var CONTRAST_KEY = "lantern.contrast";

  var boardBox = document.getElementById("board");
  var keyboard = document.getElementById("keyboard");
  var status = document.getElementById("status");
  var spoken = document.getElementById("spoken");
  var nextButton = document.getElementById("next");
  var result = document.getElementById("result");
  var resultButton = document.getElementById("result-open");
  var newButton = document.getElementById("restart");
  var toastTimer = 0, resultTimer = 0;
  var soundToggle = document.getElementById("sound-toggle");
  var reset = document.getElementById("score-reset");
  var panel = document.getElementById("options-panel");
  var sound = window.GameSound.createSoundEngine(window);

  var mode, day, answer, guesses, typed;
  var keys = {};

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

  function readObject(key) {
    try {
      return JSON.parse(read(key)) || {};
    } catch (error) {
      return {};
    }
  }

  var saved = readObject(STATS_KEY);
  var stats = { daily: logic.newStats(saved.daily), practice: logic.newStats(saved.practice) };
  // Kept here too, so switching puzzles works when storage does not.
  var games = { daily: readObject(DAILY_KEY), practice: readObject(PRACTICE_KEY) };

  function today() {
    return logic.dayNumber(new Date());
  }

  function save() {
    games[mode] = { day: day, answer: answer, guesses: guesses };
    write(mode === "daily" ? DAILY_KEY : PRACTICE_KEY, JSON.stringify(games[mode]));
  }

  function pickAnswer(previous) {
    var word;
    do {
      word = answers[Math.floor(Math.random() * answers.length)];
    } while (word === previous);
    return word;
  }

  function showStats() {
    var mine = stats[mode];
    var streak = mode === "daily" ? logic.liveStreak(mine, today()) : mine.streak;
    document.getElementById("stats-title").textContent =
      (mode === "daily" ? "Daily" : "Practice") + " record";
    document.getElementById("played").textContent = mine.played;
    document.getElementById("rate").textContent =
      (mine.played ? Math.round(100 * mine.wins / mine.played) : 0) + "%";
    document.getElementById("streak").textContent = streak;
    document.getElementById("best").textContent = mine.best;
    reset.setAttribute("aria-disabled",
      stats.daily.played || stats.practice.played ? "false" : "true");
  }

  function describe(guess) {
    return logic.score(guess, answer).map(function (mark, i) {
      return guess[i].toUpperCase() + " " + WORDS[mark];
    }).join(", ");
  }

  function render(reveal) {
    Array.prototype.forEach.call(boardBox.children, function (row, r) {
      var guess = guesses[r];
      var marks = guess ? logic.score(guess, answer) : null;
      var text = guess || (r === guesses.length ? typed : "");
      row.classList.remove("shake");
      Array.prototype.forEach.call(row.children, function (lamp, i) {
        var letter = text.charAt(i);
        lamp.textContent = letter;
        lamp.className = "lamp" + (!marks && letter ? " filled" : "") +
          (r === reveal ? " reveal" : "");
        if (marks) {
          lamp.dataset.mark = marks[i];
        } else {
          delete lamp.dataset.mark;
        }
        lamp.setAttribute("aria-label",
          letter ? letter.toUpperCase() + (marks ? ", " + WORDS[marks[i]] : "") : "empty");
      });
    });
    var known = logic.letters(guesses, answer);
    Object.keys(keys).forEach(function (letter) {
      var mark = known[letter];
      if (mark) {
        keys[letter].dataset.mark = mark;
      } else {
        delete keys[letter].dataset.mark;
      }
      keys[letter].setAttribute("aria-label",
        letter.toUpperCase() + (mark ? ", " + WORDS[mark] : ""));
    });
  }

  // A notice that clears itself; an empty one clears at once.
  function say(text) {
    window.clearTimeout(toastTimer);
    status.textContent = text;
    if (text) {
      toastTimer = window.setTimeout(function () { status.textContent = ""; }, 1800);
    }
  }

  function openResult() {
    var win = logic.won(guesses, answer);
    document.getElementById("result-title").textContent = win
      ? "Solved in " + guesses.length + " of " + logic.TRIES : "The word was";
    document.getElementById("result-word").textContent = answer;
    ["played", "rate", "streak", "best"].forEach(function (name) {
      result.querySelector('[data-stat="' + name + '"]').textContent =
        document.getElementById(name).textContent;
    });
    nextButton.textContent = mode === "daily" ? "Play practice word" : "New word";
    if (!result.open && !document.querySelector("dialog[open]")) {
      result.showModal();
      nextButton.focus();
    }
  }

  // Once the game is over the keyboard has nothing left to do.
  function showOver(over) {
    keyboard.hidden = over;
    resultButton.hidden = !over;
  }

  function showEnd(delay) {
    showOver(true);
    // Let the last row be seen first.
    resultTimer = window.setTimeout(openResult, delay);
  }

  function show() {
    typed = "";
    window.clearTimeout(resultTimer);
    showOver(false);
    newButton.hidden = mode !== "practice";
    document.getElementById("subtitle").textContent = mode === "daily"
      ? "Daily · " + new Date().toLocaleDateString(undefined, { month: "long", day: "numeric" })
      : "Practice";
    spoken.textContent = "";
    render();
    say("");
    showStats();
    if (logic.over(guesses, answer)) {
      showEnd(400);
    }
  }

  function load(next) {
    mode = next;
    var game = games[mode];
    if (mode === "daily") {
      day = today();
      var current = game.day === day && /^[a-z]{5}$/.test(game.answer);
      answer = current ? game.answer : logic.dailyAnswer(answers, day);
      guesses = current ? logic.clean(game.guesses, answer) : [];
    } else {
      day = undefined;
      var kept = typeof game.answer === "string" && allowed.has(game.answer);
      answer = kept ? game.answer : pickAnswer();
      guesses = kept ? logic.clean(game.guesses, answer) : [];
    }
    save();
    show();
  }

  function newPractice() {
    games.practice = { answer: pickAnswer(games.practice.answer), guesses: [] };
    load("practice");
  }

  function setMode(next) {
    document.querySelector('input[name="puzzle"][value="' + next + '"]').checked = true;
    write(MODE_KEY, next);
  }

  // A page left open overnight moves on to the new daily word.
  function stale() {
    if (mode !== "daily" || day === today()) {
      return false;
    }
    load("daily");
    say("A new daily word is ready.");
    return true;
  }

  function refuse(text) {
    var row = boardBox.children[guesses.length];
    say(text);
    row.classList.remove("shake");
    void row.offsetWidth; // restart the animation
    row.classList.add("shake");
    sound.play("error");
  }

  function submit() {
    if (typed.length < logic.LENGTH) {
      refuse("Not enough letters");
      return;
    }
    if (!allowed.has(typed)) {
      refuse("Not in the word list");
      return;
    }
    var guess = typed;
    guesses.push(guess);
    typed = "";
    save();
    render(guesses.length - 1);
    spoken.textContent = "Guess " + guesses.length + ": " + describe(guess);
    if (!logic.over(guesses, answer)) {
      var left = logic.TRIES - guesses.length;
      spoken.textContent += ". " + left + (left === 1 ? " guess left" : " guesses left");
      say("");
      sound.play("reveal");
      return;
    }
    var win = logic.won(guesses, answer);
    stats[mode] = logic.record(stats[mode], win, day);
    write(STATS_KEY, JSON.stringify(stats));
    showStats();
    say("");
    showEnd(700);
    sound.play("reveal");
    sound.play(win ? "win" : "lose");
  }

  function press(key) {
    if (stale() || logic.over(guesses, answer)) {
      return;
    }
    if (key === "enter") {
      submit();
    } else if (key === "back") {
      typed = typed.slice(0, -1);
      sound.play("key");
      render();
    } else if (typed.length < logic.LENGTH) {
      typed += key;
      sound.play("key");
      render();
    }
  }

  for (var r = 0; r < logic.TRIES; r += 1) {
    var row = document.createElement("div");
    row.className = "string";
    row.setAttribute("role", "group");
    row.setAttribute("aria-label", "Guess " + (r + 1));
    for (var i = 0; i < logic.LENGTH; i += 1) {
      var lamp = document.createElement("span");
      lamp.setAttribute("role", "img");
      lamp.style.setProperty("--place", i);
      row.appendChild(lamp);
    }
    boardBox.appendChild(row);
  }

  ["qwertyuiop", "asdfghjkl", "+zxcvbnm-"].forEach(function (line) {
    var box = document.createElement("div");
    box.className = "keys";
    line.split("").forEach(function (char) {
      var button = document.createElement("button");
      button.type = "button";
      button.className = "key";
      if (char === "+" || char === "-") {
        button.classList.add("wide");
        button.dataset.key = char === "+" ? "enter" : "back";
        button.textContent = char === "+" ? "Enter" : "⌫";
        button.setAttribute("aria-label", char === "+" ? "Enter" : "Delete");
      } else {
        button.dataset.key = char;
        button.textContent = char;
        keys[char] = button;
      }
      box.appendChild(button);
    });
    keyboard.appendChild(box);
  });

  // Tapping a key must not leave it focused, or Enter would type it again.
  keyboard.addEventListener("pointerdown", function (event) {
    event.preventDefault();
  });
  keyboard.addEventListener("click", function (event) {
    var key = event.target.dataset.key;
    if (key) {
      press(key);
    }
  });
  document.addEventListener("keydown", function (event) {
    if (event.ctrlKey || event.metaKey || event.altKey || !panel.hidden || result.open) {
      return;
    }
    var key = event.key;
    if (key === "Enter") {
      // A focused button or link keeps its own Enter.
      if (event.target.closest && event.target.closest("button, a, input")) {
        return;
      }
      press("enter");
    } else if (key === "Backspace") {
      press("back");
    } else if (/^[a-z]$/i.test(key)) {
      press(key.toLowerCase());
    } else {
      return;
    }
    event.preventDefault();
  });

  // A click leaves focus alone, so Enter still sends the next guess.
  newButton.addEventListener("mousedown", function (event) { event.preventDefault(); });
  newButton.addEventListener("click", function () {
    var given = guesses.length && !logic.over(guesses, answer) ? answer : "";
    newPractice();
    if (given) {
      say("The word was " + given.toUpperCase());
    }
  });
  resultButton.addEventListener("click", openResult);
  document.getElementById("result-close").addEventListener("click", function () {
    result.close();
  });
  nextButton.addEventListener("click", function () {
    result.close();
    setMode("practice");
    newPractice();
  });
  Array.prototype.forEach.call(document.querySelectorAll('input[name="puzzle"]'), function (input) {
    input.addEventListener("change", function () {
      setMode(input.value);
      load(input.value);
    });
  });
  var contrastToggle = document.getElementById("contrast-toggle");
  function contrast(on) {
    document.querySelector(".game").classList.toggle("contrast", on);
    contrastToggle.setAttribute("aria-checked", on ? "true" : "false");
  }
  contrast(read(CONTRAST_KEY) === "on");
  contrastToggle.addEventListener("click", function () {
    var on = contrastToggle.getAttribute("aria-checked") !== "true";
    write(CONTRAST_KEY, on ? "on" : "off");
    contrast(on);
  });
  soundToggle.addEventListener("click", function () {
    var muted = !sound.isMuted();
    sound.setMuted(muted);
    soundToggle.setAttribute("aria-checked", muted ? "false" : "true");
  });
  reset.addEventListener("click", function () {
    // The day already counted stays counted, so it cannot be scored twice.
    stats = {
      daily: logic.newStats({ last: stats.daily.last }),
      practice: logic.newStats()
    };
    write(STATS_KEY, JSON.stringify(stats));
    showStats();
  });
  document.addEventListener("visibilitychange", function () {
    if (!document.hidden) {
      stale();
    }
  });

  var first = read(MODE_KEY) === "practice" ? "practice" : "daily";
  setMode(first);
  load(first);
})();
