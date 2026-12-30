/* Two-browser play, shared by every game. Both talk only to the game server,
   so neither player learns anything about the other's connection. */
(function () {
  "use strict";

  // No 0/O or 1/I, so a code can be read out loud.
  var ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  var LENGTH = 8;
  function makeCode() {
    var values = window.crypto.getRandomValues(new Uint8Array(LENGTH));
    return Array.prototype.map.call(values, function (value) {
      return ALPHABET[value % ALPHABET.length];
    }).join("");
  }

  function cleanCode(text) {
    return String(text).toUpperCase().split("").filter(function (letter) {
      return ALPHABET.indexOf(letter) !== -1;
    }).join("").slice(0, LENGTH);
  }

  function element(tag, className, text) {
    var node = document.createElement(tag);
    node.className = className || "";
    node.textContent = text || "";
    return node;
  }

  // options: game, mount (the panel goes before it), onConnect(isHost),
  // onData(message), onLeave(), and accept() for anything to send with Ready.
  window.Friend = function (options) {
    var socket = null;
    var linked = false;
    var timers = [];
    var heard = 0;
    var attempt = 0;
    var code = "";

    var panel = element("section", "friend");
    var title = element("h2", "friend-title");
    title.id = "friend-title";
    var note = element("p", "friend-note");
    note.setAttribute("role", "status");
    var display = element("button", "friend-code");
    display.type = "button";
    display.title = "Copy code";
    var copy = element("button", "restart", "Copy link");
    copy.type = "button";
    var form = element("form", "friend-join");
    var input = element("input");
    input.setAttribute("aria-label", "Friend's code");
    input.placeholder = "Friend's code";
    input.autocomplete = "off";
    input.spellcheck = false;
    var join = element("button", "restart friend-quiet", "Join");
    form.appendChild(input);
    form.appendChild(join);
    var ready = element("button", "restart", "Ready");
    ready.type = "button";
    var people = element("dl", "friend-people");
    function person(name) {
      var row = element("div");
      var value = element("dd");
      row.appendChild(element("dt", "", name));
      row.appendChild(value);
      people.appendChild(row);
      return value;
    }
    var mine = person("You");
    var theirs = person("Friend");
    var cancel = element("button", "friend-cancel", "Cancel");
    cancel.type = "button";
    var card = element("div", "friend-card");
    card.tabIndex = -1;
    card.setAttribute("role", "dialog");
    card.setAttribute("aria-labelledby", title.id);
    [title, note, people, display, copy, form, ready, cancel].forEach(function (node) { card.appendChild(node); });
    panel.appendChild(card);
    panel.hidden = true;
    // Both float, so nothing on the page moves when they come and go.
    document.body.appendChild(panel);
    var clock = element("p", "friend-clock");
    clock.setAttribute("role", "timer");
    clock.hidden = true;
    document.body.appendChild(clock);
    var countdown = 0;
    var time = element("span");
    var activity = element("small");
    activity.setAttribute("role", "status");
    clock.appendChild(time);
    clock.appendChild(activity);
    var friend = {};
    var turn = "";

    function setPerson(node, text, done) {
      node.textContent = text;
      node.classList.toggle("done", done);
    }

    // One sentence on what the friend is doing, wherever it is shown.
    function report() {
      var trouble = friend.quiet ? "Friend not responding" : friend.away ? "Friend left the screen" : "";
      setPerson(theirs, friend.quiet ? "Not responding" : friend.away ? "Left the screen"
        : friend.ready ? "Ready" : "Not ready yet", friend.ready && !trouble);
      activity.textContent = trouble ||
        (turn === "place" ? (friend.done ? "Friend is ready" : "Friend placing " + (friend.placed || 0) + " of 5")
          : turn === "friend" ? "Friend is playing"
          : turn === "you" ? "Friend is waiting" : "Friend is here");
      clock.classList.toggle("trouble", Boolean(trouble));
    }

    function stopClock() {
      window.clearInterval(countdown);
      time.textContent = "";
      clock.classList.remove("urgent");
    }

    // Shows the server's clock. The server alone decides what expiry means.
    function runClock(message) {
      stopClock();
      turn = message.seconds ? message.turn : "";
      report();
      if (!message.seconds) {
        return;
      }
      var end = Date.now() + message.seconds * 1000;
      var label = message.turn === "you" ? "Your turn"
        : message.turn === "friend" ? "Their turn" : "Placing";
      var expired = false;
      function draw() {
        var left = Math.max(0, Math.ceil((end - Date.now()) / 1000));
        time.textContent = label + " " + Math.floor(left / 60) + ":" +
          String(left % 60).padStart(2, "0");
        clock.classList.toggle("urgent", left <= 10 && message.turn !== "friend");
        if (!left && !expired) {
          expired = true;
          if (options.onExpire) {
            options.onExpire(message.turn);
          }
        }
      }
      draw();
      countdown = window.setInterval(draw, 250);
    }

    // While the card is up, the game behind it cannot be used.
    function float(shown) {
      panel.hidden = !shown;
      document.querySelector("main").inert = shown;
    }

    // Both players are here; wait for each to say so.
    function lobby() {
      stopClock();
      float(true);
      friend.ready = friend.done = false;
      friend.placed = 0;
      turn = "";
      setPerson(mine, "Not ready yet", false);
      report();
      people.hidden = false;
      clock.hidden = false;
      title.textContent = "Your friend is here";
      note.textContent = "The game starts when you’re both ready.";
      display.hidden = copy.hidden = form.hidden = true;
      ready.hidden = ready.disabled = false;
      ready.textContent = "Ready";
      // Focus the card, not the button: no ring until a key is pressed.
      card.focus();
    }

    ready.addEventListener("click", function () {
      ready.disabled = true;
      ready.textContent = "Waiting for your friend…";
      setPerson(mine, "Ready", true);
      socket.send(JSON.stringify(Object.assign({ type: "accept" }, options.accept && options.accept())));
    });

    function show(heading, hosting) {
      float(true);
      ready.hidden = people.hidden = true;
      title.textContent = heading;
      note.textContent = hosting ? "Send the link, or read out the code." : "";
      display.hidden = copy.hidden = !hosting;
      form.hidden = false;
      card.focus();
    }

    function close() {
      attempt += 1;
      var old = socket;
      socket = null;
      linked = false;
      timers.forEach(window.clearInterval);
      timers = [];
      stopClock();
      clock.hidden = true;
      friend = {};
      turn = "";
      if (old) {
        old.close();
      }
    }

    function lost(message) {
      var wasConnected = linked;
      close();
      show(message, false);
      copy.textContent = "New code";
      copy.hidden = false;
      code = "";
      if (wasConnected) {
        options.onLeave();
      }
    }

    function open(target) {
      close();
      var current = attempt;
      var isHost = !target;
      code = isHost ? makeCode() : "";
      show(isHost ? "Getting your code…" : "Connecting…", false);

      var address = new URL("/ws", window.location.href);
      address.protocol = address.protocol === "https:" ? "wss:" : "ws:";
      address.search = new URLSearchParams({
        game: options.game, code: target || code, role: isHost ? "host" : "guest"
      }).toString();
      try {
        socket = new WebSocket(address);
      } catch (error) {
        lost("Online play isn’t available here");
        return;
      }

      socket.onopen = function () {
        if (current !== attempt) {
          return;
        }
        // Heartbeat both ways: a dead network often never closes the socket.
        var last = heard = Date.now();
        timers.push(window.setInterval(function () {
          var now = Date.now();
          // After the device sleeps, give the server a chance to answer first.
          if (now - last > 10000) {
            heard = now;
          }
          last = now;
          if (now - heard > 30000) {
            lost("The connection dropped");
          } else if (socket.readyState === WebSocket.OPEN) {
            socket.send("ping");
          }
        }, 5000));
        socket.send("ping");
        if (document.hidden) {
          sendAway();
        }
        if (isHost) {
          display.textContent = code;
          copy.textContent = "Copy link";
          show("Invite a friend", true);
        }
      };
      socket.onmessage = function (event) {
        if (current !== attempt) {
          return;
        }
        heard = Date.now();
        if (event.data === "pong") {
          return;
        }
        var message = JSON.parse(event.data);
        if (message.type === "joined") {
          linked = true;
          options.onConnect(isHost);
          lobby();
          if (document.hidden) {
            sendAway();
          }
        } else if (message.type === "accepted") {
          friend.ready = true;
          report();
        } else if (message.type === "begin") {
          float(false);
        } else if (message.type === "left") {
          lost((message.reason || "Friend disconnected").replace(/\.$/, ""));
        } else if (message.type === "clock") {
          runClock(message);
        } else if (message.type === "error") {
          lost(message.reason.replace(/\.$/, ""));
        } else if (message.type === "away") {
          friend.away = message.away;
          report();
        } else if (message.type === "presence") {
          friend.quiet = message.quiet;
          report();
        } else if (message.type === "progress") {
          friend.placed = message.placed;
          report();
        } else if (linked) {
          if (message.type === "ready") {
            friend.done = true;
            report();
          }
          options.onData(message);
          if (message.type === "rematch" || message.type === "restart") {
            lobby();
          }
        }
      };
      socket.onclose = function () {
        if (current === attempt) {
          lost(linked ? "The connection dropped" : "Could not reach the game");
        }
      };
    }

    copy.addEventListener("click", function () {
      if (!code) {
        open();
        return;
      }
      var address = window.location.href.split(/[?#]/)[0] + "?join=" + code;
      var done = function () { copy.textContent = "Copied"; };
      var failed = function () { window.prompt("Copy this link:", address); };
      if (navigator.clipboard) {
        navigator.clipboard.writeText(address).then(done, failed);
      } else {
        failed();
      }
    });

    display.addEventListener("click", function () {
      var shown = code;
      var failed = function () { window.prompt("Copy this code:", shown); };
      if (navigator.clipboard) {
        navigator.clipboard.writeText(shown).then(function () { note.textContent = "Code copied."; }, failed);
      } else {
        failed();
      }
    });

    // Tell the other player when this one switches away, and when they return.
    function sendAway() {
      if (linked && socket.readyState === WebSocket.OPEN) {
        socket.send(JSON.stringify({ type: "away", away: document.hidden }));
      }
    }
    document.addEventListener("visibilitychange", sendAway);
    // Going Home, Back or closing the tab ends the game at once. The browser may
    // bring this page back as it was, so leave online mode now, not on close.
    window.addEventListener("pagehide", function () {
      if (socket || !panel.hidden) {
        options.onCancel();
      }
    });

    cancel.addEventListener("click", function () {
      options.onCancel();
    });

    form.addEventListener("submit", function (event) {
      event.preventDefault();
      var target = cleanCode(input.value);
      if (target.length === LENGTH) {
        input.value = "";
        open(target);
      } else {
        note.textContent = "A code has " + LENGTH + " characters.";
      }
    });

    return {
      start: function () {
        var params = new URLSearchParams(window.location.search);
        var target = cleanCode(params.get("join") || "");
        if (params.has("join")) {
          window.history.replaceState(null, "", window.location.pathname);
        }
        open(target.length === LENGTH ? target : "");
      },
      stop: function () {
        close();
        float(false);
      },
      send: function (message) {
        if (linked && socket.readyState === WebSocket.OPEN) {
          socket.send(JSON.stringify(message));
          if (message.type === "rematch" || message.type === "restart") {
            // After the caller has reset its board and moved focus.
            window.setTimeout(lobby, 0);
          }
        }
      },
      connected: function () {
        return linked;
      }
    };
  };

  window.Friend.invited = function () {
    return new URLSearchParams(window.location.search).has("join");
  };
})();
