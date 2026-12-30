# Games

Browser games in plain HTML, CSS and JavaScript, with a Cloudflare Worker for
online play. See `README.md` for the games and the layout.

## Commands

- `npm test` - all tests (Node's test runner). A new test folder must be added
  to the script in `package.json`.
- `npm run dev` - the site and game server at <http://127.0.0.1:8787>. It serves
  `dist/`, so run `node server/build.js` after an edit, and restart it after
  adding a file.

## Shipping

- **Merging to `main` deploys to the live site** (Cloudflare Workers Builds).
  Do not run `npm run deploy`.
- `main` is protected: branch, open a pull request, merge once **test** passes.
- GitHub deletes merged branches itself.
- The repository is public.

## Code

- `server/build.js` copies only the files it lists into `dist/`. Add every new
  page or asset to that list.
- Pages must also work from `file://`. The content security policy allows no
  inline scripts and nothing from other sites.
- Reuse the shared files (`shared.css`, `options.css`, `menu.js`, `help.js`,
  `sound.js`, `friend.js`) before adding something to a single game.

## Design

- Apple design language, easy on the eyes, in both light and dark. User
  experience comes first.
- Games stay consistent with each other: buttons, menus, pop-ups and endings.
- Pop-ups blur the whole page. An ending uses the result dialog from `help.js`
  (`data-result` on `#status`), or `.sheet.ending` with a `.sheet-card`, and
  always has a way to close it.
- Keep the blur under `prefers-reduced-transparency`: a solid fallback turns the
  screen black. Check pop-ups with that setting on.
- Layouts fit phones from 320px wide.
