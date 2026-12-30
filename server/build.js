// Copies only the files players need into dist/. Anything not listed stays private.
const fs = require("fs");
const path = require("path");

const FILES = [
  "index.html", "shared.css", "options.css", "theme.js", "menu.js", "friend.js", "sound.js",
  "manifest.webmanifest", "icons/icon-180.png", "icons/icon-192.png", "icons/icon-512.png",
  "tictactoe/index.html", "tictactoe/styles.css", "tictactoe/thumbnail.svg",
  "tictactoe/computer.js", "tictactoe/score.js", "tictactoe/game.js",
  "tictactoe/fonts/InterVariable.woff2", "tictactoe/fonts/LICENSE.txt",
  "battleship/index.html", "battleship/styles.css", "battleship/thumbnail.svg",
  "battleship/logic.js", "battleship/game.js",
  "minefield/index.html", "minefield/styles.css", "minefield/thumbnail.svg",
  "minefield/logic.js", "minefield/game.js"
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
