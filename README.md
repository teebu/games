# Games

Tic-Tac-Toe, Battleship and Minefield for the browser, in light or dark. No frameworks: plain HTML, CSS and JavaScript, with a
small Cloudflare Worker for online play.

| Game | Modes | Computer levels |
| --- | --- | --- |
| Tic-Tac-Toe | 2 players on one screen, computer, online | Easy, Medium, Hard |
| Battleship | Computer, online | Easy, Hard |
| Minefield | Single player | Easy, Medium, Hard |

In Minefield, tap to dig and hold (or right-click) to flag.

## Play without the browser bars

On a phone, add the site to your home screen and open it from the icon:

- iPhone (Safari): **Share**, then **Add to Home Screen**.
- Android (Chrome): menu **⋮**, then **Add to Home screen** or **Install app**.

## Run locally

To play without online mode, open `index.html` in a browser.

Online mode needs the game server. You need [Node.js](https://nodejs.org):

```sh
npm install
npm run dev
```

Then visit <http://127.0.0.1:8787>.

## Play online

Choose **Online** under **Options**, then send your friend the link or read out
the 8-character code. The game starts when both players press **Ready**.

The server enforces the rules and the clock: 30 seconds a turn, 2 minutes to
place a Battleship fleet. Three missed turns in a row forfeits the game.

To limit abuse, each address may open about 30 connections a minute, and a
connection that sends more than 40 messages in 10 seconds is dropped.

## Test

```sh
npm test
```

The tests use Node's built-in test runner and need no install.

## Contributing

`main` is protected. Make a branch, open a pull request, and merge once the
**test** check passes.

## Deploy

The site runs on Cloudflare Workers, with one Durable Object per online game.
With your own Cloudflare account:

```sh
npx wrangler login
npm run deploy
```

The Worker is named `games`; change `name` in `wrangler.jsonc` to use another.
`server/build.js` copies only the files listed in it into `dist/`, so add any
new page or asset to that list.

## Layout

- `index.html` - home page
- `tictactoe/`, `battleship/`, `minefield/` - the games and their tests
- `shared.css`, `options.css`, `theme.js`, `menu.js`, `friend.js`, `sound.js` - shared by the pages
- `server/` - Worker, game rules for online play, and build script

## Credits

The [Inter](https://rsms.me/inter/) font is under the SIL Open Font License; see
`tictactoe/fonts/LICENSE.txt`.
