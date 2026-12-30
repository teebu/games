// Copies only the files players need into dist/. Anything not listed stays private.
const fs = require("fs");
const path = require("path");

const FILES = [
  "index.html", "shared.css", "options.css", "theme.js", "menu.js", "friend.js", "sound.js", "help.js",
  "sounds/chip-lay-1.ogg", "sounds/chip-lay-2.ogg", "sounds/chip-lay-3.ogg", "sounds/chips-collide-1.ogg", "sounds/chips-collide-2.ogg", "sounds/chips-collide-3.ogg", "sounds/chips-stack-1.ogg", "sounds/card-place-1.ogg", "sounds/card-place-2.ogg", "sounds/card-place-3.ogg", "sounds/card-place-4.ogg", "sounds/card-slide-1.ogg", "sounds/card-slide-2.ogg", "sounds/card-slide-3.ogg", "sounds/LICENSE.txt",
  "manifest.webmanifest", "icons/icon-180.png", "icons/icon-192.png", "icons/icon-512.png",
  "tictactoe/index.html", "tictactoe/styles.css", "tictactoe/thumbnail.svg",
  "tictactoe/computer.js", "tictactoe/score.js", "tictactoe/game.js",
  "tictactoe/fonts/InterVariable.woff2", "tictactoe/fonts/LICENSE.txt",
  "battleship/index.html", "battleship/styles.css", "battleship/thumbnail.svg",
  "battleship/logic.js", "battleship/game.js",
  "minefield/index.html", "minefield/styles.css", "minefield/thumbnail.svg",
  "minefield/logic.js", "minefield/game.js",
  "checkers/index.html", "checkers/styles.css", "checkers/thumbnail.svg",
  "checkers/logic.js", "checkers/game.js",
  "chess/index.html", "chess/styles.css", "chess/thumbnail.svg",
  "chess/logic.js", "chess/game.js",
  "sudoku/index.html", "sudoku/styles.css", "sudoku/thumbnail.svg",
  "sudoku/logic.js", "sudoku/game.js",
  "solitaire/index.html", "solitaire/styles.css", "solitaire/thumbnail.svg",
  "solitaire/logic.js", "solitaire/game.js",
  "snake/index.html", "snake/styles.css", "snake/thumbnail.svg",
  "snake/logic.js", "snake/game.js",
  "landslide/index.html", "landslide/styles.css", "landslide/thumbnail.svg",
  "landslide/logic.js", "landslide/music.js", "landslide/game.js",
  "lantern/index.html", "lantern/styles.css", "lantern/thumbnail.svg",
  "lantern/words.js", "lantern/LICENSE-words.txt", "lantern/logic.js", "lantern/game.js",
  "memory/index.html", "memory/styles.css", "memory/thumbnail.svg",
  "memory/logic.js", "memory/game.js",
  "bloom/index.html", "bloom/styles.css", "bloom/thumbnail.svg",
  "bloom/logic.js", "bloom/game.js"
];

const root = path.join(__dirname, "..");
const out = path.join(root, "dist");
fs.rmSync(out, { recursive: true, force: true });
for (const file of FILES) {
  fs.mkdirSync(path.dirname(path.join(out, file)), { recursive: true });
  fs.copyFileSync(path.join(root, file), path.join(out, file));
}
fs.writeFileSync(path.join(out, "_headers"), `/*
  Content-Security-Policy: default-src 'self'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'
  Referrer-Policy: no-referrer
  X-Content-Type-Options: nosniff
`);
