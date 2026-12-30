# Games

Twelve games for the browser, in light or dark. No frameworks: plain HTML, CSS and JavaScript, with a
small Cloudflare Worker for online play.

| Game | Modes | Computer levels |
| --- | --- | --- |
| Tic-Tac-Toe | 2 players on one screen, computer, online | Easy, Medium, Hard |
| Chess | 2 players on one screen, computer, online | Easy, Medium, Hard |
| Checkers | 2 players on one screen, computer, online | Easy, Medium, Hard |
| Battleship | Computer, online | Easy, Hard |
| Sudoku | Single player | Easy, Medium, Hard |
| Solitaire (Klondike) | Single player, draw 1 or 3 | |
| Bloom (tile merging) | Single player | |
| Lantern (hidden word) | Single player, daily or practice | |
| Landslide (falling blocks) | Single player | |
| Snake | Single player | |
| Minefield | Single player | Easy, Medium, Hard |
| Memory Match | 1 or 2 players on one screen, computer, online | Easy, Hard |

Each game has its rules under the **?** button.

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

The server enforces the rules and the clock: 30 seconds a turn, 60 in Checkers,
120 in Chess, and 2 minutes to place a Battleship fleet. Three missed turns in a
row forfeits the game; in Checkers and Chess, running out of time once does.

To limit abuse, each address may open about 30 connections a minute, and a
connection that sends more than 40 messages in 10 seconds is dropped.

## Test

```sh
npm test
```

The tests use Node's built-in test runner and need no install.

## Contributing

`main` is protected. Make a branch, open a pull request, and merge once the
**test** check passes. Merging deploys the site, and GitHub deletes the merged
branch.

## Deploy

The site runs on Cloudflare Workers, with one Durable Object per online game.
Cloudflare Workers Builds watches this repository and deploys every push to
`main`, so there is nothing to run by hand. The result shows on the commit as
the **Workers Builds: games** check.

To deploy your own copy with your own Cloudflare account:

```sh
npx wrangler login
npm run deploy
```

The Worker is named `games`; change `name` in `wrangler.jsonc` to use another.
`server/build.js` copies only the files listed in it into `dist/`, so add any
new page or asset to that list.

## Layout

- `index.html` - home page
- one folder per game, each with its page, rules and tests
- `shared.css`, `options.css`, `theme.js`, `menu.js`, `friend.js`, `sound.js`, `help.js` - shared by the pages
- `sounds/` - recorded sound effects
- `server/` - Worker, game rules for online play, and build script

## Credits

Lantern's word lists come from public lists; see `lantern/LICENSE-words.txt`.

Recorded chip and card sounds are from Kenney's Casino Audio (CC0); see `sounds/LICENSE.txt`.

The [Inter](https://rsms.me/inter/) font is under the SIL Open Font License; see
`tictactoe/fonts/LICENSE.txt`.
