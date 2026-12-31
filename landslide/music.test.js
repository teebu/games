"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const music = require("./music.js");

// Enough of the Web Audio interface to count what gets played.
function fakeHost() {
  const log = { notes: 0, silenced: 0 };
  const param = () => ({ setValueAtTime() {}, exponentialRampToValueAtTime() {} });
  const node = () => ({
    frequency: param(), gain: param(), connect() {}, start() { log.notes += 1; }, stop() {},
    disconnect() { log.silenced += 1; }
  });
  function AudioContext() {
    Object.assign(this, {
      currentTime: 0, sampleRate: 100, state: "running", destination: {},
      createOscillator: node, createGain: node, createBufferSource: node,
      createBuffer: () => ({ getChannelData: () => new Float32Array(20) })
    });
  }
  const timers = new Set();
  return {
    log, timers, AudioContext,
    setInterval() { timers.add(1); return 1; },
    clearInterval(id) { timers.delete(id); }
  };
}

test("every bar is eight steps with a bass note", () => {
  assert.equal(music.LEAD.length, music.ROOTS.length);
  for (const bar of music.LEAD) assert.equal(bar.split(" ").length, music.STEPS, bar);
  const steps = music.score();
  assert.equal(steps.length, music.LEAD.length * music.STEPS);
  assert.ok(steps.every((s) => s.bass > 0 && (!s.lead || s.length >= 1)));
  assert.equal(music.frequency("A4"), 440);
});

test("the tune speeds up with the level and near the top", () => {
  assert.ok(music.tempo(5, false) > music.tempo(1, false));
  assert.ok(music.tempo(1, true) > music.tempo(1, false));
  assert.equal(music.tempo(99, false), music.tempo(30, false));
});

test("it plays when asked and falls silent when stopped", () => {
  const host = fakeHost();
  const player = music.create(host);
  player.set(false, 1, false);
  assert.equal(host.log.notes, 0);
  player.set(true, 1, false);
  assert.ok(host.log.notes > 0);
  player.set(false, 1, false);
  assert.equal(host.timers.size, 0);
  assert.equal(host.log.silenced, 1);
});

test("a browser without audio is left alone", () => {
  assert.doesNotThrow(() => music.create({ clearInterval() {} }).set(true, 1, false));
});

test("the volume can be set before and during the tune", () => {
  const host = fakeHost();
  const gains = [];
  const Real = host.AudioContext;
  host.AudioContext = function () {
    Real.call(this);
    const make = this.createGain;
    this.createGain = () => {
      const node = make();
      gains.push(node);
      return node;
    };
  };
  const player = music.create(host);
  player.setVolume(0.5);
  player.set(true, 1, false);
  assert.equal(gains[0].gain.value, 0.5);
  player.setVolume(0);
  assert.equal(gains[0].gain.value, 0);
});
