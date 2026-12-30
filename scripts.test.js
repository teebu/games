/* Page scripts are not loaded by the other tests; at least make sure they parse. */
var test = require("node:test");
var fs = require("fs");
var path = require("path");
var vm = require("vm");

["theme.js", "menu.js", "friend.js", "sound.js", "help.js", "tictactoe/game.js", "battleship/game.js",
  "minefield/game.js",
  "checkers/game.js", "chess/game.js", "sudoku/game.js", "solitaire/game.js", "snake/game.js", "landslide/game.js", "landslide/music.js", "lantern/game.js", "memory/game.js", "bloom/game.js", "lantern/words.js"].forEach(function (file) {
  test(file + " parses", function () {
    new vm.Script(fs.readFileSync(path.join(__dirname, file), "utf8"), { filename: file });
  });
});
