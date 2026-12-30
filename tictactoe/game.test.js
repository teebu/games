"use strict";

var assert = require("node:assert/strict");

function createClassList() {
  var values = {};
  return {
    toggle: function (name, force) {
      values[name] = force === undefined ? !values[name] : Boolean(force);
    },
    add: function (name) {
      values[name] = true;
    },
    remove: function (name) {
      values[name] = false;
    },
    contains: function (name) {
      return Boolean(values[name]);
    }
  };
}

function createElement(properties) {
  var listeners = {};
  var attributes = {};
  var element = {
    textContent: "",
    disabled: false,
    focused: false,
    dataset: {},
    classList: createClassList(),
    listeners: listeners,
    attributes: attributes,
    addEventListener: function (type, listener) {
      listeners[type] = listener;
    },
    setAttribute: function (name, value) {
      attributes[name] = String(value);
    },
    focus: function () {
      if (typeof global.document !== "undefined" && global.document) {
        if (global.document.activeElement &&
          global.document.activeElement !== element) {
          global.document.activeElement.focused = false;
        }
        global.document.activeElement = element;
      }
      element.focused = true;
    }
  };

  Object.keys(properties || {}).forEach(function (key) {
    element[key] = properties[key];
  });
  return element;
}

function loadGame(options) {
  var soundEvents = [];
  var mutedEvents = [];
  var scoreEvents = [];
  var aiMoves = (options && options.aiMoves ? options.aiMoves : []).slice();
  var cells = Array.from({ length: 9 }, function (_, index) {
    return createElement({ dataset: { index: String(index) } });
  });
  var winLines = Array.from({ length: 8 }, function (_, index) {
    return createElement({ dataset: { lineIndex: String(index) } });
  });
  var modeInputs = [
    createElement({ value: "two-player", checked: true }),
    createElement({ value: "computer", checked: false })
  ];
  var elements = {
    board: {
      querySelectorAll: function (selector) {
        assert.equal(selector, ".cell");
        return cells;
      }
    },
    "win-lines": {
      querySelectorAll: function (selector) {
        assert.equal(selector, ".win-line");
        return winLines;
      }
    },
    status: createElement(),
    restart: createElement(),
    "sound-toggle": createElement()
  };
  
  var windowObject = {
    TicTacToeAI: {
      chooseComputerMove: function (board) {
        if (aiMoves.length > 0) {
          return aiMoves.shift();
        }
        return board.indexOf("");
      }
    },
    TicTacToeSound: {
      createSoundEngine: function () {
        return {
          play: function (name) {
            soundEvents.push(name);
          },
          setMuted: function (muted) {
            mutedEvents.push(muted);
          }
        };
      }
    },
    TicTacToeScore: {
      createScoreTracker: function () {
        return {
          startMatch: function () {},
          endMatch: function () {},
          record: function (kind) {
            scoreEvents.push(kind);
          }
        };
      }
    }
  };

  global.window = windowObject;
  var documentObject = {
    activeElement: null,
    getElementById: function (id) {
      return elements[id];
    },
    querySelectorAll: function (selector) {
      if (selector === 'input[name="level"]') {
        return [];
      }
      assert.equal(selector, 'input[name="mode"]');
      return modeInputs;
    }
  };
  global.document = documentObject;
  delete require.cache[require.resolve("./game")];
  require("./game");

  return {
    cells: cells,
    document: documentObject,
    modeInputs: modeInputs,
    restart: elements.restart,
    soundToggle: elements["sound-toggle"],
    status: elements.status,
    soundEvents: soundEvents,
    mutedEvents: mutedEvents,
    scoreEvents: scoreEvents,
    winLines: winLines,
    click: function (index) {
      cells[index].listeners.click();
    },
    setMode: function (modeName) {
      var selected = null;
      modeInputs.forEach(function (input) {
        input.checked = input.value === modeName;
        if (input.checked) {
          selected = input;
        }
      });
      assert.ok(selected, "mode selection exists");
      selected.listeners.change();
      return selected;
    },
    setActiveElement: function (element) {
      documentObject.activeElement = element;
    }
  };
}

function countCue(game, name) {
  return game.soundEvents.filter(function (event) {
    return event === name;
  }).length;
}

var twoPlayer = loadGame({});
twoPlayer.click(0);
assert.deepEqual(twoPlayer.soundEvents, ["move"], "valid placement plays a move cue");
twoPlayer.click(0);
assert.deepEqual(twoPlayer.soundEvents, ["move"], "invalid placement stays silent");
[3, 1, 4, 2].forEach(twoPlayer.click);
assert.equal(countCue(twoPlayer, "move"), 4, "non-terminal moves each play one move cue");
assert.equal(countCue(twoPlayer, "win"), 1, "terminal move plays a win cue");
assert.equal(twoPlayer.soundEvents[twoPlayer.soundEvents.length - 1], "win", "win cue follows normal moves");
assert.deepEqual(twoPlayer.scoreEvents, ["x"], "X win increments the X score once");
assert.equal(twoPlayer.winLines[0].classList.contains("active"), true, "winning row shows its line overlay");
assert.equal(twoPlayer.winLines[1].classList.contains("active"), false, "only completed lines are drawn");

