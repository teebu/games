var test = require("node:test");
var assert = require("node:assert/strict");
var fs = require("fs");
var path = require("path");
var vm = require("vm");
var game = require("./logic");
var words = require("./words");

function marks(guess, answer) {
  return game.score(guess, answer).map(function (m) {
    return { lit: "L", flicker: "F", dark: "." }[m];
  }).join("");
}

test("places and presence are told apart", function () {
  assert.equal(marks("crane", "crane"), "LLLLL");
  assert.equal(marks("nacre", "crane"), "FFFFL");
  assert.equal(marks("built", "crane"), ".....");
});

test("repeated letters are only marked as often as the answer has them", function () {
  assert.equal(marks("geese", "crane"), "....L"); // the one e is already placed
  assert.equal(marks("eerie", "there"), "F.F.L");
  assert.equal(marks("llama", "hello"), "FF...");
  assert.equal(marks("sassy", "glass"), "FF.L.");
  assert.equal(marks("apple", "paper"), "FFL.F");
  assert.equal(marks("abbey", "kebab"), "FFLF.");
});

test("the keyboard keeps the best mark for each letter", function () {
  var known = game.letters(["eerie", "there"], "there");
  assert.equal(known.e, "lit");
  assert.equal(known.i, "dark");
  assert.equal(game.letters(["geese"], "crane").e, "lit");
  assert.equal(game.letters(["nacre", "crane"], "crane").c, "lit");
});

test("a game ends on a win or after six guesses", function () {
  assert.equal(game.over(["built"], "crane"), false);
  assert.equal(game.over(["crane"], "crane"), true);
  var six = new Array(6).fill("built");
  assert.equal(game.over(six, "crane"), true);
  assert.equal(game.won(six, "crane"), false);
});

test("the daily word follows the local calendar date", function () {
  var early = game.dayNumber(new Date(2026, 2, 8, 0, 1));
  assert.equal(game.dayNumber(new Date(2026, 2, 8, 23, 59)), early);
  assert.equal(game.dayNumber(new Date(2026, 2, 9, 0, 0)), early + 1);
  assert.equal(game.dayNumber(new Date(1970, 0, 1)), 0);
  assert.equal(game.dailyAnswer(words.answers, early), game.dailyAnswer(words.answers, early));
});

test("every answer comes up once before any repeats", function () {
  var seen = new Set();
  for (var day = 0; day < words.answers.length; day += 1) {
    seen.add(game.dailyAnswer(words.answers, 20000 + day));
  }
  assert.equal(seen.size, words.answers.length);
});

test("saved guesses are trimmed to something playable", function () {
  assert.deepEqual(game.clean(null, "crane"), []);
  assert.deepEqual(game.clean(["built", 7, "there"], "crane"), ["built"]);
  assert.deepEqual(game.clean(["crane", "built"], "crane"), ["crane"]);
  assert.equal(game.clean(new Array(9).fill("built"), "crane").length, 6);
});

test("daily streaks need consecutive days and count each day once", function () {
  var stats = game.record(game.newStats(), true, 100);
  stats = game.record(stats, true, 101);
  assert.equal(stats.streak, 2);
  assert.deepEqual(game.record(stats, true, 101), stats);
  assert.deepEqual(game.record(stats, false, 90), stats);
  assert.equal(game.liveStreak(stats, 102), 2);
  assert.equal(game.liveStreak(stats, 103), 0);
  stats = game.record(stats, true, 105);
  assert.equal(stats.streak, 1);
  assert.equal(stats.best, 2);
  stats = game.record(stats, false, 106);
  assert.deepEqual([stats.played, stats.wins, stats.streak, stats.best], [4, 3, 0, 2]);
});

test("practice streaks end only on a loss", function () {
  var stats = game.record(game.record(game.newStats(), true), true);
  assert.equal(stats.streak, 2);
  assert.equal(game.record(stats, false).streak, 0);
  assert.equal(game.newStats({ played: "x", wins: -3 }).wins, 0);
});

test("the word lists are big enough and well formed", function () {
  assert.ok(words.answers.length >= 500);
  assert.ok(words.allowed.length >= 5000);
  var allowed = new Set(words.allowed);
  assert.equal(new Set(words.answers).size, words.answers.length);
  assert.equal(allowed.size, words.allowed.length);
  words.allowed.forEach(function (word) { assert.match(word, /^[a-z]{5}$/); });
  words.answers.forEach(function (word) { assert.ok(allowed.has(word), word); });
});

test("the page script parses", function () {
  new vm.Script(fs.readFileSync(path.join(__dirname, "game.js"), "utf8"), { filename: "game.js" });
});
