/* One Durable Object per code holds that game. Browsers never meet each other. */
import { DurableObject } from "cloudflare:workers";
import referee from "./referee.js";

const GAMES = ["tictactoe", "battleship", "checkers", "chess", "memory"];
const CODE = /^[A-HJ-NP-Z2-9]{8}$/;
const TURN_SECONDS = 30;
const SLOW_TURN_SECONDS = { checkers: 60, chess: 120 };
const PLACE_SECONDS = 120;
const PLACE_GRACE = 5; // lets a browser send its auto-placed fleet
const SILENT_MS = 30000; // browsers ping every 5 seconds
const QUIET_MS = 12000; // worth mentioning, not yet gone
const CHECK_MS = 6000;
// Far more than play needs (pings are answered before they get here).
const MESSAGES = 40;
const MESSAGE_WINDOW_MS = 10000;

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname !== "/ws") {
      return env.ASSETS.fetch(request);
    }
    const game = url.searchParams.get("game");
    const code = url.searchParams.get("code");
    // Only our own pages may open a game.
    let origin = "";
    try {
      origin = new URL(request.headers.get("Origin")).host;
    } catch (error) {
      origin = "";
    }
    if (request.headers.get("Upgrade") !== "websocket" || origin !== url.host ||
        !GAMES.includes(game) || !CODE.test(code || "")) {
      return new Response("Not found", { status: 404 });
    }
    // New connections per address; see wrangler.jsonc for the numbers.
    const address = request.headers.get("CF-Connecting-IP") || "local";
    if (!(await env.CONNECTIONS.limit({ key: address })).success) {
      return new Response("Too many games. Wait a minute.", { status: 429 });
    }
    return env.ROOMS.get(env.ROOMS.idFromName(`${game}:${code}`)).fetch(request);
  }
};