var computerMode = loadGame({ aiMoves: [4] });
assert.equal(computerMode.modeInputs[0].checked, true, "two-player radio starts selected");
var computerRadio = computerMode.setMode("computer");
assert.equal(computerRadio.checked, true, "computer radio becomes selected");
assert.equal(computerMode.document.activeElement, computerRadio, "mode change keeps focus on selected radio");
assert.equal(computerMode.status.textContent, "Your turn (X)", "computer mode starts with the player's turn");
computerMode.click(0);
assert.equal(computerMode.cells[0].dataset.mark, "X", "player move is rendered in computer mode");
assert.equal(computerMode.cells[4].dataset.mark, "O", "computer response is rendered after the player's move");
assert.deepEqual(computerMode.soundEvents, ["move", "move"], "both computer-mode moves are cued");
assert.equal(computerMode.status.textContent, "Your turn (X)", "computer mode advances back to the player");
var twoPlayerRadio = computerMode.setMode("two-player");
assert.equal(twoPlayerRadio.checked, true, "two-player radio can be selected again");
assert.equal(computerMode.document.activeElement, twoPlayerRadio, "change restart focuses the selected radio");
assert.equal(computerMode.cells[0].dataset.mark, undefined, "mode change clears the board");
assert.equal(computerMode.cells[4].dataset.mark, undefined, "mode change clears computer moves");
assert.equal(computerMode.status.textContent, "X's turn", "mode change restarts at X's turn");

var drawGame = loadGame({});
[0, 1, 2, 4, 3, 5, 7, 6, 8].forEach(drawGame.click);
assert.equal(countCue(drawGame, "move"), 8, "draw game has eight ordinary moves");
assert.equal(countCue(drawGame, "draw"), 1, "terminal move plays a draw cue");
assert.equal(drawGame.soundEvents[drawGame.soundEvents.length - 1], "draw", "draw cue is not stacked with a move cue");
assert.equal(drawGame.status.textContent, "It's a draw!", "draw status is shown");
assert.deepEqual(drawGame.scoreEvents, ["draws"], "draw increments the draw score once");
assert.equal(drawGame.winLines.some(function (line) {
  return line.classList.contains("active");
}), false, "a draw does not draw a winning line");

var mutedGame = loadGame({});
mutedGame.soundToggle.listeners.click();
assert.equal(mutedGame.soundToggle.attributes["aria-checked"], "false", "sound switch reports off when muted");
assert.deepEqual(mutedGame.mutedEvents, [true], "mute state is sent to the sound engine");
mutedGame.restart.listeners.click();
mutedGame.setMode("computer");
assert.equal(mutedGame.soundToggle.attributes["aria-checked"], "false", "restart keeps mute enabled");
assert.deepEqual(mutedGame.mutedEvents, [true], "mode change keeps mute enabled");
assert.deepEqual(mutedGame.mutedEvents, [true], "restart and mode change do not reset mute");

var computerWin = loadGame({ aiMoves: [3, 4, 5] });
computerWin.setMode("computer");
[0, 1, 6].forEach(computerWin.click);
assert.equal(countCue(computerWin, "move"), 5, "both players' ordinary computer-mode moves are cued");
assert.equal(countCue(computerWin, "win"), 1, "computer-mode win is cued");
assert.equal(computerWin.soundEvents[computerWin.soundEvents.length - 1], "win", "computer win replaces the terminal move cue");
assert.equal(computerWin.status.textContent, "Computer wins!", "computer win status is shown");
assert.deepEqual(computerWin.scoreEvents, ["o"], "computer win increments the O score once");

var computerDraw = loadGame({ aiMoves: [1, 4, 5, 6] });
computerDraw.setMode("computer");
[0, 2, 3, 7, 8].forEach(computerDraw.click);
assert.equal(countCue(computerDraw, "move"), 8, "computer-mode draw has eight ordinary moves");
assert.equal(countCue(computerDraw, "draw"), 1, "computer-mode draw is cued");
assert.equal(computerDraw.soundEvents[computerDraw.soundEvents.length - 1], "draw", "draw cue replaces the terminal move cue");
assert.equal(computerDraw.status.textContent, "It's a draw!", "computer draw status is shown");
assert.deepEqual(computerDraw.scoreEvents, ["draws"], "computer draw increments the draw score once");

var doubleLine = loadGame({});
[1, 4, 2, 5, 3, 7, 6, 8, 0].forEach(doubleLine.click);
assert.deepEqual(doubleLine.scoreEvents, ["x"], "a double-line win is counted exactly once");
assert.equal(doubleLine.winLines[0].classList.contains("active"), true, "double-line win shows the row");
assert.equal(doubleLine.winLines[3].classList.contains("active"), true, "double-line win shows the column");

doubleLine.setMode("computer");
assert.deepEqual(doubleLine.scoreEvents, ["x"], "mode changes do not record another result");

var noResult = loadGame({});
noResult.click(0);
noResult.restart.listeners.click();
assert.deepEqual(noResult.scoreEvents, [], "restarts do not record unfinished games");

var focusOnFinish = loadGame({});
[0, 3, 1, 4].forEach(focusOnFinish.click);
focusOnFinish.setActiveElement(focusOnFinish.cells[2]);
focusOnFinish.click(2);
assert.equal(focusOnFinish.status.textContent, "X wins!", "focus test reaches a win");
assert.equal(focusOnFinish.restart.focused, true, "a cell-focused finish moves focus to New game");
assert.equal(focusOnFinish.document.activeElement, focusOnFinish.restart, "New game becomes the active element");
focusOnFinish.restart.listeners.click();
assert.equal(focusOnFinish.document.activeElement, focusOnFinish.cells[0], "restart focuses the first cell");

var focusElsewhere = loadGame({});
[0, 3, 1, 4].forEach(focusElsewhere.click);
focusElsewhere.setActiveElement(focusElsewhere.soundToggle);
focusElsewhere.click(2);
assert.equal(focusElsewhere.restart.focused, false, "finishing does not steal focus from settings");
assert.equal(focusElsewhere.document.activeElement, focusElsewhere.soundToggle, "settings keep focus after a win");

console.log("Game sound integration tests passed.");
