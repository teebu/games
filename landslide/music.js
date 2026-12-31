/* "Korobeiniki", a Russian folk song of the 1860s, arranged here for the
   browser's synthesiser: no audio files. Each bar is eight eighth notes. */
(function (root, factory) {
  "use strict";

  if (typeof module === "object" && module.exports) {
    module.exports = factory();
  } else {
    root.LandslideMusic = factory();
  }
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  // "-" holds the note before it, "." is a rest.
  var VERSE = [
    "E5 - B4 C5 D5 - C5 B4", "A4 - A4 C5 E5 - D5 C5",
    "B4 - - C5 D5 - E5 -", "C5 - A4 - A4 - . .",
    ". D5 - F5 A5 - G5 F5", "E5 - - C5 E5 - D5 C5",
    "B4 - B4 C5 D5 - E5 -", "C5 - A4 - A4 - . ."
  ];
  var BRIDGE = [
    "E5 - - - C5 - - -", "D5 - - - B4 - - -",
    "C5 - - - A4 - - -", "G#4 - - - B4 - . .",
    "E5 - - - C5 - - -", "D5 - - - B4 - - -",
    "C5 - E5 - A5 - - -", "G#5 - - - - - . ."
  ];
  var VERSE_ROOTS = ["E2", "A2", "E2", "A2", "D2", "C3", "E2", "A2"];
  var BRIDGE_ROOTS = ["A2", "E2", "A2", "E2", "A2", "E2", "A2", "E2"];
  // The verse twice, then the slower middle part.
  var LEAD = VERSE.concat(VERSE, BRIDGE);
  var ROOTS = VERSE_ROOTS.concat(VERSE_ROOTS, BRIDGE_ROOTS);
  var STEPS = 8;
  var AHEAD = 0.15; // seconds of notes booked in advance
  var SEMITONES = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

  function frequency(name) {
    var semitone = SEMITONES[name[0]] + (name[1] === "#" ? 1 : 0);
    var octave = Number(name[name.length - 1]);
    return 440 * Math.pow(2, (semitone - 9) / 12 + octave - 4);
  }

  // The tune as one list of steps, each with the notes that start on it.
  function score() {
    var steps = [];
    LEAD.forEach(function (bar, b) {
      var root = frequency(ROOTS[b]);
      bar.split(" ").forEach(function (note, i) {
        var step = { lead: null, length: 0, bass: root * (i % 2 ? 1.5 : 1), beat: i };
        if (note !== "." && note !== "-") {
          step.lead = frequency(note);
          step.length = 1;
        } else if (note === "-") {
          for (var back = steps.length - 1; back >= 0; back -= 1) {
            if (steps[back].lead) {
              steps[back].length += 1;
              break;
            }
          }
        }
        steps.push(step);
      });
    });
    return steps;
  }

  // Beats a minute: faster with each level, and faster still near the top.
  function tempo(level, danger) {
    return Math.min(196, 150 + (level - 1) * 4) + (danger ? 22 : 0);
  }

  function create(host) {
    var steps = score();
    var context = null;
    var output = null;
    var noise = null;
    var timer = 0;
    var at = 0;
    var when = 0;
    var speed = tempo(1, false);
    var loudness = 1;

    function voice(type, pitch, start, length, volume, drop) {
      var tone = context.createOscillator();
      var gain = context.createGain();
      tone.type = type;
      tone.frequency.setValueAtTime(pitch, start);
      if (drop) {
        tone.frequency.exponentialRampToValueAtTime(drop, start + length);
      }
      gain.gain.setValueAtTime(volume, start);
      gain.gain.setValueAtTime(volume, start + length * 0.6);
      gain.gain.exponentialRampToValueAtTime(0.001, start + length);
      tone.connect(gain);
      gain.connect(output);
      tone.start(start);
      tone.stop(start + length);
    }

    function hiss(start, length, volume) {
      var source = context.createBufferSource();
      var gain = context.createGain();
      source.buffer = noise;
      gain.gain.setValueAtTime(volume, start);
      gain.gain.exponentialRampToValueAtTime(0.001, start + length);
      source.connect(gain);
      gain.connect(output);
      source.start(start);
      source.stop(start + length);
    }

    function play(step, start, long) {
      if (step.lead) {
        voice("square", step.lead, start, long * step.length * 0.92, 0.055);
      }
      voice("triangle", step.bass, start, long * 0.8, 0.16);
      // Kick on one and three, snare on two and four, a tick in between.
      if (step.beat % 4 === 0) {
        voice("sine", 140, start, 0.11, 0.3, 45);
      } else if (step.beat % 4 === 2) {
        hiss(start, 0.09, 0.09);
      } else {
        hiss(start, 0.03, 0.035);
      }
    }

    function book() {
      var long = 30 / speed; // an eighth note
      // After a stall, pick up from now rather than playing the backlog at once.
      when = Math.max(when, context.currentTime);
      while (when < context.currentTime + AHEAD) {
        play(steps[at], when, long);
        at = (at + 1) % steps.length;
        when += long;
      }
    }

    function start() {
      var Context = host.AudioContext || host.webkitAudioContext;
      if (timer || !Context) {
        return;
      }
      try {
        if (!context) {
          context = new Context();
          noise = context.createBuffer(1, Math.round(context.sampleRate * 0.2), context.sampleRate);
          var data = noise.getChannelData(0);
          for (var i = 0; i < data.length; i += 1) {
            data[i] = Math.random() * 2 - 1;
          }
        }
        if (context.state === "suspended") {
          context.resume().catch(function () {});
        }
        output = context.createGain();
        output.gain.value = loudness;
        output.connect(context.destination);
        when = context.currentTime + 0.05;
        book();
        timer = host.setInterval(book, 30);
      } catch (error) {
        // No music, but the game goes on.
        stop();
      }
    }

    // Cuts off the notes already booked, too.
    function stop() {
      host.clearInterval(timer);
      timer = 0;
      if (output) {
        output.disconnect();
        output = null;
      }
    }

    return {
      // Call whenever anything changes; it starts, stops or changes speed.
      set: function (on, level, danger) {
        speed = tempo(level, danger);
        if (on) {
          start();
        } else {
          stop();
        }
      },
      // Steps back for a big moment, then returns.
      duck: function () {
        if (output && output.gain.linearRampToValueAtTime) {
          var now = context.currentTime;
          output.gain.cancelScheduledValues(now);
          output.gain.setValueAtTime(loudness * 0.3, now);
          output.gain.setValueAtTime(loudness * 0.3, now + 0.45);
          output.gain.linearRampToValueAtTime(loudness, now + 1.1);
        }
      },
      // From 0 to 1, heard at once.
      setVolume: function (value) {
        loudness = value;
        if (output) {
          if (output.gain.cancelScheduledValues) {
            output.gain.cancelScheduledValues(0);
          }
          output.gain.value = value;
        }
      },
      rewind: function () {
        stop();
        at = 0;
      }
    };
  }

  return { create: create, score: score, tempo: tempo, frequency: frequency, LEAD: LEAD, ROOTS: ROOTS, STEPS: STEPS };
});
