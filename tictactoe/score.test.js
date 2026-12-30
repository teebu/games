"use strict";

var test = require("node:test");
var assert = require("node:assert/strict");
var scoreModule = require("./score");

function createElement() {
  var attributes = {};
  var listeners = {};
  return {
    textContent: "",
    attributes: attributes,
    listeners: listeners,
    addEventListener: function (type, listener) {
      listeners[type] = listener;
    },
    getAttribute: function (name) {
      return attributes[name];
    },
    setAttribute: function (name, value) {
      attributes[name] = String(value);
    }
  };
}

function createStorage(initialValue) {
  var value = initialValue === undefined ? null : initialValue;
  return {
    getItem: function () {
      return value;
    },
    setItem: function (_, nextValue) {
      value = nextValue;
    },
    value: function () {
      return value;
    }
  };
}

function createEnvironment(storage) {
  var elements = {
    "score-x": createElement(),
    "score-o": createElement(),
    "score-draws": createElement(),
    "score-reset": createElement(),
    "score-announcement": createElement()
  };
  return {
    elements: elements,
    windowObject: {
      localStorage: storage,
      document: {
        getElementById: function (id) {
          return elements[id] || null;
        }
      }
    }
  };
}

test("loads valid persisted scores and renders them", function () {
  var storage = createStorage(JSON.stringify({ x: 4, o: 2, draws: 3 }));
  var environment = createEnvironment(storage);
  var tracker = scoreModule.createScoreTracker(environment.windowObject);

  assert.deepEqual(tracker.read(), { x: 4, o: 2, draws: 3 });
  assert.equal(environment.elements["score-x"].textContent, "4");
  assert.equal(environment.elements["score-o"].textContent, "2");
  assert.equal(environment.elements["score-draws"].textContent, "3");
  assert.equal(environment.elements["score-reset"].attributes["aria-disabled"], "false");
});

test("invalid or corrupt stored values fall back to zero", function () {
  [
    "not json",
    JSON.stringify({ x: -1, o: 1.5, draws: Number.MAX_SAFE_INTEGER + 1 }),
    JSON.stringify([])
  ].forEach(function (stored) {
    var storage = createStorage(stored);
    var environment = createEnvironment(storage);
    var tracker = scoreModule.createScoreTracker(environment.windowObject);

    assert.deepEqual(tracker.read(), { x: 0, o: 0, draws: 0 });
    assert.equal(environment.elements["score-reset"].attributes["aria-disabled"], "true");
  });
});

test("blocked storage keeps counting in memory", function () {
  var storage = {};
  Object.defineProperty(storage, "getItem", {
    value: function () {
      throw new Error("blocked");
    }
  });
  Object.defineProperty(storage, "setItem", {
    value: function () {
      throw new Error("blocked");
    }
  });
  var environment = createEnvironment(storage);
  var tracker = scoreModule.createScoreTracker(environment.windowObject);

  tracker.record("x");
  tracker.record("x");
  tracker.record("draws");

  assert.deepEqual(tracker.read(), { x: 2, o: 0, draws: 1 });
  assert.equal(environment.elements["score-x"].textContent, "2");
  assert.equal(environment.elements["score-draws"].textContent, "1");
});

test("failed writes keep counting in memory instead of reloading stale storage", function () {
  var storage = {
    getItem: function () {
      return JSON.stringify({ x: 0, o: 0, draws: 0 });
    },
    setItem: function () {
      throw new Error("quota exceeded");
    }
  };
  var environment = createEnvironment(storage);
  var tracker = scoreModule.createScoreTracker(environment.windowObject);

  tracker.record("x");
  tracker.record("x");

  assert.deepEqual(tracker.read(), { x: 2, o: 0, draws: 0 });
  assert.equal(environment.elements["score-x"].textContent, "2");
});

test("draws use the persisted draws counter", function () {
  var storage = createStorage(null);
  var environment = createEnvironment(storage);
  var tracker = scoreModule.createScoreTracker(environment.windowObject);

  tracker.record("draws");

  assert.deepEqual(JSON.parse(storage.value()), { x: 0, o: 0, draws: 1 });
  assert.equal(environment.elements["score-draws"].textContent, "1");
});

test("record re-reads storage before incrementing and persists the result", function () {
  var storage = createStorage(JSON.stringify({ x: 1, o: 2, draws: 3 }));
  var environment = createEnvironment(storage);
  var tracker = scoreModule.createScoreTracker(environment.windowObject);

  storage.setItem(scoreModule.STORAGE_KEY, JSON.stringify({ x: 6, o: 2, draws: 3 }));
  tracker.record("x");

  assert.deepEqual(JSON.parse(storage.value()), { x: 7, o: 2, draws: 3 });
  assert.equal(environment.elements["score-x"].textContent, "7");
});

test("reset clears the score, persists zero, and announces the reset", function () {
  var storage = createStorage(JSON.stringify({ x: 4, o: 2, draws: 3 }));
  var environment = createEnvironment(storage);
  var tracker = scoreModule.createScoreTracker(environment.windowObject);

  tracker.reset();

  assert.deepEqual(JSON.parse(storage.value()), { x: 0, o: 0, draws: 0 });
  assert.equal(environment.elements["score-x"].textContent, "0");
  assert.equal(environment.elements["score-reset"].attributes["aria-disabled"], "true");
  assert.equal(environment.elements["score-announcement"].textContent, "Score reset.");

  environment.elements["score-reset"].listeners.click();
  assert.deepEqual(JSON.parse(storage.value()), { x: 0, o: 0, draws: 0 });
});

test("a match with a friend starts at zero and leaves the offline score alone", function () {
  var storage = createStorage(JSON.stringify({ x: 4, o: 2, draws: 3 }));
  var environment = createEnvironment(storage);
  var tracker = scoreModule.createScoreTracker(environment.windowObject);

  tracker.startMatch();
  assert.deepEqual(tracker.read(), { x: 0, o: 0, draws: 0 });
  tracker.record("x");
  assert.equal(environment.elements["score-x"].textContent, "1");

  tracker.startMatch();
  assert.equal(environment.elements["score-x"].textContent, "0");

  tracker.endMatch();
  assert.deepEqual(tracker.read(), { x: 4, o: 2, draws: 3 });
  assert.deepEqual(JSON.parse(storage.value()), { x: 4, o: 2, draws: 3 });
});