export class Room extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    // Answers heartbeats without waking the object, and records when.
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair("ping", "pong"));
  }

  seconds(name, fallback) {
    return Number(this.env[name]) || fallback; // overridable for testing
  }

  // Restarts the clock when the phase changes, and tells both players.
  async tick(room) {
    const phase = referee.phase(room);
    if (phase !== room.phase) {
      room.phase = phase;
      const seconds = phase === "over" || phase === "lobby" ? 0 : phase === "place"
        ? this.seconds("PLACE_SECONDS", PLACE_SECONDS)
        : this.seconds("TURN_SECONDS", SLOW_TURN_SECONDS[room.game] || TURN_SECONDS);
      room.deadline = seconds ? Date.now() + seconds * 1000 : 0;
      for (const role of ["host", "guest"]) {
        this.deliver(role, {
          type: "clock",
          seconds,
          turn: phase === "place" ? "place" : room.turn === role ? "you" : "friend"
        });
      }
    }
    await this.ctx.storage.put("room", room);
    await this.schedule(room);
  }

  async schedule(room) {
    const grace = room.phase === "place" ? PLACE_GRACE * 1000 : 0;
    const due = room.deadline ? room.deadline + grace : Infinity;
    await this.ctx.storage.setAlarm(Math.max(Date.now() + 250, Math.min(due, Date.now() + CHECK_MS)));
  }

  // Ends the game, telling each side why.
  async end(reasons) {
    for (const role of ["host", "guest"]) {
      this.deliver(role, { type: "left", reason: reasons[role] });
      for (const socket of this.ctx.getWebSockets(role)) {
        socket.close(1000);
      }
    }
    await this.ctx.storage.deleteAlarm();
    await this.ctx.storage.deleteAll();
  }

  async alarm() {
    const room = await this.ctx.storage.get("room");
    if (!room) {
      return;
    }
    for (const role of ["host", "guest"]) {
      const socket = this.ctx.getWebSockets(role)[0];
      const heard = socket && (this.ctx.getWebSocketAutoResponseTimestamp(socket)?.getTime() ||
        socket.deserializeAttachment()?.since);
      if (!socket || Date.now() - heard > SILENT_MS) {
        const reasons = { host: "Your friend lost connection.", guest: "Your friend lost connection." };
        reasons[role] = "You lost connection.";
        await this.end(reasons);
        return;
      }
      const quiet = Date.now() - heard > QUIET_MS;
      room.quiet = room.quiet || {};
      if (quiet !== Boolean(room.quiet[role])) {
        room.quiet[role] = quiet;
        this.deliver(role === "host" ? "guest" : "host", { type: "presence", quiet });
        await this.ctx.storage.put("room", room);
      }
    }
    const grace = room.phase === "place" ? PLACE_GRACE * 1000 : 0;
    if (room.deadline && Date.now() >= room.deadline + grace) {
      if (room.phase === "place") {
        const reason = (role) => room.ships[role] ? "Your friend ran out of time." : "You ran out of time.";
        await this.end({ host: reason("host"), guest: reason("guest") });
        return;
      }
      referee.expire(room).forEach(({ to, message }) => this.deliver(to, message));
      await this.tick(room);
      return;
    }
    await this.schedule(room);
  }

  async fetch(request) {
    const url = new URL(request.url);
    const role = url.searchParams.get("role") === "host" ? "host" : "guest";
    const [client, server] = Object.values(new WebSocketPair());
    const hasHost = this.ctx.getWebSockets("host").length > 0;
    const refusal = role === "host"
      ? (hasHost && "That code is taken. Try again.")
      : (!hasHost && "No game has that code.") ||
        (this.ctx.getWebSockets("guest").length > 0 && "That game is full.");

    if (refusal) {
      server.accept();
      server.send(JSON.stringify({ type: "error", reason: refusal }));
      server.close(1000);
    } else {
      this.ctx.acceptWebSocket(server, [role]);
      server.serializeAttachment({ since: Date.now() });
      if (role === "guest") {
        this.deliver("host", { type: "joined" });
        this.deliver("guest", { type: "joined" });
        await this.tick(referee.newRoom(url.searchParams.get("game")));
      }
    }
    return new Response(null, { status: 101, webSocket: client });
  }

  deliver(role, message) {
    for (const socket of this.ctx.getWebSockets(role)) {
      try {
        socket.send(JSON.stringify(message));
      } catch (error) {
        // It is closing; webSocketClose will tidy up.
      }
    }
  }

  // Counts on the socket itself, so the tally survives hibernation.
  flooding(socket) {
    const state = socket.deserializeAttachment() || {};
    const now = Date.now();
    if (!state.from || now - state.from > MESSAGE_WINDOW_MS) {
      state.from = now;
      state.count = 0;
    }
    state.count += 1;
    socket.serializeAttachment(state);
    return state.count > MESSAGES;
  }

  async webSocketMessage(socket, text) {
    if (this.flooding(socket)) {
      const role = this.ctx.getTags(socket)[0];
      const reasons = { host: "Your friend was disconnected.", guest: "Your friend was disconnected." };
      reasons[role] = "Too many messages.";
      await this.end(reasons);
      return;
    }
    if (typeof text !== "string" || text.length > 2000) {
      socket.close(1009);
      return;
    }
    let message;
    try {
      message = JSON.parse(text);
    } catch (error) {
      return;
    }
    const room = await this.ctx.storage.get("room");
    if (!room) {
      return;
    }
    const out = referee.handle(room, this.ctx.getTags(socket)[0], message);
    if (out.length > 0) {
      out.forEach(({ to, message: body }) => this.deliver(to, body));
      await this.tick(room);
    }
  }

  async webSocketClose(socket) {
    const role = this.ctx.getTags(socket)[0];
    const other = role === "host" ? "guest" : "host";
    // Either player leaving ends the game and frees the code.
    this.deliver(other, { type: "left" });
    for (const peer of this.ctx.getWebSockets(other)) {
      peer.close(1000);
    }
    try {
      socket.close(1000);
    } catch (error) {
      // Already closed.
    }
    await this.ctx.storage.deleteAlarm();
    await this.ctx.storage.deleteAll();
  }
}
