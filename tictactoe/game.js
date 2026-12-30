(function () {
  "use strict";

  var WINNING_LINES = [
    [0, 1, 2],
    [3, 4, 5],
    [6, 7, 8],
    [0, 3, 6],
    [1, 4, 7],
    [2, 5, 8],
    [0, 4, 8],
    [2, 4, 6]
  ];

  var CELL_POSITIONS = [
    "Row 1, column 1",
    "Row 1, column 2",
    "Row 1, column 3",
    "Row 2, column 1",
    "Row 2, column 2",
    "Row 2, column 3",
    "Row 3, column 1",
    "Row 3, column 2",
    "Row 3, column 3"
  ];

  var boardElement = document.getElementById("board");
  var statusElement = document.getElementById("status");
  var restartButton = document.getElementById("restart");
  var soundToggle = document.getElementById("sound-toggle");
  var winLayer = document.getElementById("win-lines");
  var cells = Array.prototype.slice.call(
    boardElement.querySelectorAll(".cell")
  );
  var winLineElements = winLayer && typeof winLayer.querySelectorAll === "function"
    ? Array.prototype.slice.call(winLayer.querySelectorAll(".win-line"))
    : [];
  var modeInputs = typeof document.querySelectorAll === "function"
    ? Array.prototype.slice.call(document.querySelectorAll('input[name="mode"]'))
    : [];
  var levelInputs = typeof document.querySelectorAll === "function"
    ? Array.prototype.slice.call(document.querySelectorAll('input[name="level"]'))
    : [];
  var levelSetting = document.getElementById("difficulty");
  var modeElement = document.getElementById("mode") || modeInputs[0] || null;
  var sound = window.TicTacToeSound &&
    typeof window.TicTacToeSound.createSoundEngine === "function"
    ? window.TicTacToeSound.createSoundEngine(window)
    : {
        play: function () {},
        setMuted: function () {}
      };
  var score = window.TicTacToeScore &&
    typeof window.TicTacToeScore.createScoreTracker === "function"
    ? window.TicTacToeScore.createScoreTracker(window)
    : {
        record: function () {},
        startMatch: function () {},
        endMatch: function () {}
      };

  var board = Array(9).fill("");
  var currentMark = "X";
  var finished = false;
  var muted = false;
  var friend = null;
  var myMark = "X";

  function lineWinner() {
    for (var i = 0; i < WINNING_LINES.length; i += 1) {
      var a = WINNING_LINES[i][0];
      var b = WINNING_LINES[i][1];
      var c = WINNING_LINES[i][2];
      if (board[a] && board[a] === board[b] && board[a] === board[c]) {
        return board[a];
      }
    }
    return "";
  }

  function clearWinLines() {
    winLineElements.forEach(function (line) {
      line.classList.remove("active");
    });
  }

  function highlightWinningCells(winner) {
    clearWinLines();

    WINNING_LINES.forEach(function (line, lineIndex) {
      var a = line[0];
      var b = line[1];
      var c = line[2];
      if (board[a] !== winner || board[b] !== winner || board[c] !== winner) {
        return;
      }

      line.forEach(function (index) {
        var cell = cells[index];
        cell.classList.toggle("winning", true);
        cell.setAttribute(
          "aria-label",
          CELL_POSITIONS[index] + ", " + board[index] + ", winning"
        );
      });

      if (winLineElements[lineIndex]) {
        winLineElements[lineIndex].classList.add("active");
      }
    });
  }

  function isBoardFull() {
    return board.every(function (mark) {
      return mark !== "";
    });
  }

  function setStatus(message, isFinished) {
    statusElement.textContent = message;
    statusElement.classList.toggle("finished", Boolean(isFinished));
    // Drives the scoreboard highlight: the mark to play,
    // or the winning mark once the game is over.
    if (boardElement.dataset) {
      boardElement.dataset.turn = currentMark;
    }
  }

  function renderCell(index) {
    var cell = cells[index];
    var mark = board[index];
    cell.textContent = mark;
    cell.classList.toggle("winning", false);
    cell.setAttribute(
      "aria-label",
      CELL_POSITIONS[index] + ", " + (mark || "empty")
    );
    if (mark) {
      cell.dataset.mark = mark;
    } else {
      delete cell.dataset.mark;
    }
  }

  function setCellsDisabled(disabled) {
    cells.forEach(function (cell) {
      cell.disabled = disabled;
    });
  }

  function finishGame(message, cue, scoreKind) {
    if (finished) {
      return;
    }

    finished = true;
    var focusWasOnCell =
      document.activeElement && cells.indexOf(document.activeElement) !== -1;
    setStatus(message, true);
    setCellsDisabled(true);
    if (focusWasOnCell && typeof restartButton.focus === "function") {
      restartButton.focus();
    }
    if (boardElement.classList) {
      boardElement.classList.toggle("finished", true);
      boardElement.classList.toggle("draw", scoreKind === "draws");
    }
    score.record(scoreKind);
    sound.play(cue);
  }

  function selectedMode() {
    if (modeInputs.length > 0) {
      for (var i = 0; i < modeInputs.length; i += 1) {
        if (modeInputs[i].checked) {
          return modeInputs[i].value;
        }
      }
    }
    return modeElement && modeElement.value ? modeElement.value : "two-player";
  }

  function isComputerMode() {
    return selectedMode() === "computer";
  }

  var MODE_KEY = "tictactoe.mode";
  var LEVEL_KEY = "tictactoe.level";

  function selectedLevel() {
    var checked = levelInputs.filter(function (input) {
      return input.checked;
    })[0];
    return checked ? checked.value : "medium";
  }

  function restoreChoice(key, inputs) {
    var stored = "";
    try {
      stored = window.localStorage.getItem(key);
    } catch (error) {
      return;
    }
    inputs.forEach(function (input) {
      if (input.value === stored) {
        input.checked = true;
      }
    });
  }

  function saveChoice(key, value) {
    try {
      window.localStorage.setItem(key, value);
    } catch (error) {
      return;
    }
  }

  function showLevelSetting() {
    if (levelSetting) {
      levelSetting.hidden = !isComputerMode();
    }
  }

  function isOnline() {
    return selectedMode() === "online";
  }

  // Online you may only move on your own turn, with a friend connected.
  function mayMove() {
    return !isOnline() || (Boolean(friend && friend.connected()) && currentMark === myMark);
  }

  // Keeps either player from wiping a game the other is still playing.
  function showRestart() {
    restartButton.hidden = isOnline() && !finished;
  }

  function currentTurnMessage() {
    if (isOnline()) {
      if (!friend || !friend.connected()) {
        return "Play a friend online";
      }
      return currentMark === myMark
        ? "Your turn (" + myMark + ")"
        : "Friend's turn (" + currentMark + ")";
    }
    if (isComputerMode()) {
      return currentMark === "X" ? "Your turn (X)" : "Computer's turn (O)";
    }
    return currentMark + "'s turn";
  }

  function finishForWinner(winner) {
    if (isOnline()) {
      finishGame(winner === myMark ? "You win!" : "Your friend wins!",
        "win", winner === "X" ? "x" : "o");
    } else if (isComputerMode()) {
      finishGame(
        winner === "X" ? "You win!" : "Computer wins!",
        "win",
        winner === "X" ? "x" : "o"
      );
    } else {
      finishGame(winner + " wins!", "win", winner === "X" ? "x" : "o");
    }
  }

  function checkEndOfGame() {
    var winner = lineWinner();
    if (winner) {
      highlightWinningCells(winner);
      finishForWinner(winner);
      showRestart();
      return true;
    }

    if (isBoardFull()) {
      finishGame("It's a draw!", "draw", "draws");
      showRestart();
      return true;
    }

    return false;
  }

  function computerTurn() {
    var move = window.TicTacToeAI.chooseComputerMove(board, selectedLevel());
    if (move === null) {
      finishGame("It's a draw!", "draw", "draws");
      return;
    }

    board[move] = "O";
    renderCell(move);
    if (!checkEndOfGame()) {
      sound.play("move");
      currentMark = "X";
      setStatus(currentTurnMessage(), false);
    }
  }

  function play(index, fromFriend) {
    if (finished || board[index] !== "" || (!fromFriend && !mayMove())) {
      return;
    }
    // Online, the move appears when the server sends it back.
    if (isOnline() && !fromFriend) {
      friend.send({ type: "move", index: index });
      return;
    }

    board[index] = currentMark;
    renderCell(index);

    if (checkEndOfGame()) {
      return;
    }

    sound.play("move");

    if (isComputerMode()) {
      currentMark = "O";
      setStatus(currentTurnMessage(), false);
      computerTurn();
      return;
    }

    currentMark = currentMark === "X" ? "O" : "X";
    setStatus(currentTurnMessage(), false);
  }

  function restart(focusTarget) {
    board = Array(9).fill("");
    currentMark = "X";
    finished = false;
    cells.forEach(function (cell, index) {
      renderCell(index);
    });
    setCellsDisabled(false);
    clearWinLines();
    if (boardElement.classList) {
      boardElement.classList.toggle("finished", false);
      boardElement.classList.toggle("draw", false);
    }
    setStatus(currentTurnMessage(), false);
    showRestart();
    var target = focusTarget || cells[0];
    if (target && typeof target.focus === "function") {
      target.focus();
    }
  }

  function updateSoundControl() {
    soundToggle.setAttribute("aria-checked", muted ? "false" : "true");
  }

  cells.forEach(function (cell) {
    cell.addEventListener("click", function () {
      play(Number(cell.dataset.index), false);
    });
  });

  restartButton.addEventListener("click", function () {
    if (isOnline() && friend) {
      friend.send({ type: "restart" });
    }
    restart(cells[0]);
  });

  modeInputs.forEach(function (input) {
    input.addEventListener("change", function () {
      // A reload cannot resume an online game, so that choice is not saved.
      if (!isOnline()) {
        saveChoice(MODE_KEY, selectedMode());
      }
      showLevelSetting();
      if (friend) {
        friend.stop();
      }
      score.endMatch();
      restart(input);
      if (isOnline() && friend) {
        friend.start();
      }
    });
  });

  if (modeInputs.length === 0 && modeElement &&
    typeof modeElement.addEventListener === "function") {
    modeElement.addEventListener("change", function () {
      restart(modeElement);
    });
  }

  levelInputs.forEach(function (input) {
    input.addEventListener("change", function () {
      saveChoice(LEVEL_KEY, selectedLevel());
      restart(input);
    });
  });

  soundToggle.addEventListener("click", function () {
    muted = !muted;
    sound.setMuted(muted);
    updateSoundControl();
  });
  updateSoundControl();
  restoreChoice(MODE_KEY, modeInputs);
  restoreChoice(LEVEL_KEY, levelInputs);
  if (window.Friend) {
    friend = window.Friend({
      game: "tictactoe",
      onCancel: function () {
        // Back to whichever offline mode was last chosen.
        var saved = "";
        try {
          saved = window.localStorage.getItem(MODE_KEY);
        } catch (error) {
          saved = "";
        }
        var back = modeInputs.filter(function (input) {
          return input.value === (saved || "two-player");
        })[0];
        back.checked = true;
        friend.stop();
        score.endMatch();
        showLevelSetting();
        restart();
      },
      mount: document.querySelector(".board-wrap"),
      onConnect: function (host) {
        myMark = host ? "X" : "O";
        score.startMatch();
        restart();
      },
      onData: function (message) {
        var index = message.index;
        if (message.type === "move" &&
            Number.isInteger(index) && index >= 0 && index < 9) {
          play(index, true);
        } else if (message.type === "skip" && !finished) {
          currentMark = message.yours ? myMark : (myMark === "X" ? "O" : "X");
          setStatus("Time ran out. " + currentTurnMessage(), false);
        } else if (message.type === "forfeit" && !finished) {
          var winner = message.won ? myMark : (myMark === "X" ? "O" : "X");
          finishGame(message.won ? "You win!" : "Your friend wins!",
            "win", winner === "X" ? "x" : "o");
          showRestart();
        } else if (message.type === "restart" && finished) {
          restart();
        }
      },
      onLeave: function () {
        restart();
      }
    });
    if (window.Friend.invited()) {
      modeInputs.forEach(function (input) {
        input.checked = input.value === "online";
      });
      friend.start();
    }
  }
  showLevelSetting();
  setStatus(currentTurnMessage(), false);
  if (boardElement.dataset) {
    boardElement.dataset.turn = currentMark;
  }
})();
