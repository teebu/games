"use strict";

var assert = require("node:assert/strict");
var createSoundEngine = require("../sound").createSoundEngine;

function createAudioContext() {
  var context = {
    state: "running",
    currentTime: 10,
    destination: {},
    oscillators: [],
    gains: [],
    resumeCount: 0,
    createGain: function () {
      var gain = {
        gain: {
          value: 1,
          events: [],
          setValueAtTime: function (value, time) {
            this.value = value;
            this.events.push(["set", value, time]);
          },
          linearRampToValueAtTime: function (value, time) {
            this.value = value;
            this.events.push(["linear", value, time]);
          },
          exponentialRampToValueAtTime: function (value, time) {
            this.value = value;
            this.events.push(["exponential", value, time]);
          },
          cancelScheduledValues: function (time) {
            this.events.push(["cancel", time]);
          }
        },
        connect: function () {}
      };
      context.gains.push(gain);
      return gain;
    },
    createOscillator: function () {
      var oscillator = {
        type: "sine",
        frequency: {
          value: 0,
          setValueAtTime: function (value) {
            this.value = value;
          }
        },
        start: function (time) {
          this.startTime = time;
        },
        stop: function (time) {
          this.stopTime = time;
        },
        connect: function () {}
      };
      context.oscillators.push(oscillator);
      return oscillator;
    },
    resume: function () {
      this.resumeCount += 1;
      this.state = "running";
      return Promise.resolve();
    }
  };
  return context;
}

function createHost() {
  var contexts = [];
  function AudioContextConstructor() {
    var context = createAudioContext();
    contexts.push(context);
    return context;
  }
  return {
    host: { AudioContext: AudioContextConstructor },
    contexts: contexts
  };
}

function oscillatorFrequencies(context) {
  return context.oscillators.map(function (oscillator) {
    return oscillator.frequency.value;
  });
}

var moveHost = createHost();
var moveEngine = createSoundEngine(moveHost.host);
assert.equal(moveEngine.play("move"), true, "move cue plays");
var moveContext = moveHost.contexts[0];
assert.deepEqual(
  oscillatorFrequencies(moveContext),
  [440],
  "move cue uses its own short tone"
);
assert.equal(moveContext.oscillators[0].type, "sine", "move cue uses a sine tone");
assert.ok(
  moveContext.oscillators[0].stopTime > moveContext.oscillators[0].startTime,
  "move cue has a duration"
);

var winHost = createHost();
var winEngine = createSoundEngine(winHost.host);
assert.equal(winEngine.play("win"), true, "win cue plays");
var winContext = winHost.contexts[0];
assert.deepEqual(
  oscillatorFrequencies(winContext),
  [523.25, 659.25, 783.99, 1046.5, 2093],
  "win cue is a distinct ascending sequence"
);
assert.ok(
  winContext.oscillators.slice(0, 4).every(function (oscillator) {
    return oscillator.type === "triangle";
  }),
  "win cue uses its own timbre"
);

var drawHost = createHost();
var drawEngine = createSoundEngine(drawHost.host);
assert.equal(drawEngine.play("draw"), true, "draw cue plays");
var drawContext = drawHost.contexts[0];
assert.deepEqual(
  oscillatorFrequencies(drawContext),
  [392, 293.66],
  "draw cue is a distinct descending sequence"
);

var sequenceHost = createHost();
var sequenceEngine = createSoundEngine(sequenceHost.host);
sequenceEngine.play("move");
sequenceEngine.play("win");
var sequenceContext = sequenceHost.contexts[0];
assert.ok(
  sequenceContext.oscillators[1].startTime > sequenceContext.oscillators[0].startTime,
  "a fanfare lets the move that caused it be heard first"
);
sequenceEngine.play("move");
sequenceEngine.play("move");
var latest = sequenceContext.oscillators.slice(-2);
assert.equal(latest[0].startTime, latest[1].startTime, "quick moves are never held back");

var muteHost = createHost();
var muteEngine = createSoundEngine(muteHost.host);
assert.equal(muteEngine.setMuted(true), true, "engine reports muted state");
assert.equal(muteEngine.play("move"), false, "muted engine skips cue");
assert.equal(muteHost.contexts.length, 0, "muting does not create an audio context");
muteEngine.setMuted(false);
assert.equal(muteEngine.play("move"), true, "unmuted engine plays again");
var muteContext = muteHost.contexts[0];
assert.equal(muteContext.gains[0].gain.value, 0.9, "master volume is restored");
muteEngine.setMuted(true);
assert.equal(muteContext.gains[0].gain.value, 0, "muting silences active audio immediately");
muteEngine.setMuted(false);
assert.equal(muteContext.gains[0].gain.value, 0.9, "unmuting restores active audio volume");

var unavailableEngine = createSoundEngine({});
assert.equal(
  unavailableEngine.play("move"),
  false,
  "missing Web Audio support is handled without throwing"
);
assert.doesNotThrow(function () {
  unavailableEngine.setMuted(true);
});

var brokenAudioEngine = createSoundEngine({
  AudioContext: function () {
    return {
      state: "running",
      currentTime: 0,
      destination: {},
      createGain: function () {
        return {
          gain: { value: 1 },
          connect: function () {}
        };
      },
      createOscillator: function () {
        throw new Error("audio graph failure");
      }
    };
  }
});
assert.doesNotThrow(function () {
  brokenAudioEngine.play("move");
}, "Web Audio failures do not interrupt gameplay");

async function testSuspendedContext() {
  var suspendedHost = createHost();
  var suspendedContext = createAudioContext();
  suspendedContext.state = "suspended";
  suspendedHost.host.AudioContext = function () {
    return suspendedContext;
  };
  var suspendedEngine = createSoundEngine(suspendedHost.host);

  assert.equal(suspendedEngine.play("move"), false, "suspended context reports a pending cue");
  assert.equal(suspendedContext.oscillators.length, 0, "cue waits for resume");
  await Promise.resolve();
  assert.equal(suspendedContext.resumeCount, 1, "suspended context resumes");
  assert.equal(suspendedContext.oscillators.length, 1, "cue plays after resume");
}

testSuspendedContext().then(function () {
  console.log("Sound tests passed.");
}).catch(function (error) {
  console.error(error);
  process.exitCode = 1;
});
