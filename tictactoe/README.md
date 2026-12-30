# Tic-Tac-Toe

A static browser-based Tic-Tac-Toe game. The entry point is
`tictactoe/index.html`; there is no build step or dependency installation.

## Run the game

From the repository root, open the entry point in a browser:

```sh
xdg-open tictactoe/index.html   # Linux
open tictactoe/index.html       # macOS
```

You can also open `tictactoe/index.html` directly from your browser's file
menu. To serve it over HTTP instead, run this from the repository root and
visit <http://localhost:8000/tictactoe/>:

```sh
python3 -m http.server 8000
```

## Run the tests

The tests use Node's built-in test runner, so no npm install is required. Run
all the tests from the repository root with:

```sh
npm test
```
