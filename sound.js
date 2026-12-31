(function (root, factory) {
  "use strict";

  if (typeof module === "object" && module.exports) {
    module.exports = factory();
  } else {
    root.GameSound = factory();
  }
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  var MASTER_VOLUME = 0.9;
  // How long a fanfare will wait for the sound of the move that caused it.
  var MAX_LEAD = 0.4;
  var PRIORITY_CUES = { win: true, draw: true, lose: true, sunk: true };
  var ROOM = 1.4; // seconds the reverb rings

  // A pitched note, sliding to `to` if given.
  function tone(type, frequency, offset, duration, volume, to) {
    return { type: type, frequency: frequency, offset: offset, duration: duration,
      volume: volume, to: to };
  }

  // A burst of filtered noise: clicks, knocks, splashes and blasts.
  function noise(filter, frequency, offset, duration, volume, to) {
    return { noise: filter, frequency: frequency, offset: offset, duration: duration,
      volume: volume, to: to };
  }

  function cue() {
    return { notes: Array.prototype.slice.call(arguments) };
  }

  var CUES = {
    // A piece set down: a woody tap.
    move: cue(tone("sine", 440, 0, 0.07, 0.22, 240), noise("bandpass", 2200, 0, 0.025, 0.25)),
    capture: cue(tone("triangle", 260, 0, 0.11, 0.3, 90), noise("bandpass", 1400, 0, 0.05, 0.5),
      noise("bandpass", 2600, 0.055, 0.03, 0.3)),
    flip: cue(noise("bandpass", 900, 0, 0.07, 0.75, 3400)),
    // Quiet and round, for things heard over and over.
    soft: cue(tone("sine", 520, 0, 0.06, 0.07, 440)),
    match: cue(tone("sine", 659.25, 0, 0.14, 0.1), tone("sine", 987.77, 0.07, 0.22, 0.09)),
    miss: cue(tone("sine", 330, 0, 0.08, 0.06), tone("sine", 262, 0.075, 0.12, 0.05)),
    // Not allowed: two short, low knocks.
    error: cue(tone("square", 150, 0, 0.055, 0.14), tone("square", 130, 0.08, 0.08, 0.14)),
    splash: cue(noise("lowpass", 2600, 0, 0.32, 0.32, 300), tone("sine", 320, 0, 0.09, 0.08, 120)),
    hit: cue(noise("lowpass", 1800, 0, 0.22, 0.6, 160), tone("sine", 160, 0, 0.2, 0.35, 45)),
    sunk: cue(noise("lowpass", 1400, 0, 0.6, 0.7, 70), tone("sine", 130, 0, 0.5, 0.4, 32),
      tone("sawtooth", 196, 0.05, 0.3, 0.07, 70)),
    eat: cue(tone("sine", 520, 0, 0.08, 0.24, 1040)),
    merge: cue(tone("sine", 392, 0, 0.09, 0.22, 660), tone("triangle", 1318.5, 0.04, 0.08, 0.05)),
    swipe: cue(noise("bandpass", 700, 0, 0.06, 0.5, 1600)),
    // Word game.
    key: cue(tone("sine", 700, 0, 0.028, 0.1, 500)),
    reveal: cue(tone("sine", 523.25, 0, 0.06, 0.12), tone("sine", 587.33, 0.06, 0.06, 0.12),
      tone("sine", 659.25, 0.12, 0.06, 0.12), tone("sine", 698.46, 0.18, 0.06, 0.12),
      tone("sine", 783.99, 0.24, 0.09, 0.12)),
    win: cue(tone("triangle", 523.25, 0, 0.14, 0.18), tone("triangle", 659.25, 0.08, 0.14, 0.18),
      tone("triangle", 783.99, 0.16, 0.14, 0.18), tone("triangle", 1046.5, 0.24, 0.36, 0.2),
      tone("sine", 2093, 0.24, 0.3, 0.04)),
    check: cue(tone("sine", 880, 0, 0.09, 0.18), tone("sine", 1174.66, 0.09, 0.16, 0.16)),
    lose: cue(tone("triangle", 392, 0, 0.15, 0.17), tone("triangle", 311.13, 0.12, 0.15, 0.17),
      tone("triangle", 261.63, 0.24, 0.38, 0.19, 246.94)),
    draw: cue(tone("sine", 392, 0, 0.13, 0.16), tone("sine", 293.66, 0.11, 0.22, 0.16))
  };

  // Falling blocks. One instrument set, so the sounds belong to each other and
  // to the music: wood for handling pieces, bells for rewards, and every note
  // from A C D E G, the music's key without its two tense notes.
  var NOTE = {
    A1: 55, A2: 110, E3: 164.81, A3: 220, E4: 329.63, A4: 440, C5: 523.25,
    D5: 587.33, E5: 659.25, G5: 783.99, A5: 880, C6: 1046.5, D6: 1174.66,
    E6: 1318.5, G6: 1567.98, A6: 1760
  };

  // Adds to a note: attack (seconds), wet (share sent to a small room), pan (-1
  // to 1) and fm (a second tone that makes it ring like a bell).
  function add(note, extra) {
    return Object.assign(note, extra);
  }

  // Layered cues go through a gentle compressor and the room.
  function layered(notes, vary) {
    return { notes: notes, layered: true, vary: vary };
  }

  // Struck wood: a note that sags a little, and the soft knock of contact.
  function wood(frequency, offset, duration, volume) {
    return [
      add(tone("sine", frequency, offset, duration, volume, frequency * 0.8),
        { attack: 0.006, wet: 0.12 }),
      add(noise("lowpass", frequency * 4, offset, duration * 0.4, volume * 0.5, frequency * 1.5),
        { attack: 0.005 })
    ];
  }

  // A round, mellow bell.
  function bell(frequency, offset, volume, pan) {
    return add(tone("sine", frequency, offset, 0.45, volume),
      { attack: 0.008, fm: { ratio: 2, index: 0.8 }, wet: 0.4, pan: pan });
  }

  // Bells one after another, spread from left to right.
  function run(names, offset, gap, volume) {
    return names.map(function (name, i) {
      return bell(NOTE[name], offset + i * gap, volume, -0.5 + i / (names.length - 1));
    });
  }

  // A breath of air, swelling and passing.
  function air(from, to, offset, duration, volume) {
    return add(noise("bandpass", from, offset, duration, volume, to),
      { attack: duration * 0.45, wet: 0.25 });
  }

  // Pieces, struck lower and harder the more it matters.
  CUES.shift = layered(wood(NOTE.E4, 0, 0.035, 0.26), true);
  // Held down, the steps after the first: shorter and far softer, a purr.
  CUES.glide = layered(wood(NOTE.E4, 0, 0.022, 0.1), true);
  CUES.rotate = layered(wood(NOTE.A3, 0, 0.06, 0.22).concat(wood(NOTE.E4, 0.045, 0.09, 0.26)), true);
  CUES.lock = layered(wood(NOTE.A2, 0, 0.16, 0.5).concat(wood(NOTE.A3, 0, 0.07, 0.16)), true);
  // A hard drop is the same set-down with a rush before and more below.
  CUES.drop = layered([air(1800, 500, 0, 0.05, 0.1)].concat(
    wood(NOTE.A2, 0.012, 0.22, 0.56), wood(NOTE.E3, 0.012, 0.12, 0.18),
    add(tone("sine", NOTE.A1, 0.012, 0.3, 0.2), { attack: 0.02 })), true);
  // The stack coming down after a clear.
  CUES.settle = layered(wood(NOTE.A2, 0, 0.2, 0.34).concat(wood(NOTE.E3, 0.05, 0.14, 0.16)), true);

  // The rows being swiped away: a faint breath of air, passing from left to
  // right as three soft, overlapping puffs, in step with the sweep on screen.
  function swoosh(offset) {
    return [-0.7, 0, 0.7].map(function (pan, i) {
      return add(noise("bandpass", 2200 + i * 900, offset + i * 0.065, 0.17, 0.018, 4200 + i * 1400),
        { attack: 0.08, pan: pan, wet: 0.3 });
    });
  }

  // Rewards: the same bells, more of them for more rows.
  function cleared(names) {
    return layered(swoosh(0).concat(run(names, 0.08, 0.07, 0.11)));
  }
  CUES.clear = cleared(["A5", "E6"]);
  CUES.clear2 = cleared(["A5", "C6", "E6"]);
  CUES.clear3 = cleared(["A5", "C6", "E6", "A6"]);
  // Four rows: two bells with the blinking, then a chord and a long run.
  CUES.quad = layered([
    bell(NOTE.A4, 0, 0.12, -0.3), bell(NOTE.E5, 0.135, 0.13, 0.3),
  ].concat(swoosh(0.27), wood(NOTE.A2, 0.27, 0.5, 0.45), [NOTE.A3, NOTE.E4, NOTE.A4, NOTE.C5].map(function (frequency) {
    return add(tone("triangle", frequency, 0.27, 0.7, 0.07), { attack: 0.03, wet: 0.4 });
  }), run(["A5", "C6", "D6", "E6", "G6", "A6"], 0.29, 0.065, 0.1)));
  CUES.spin = layered([air(2500, 900, 0, 0.14, 0.12)].concat(run(["D6", "E6", "G6"], 0.08, 0.07, 0.11)));
  CUES.hold = layered([air(700, 2600, 0, 0.11, 0.14), bell(NOTE.A4, 0.01, 0.08, -0.2),
    bell(NOTE.E5, 0.055, 0.08, 0.2)]);
  CUES.level = layered(wood(NOTE.A2, 0, 0.3, 0.3).concat(run(["A5", "D6", "E6", "A6"], 0, 0.085, 0.12)));
  // A best score, a finished game or an emptied board.
  CUES.record = layered(wood(NOTE.A2, 0, 0.45, 0.35).concat(
    run(["A5", "C6", "D6", "E6", "G6", "A6"], 0, 0.09, 0.11)));
  CUES.over = layered(wood(NOTE.A2, 0, 0.7, 0.4).concat(["A4", "E4", "A3"].map(function (name, i) {
    return add(tone("triangle", NOTE[name], 0.12 + i * 0.2, 0.55, 0.13), { attack: 0.02, wet: 0.45 });
  })));
  PRIORITY_CUES.record = PRIORITY_CUES.over = true;

  // Recorded pieces and cards: Kenney's "Casino Audio", CC0 (sounds/LICENSE.txt).
  // Each has a synthesised stand-in for when the file can't be had, as when a
  // page is opened from disk.
  function files(name, count) {
    var list = [];
    for (var i = 1; i <= count; i += 1) {
      list.push(name + "-" + i + ".ogg");
    }
    return list;
  }
  var SAMPLES = {
    checker: { files: files("chip-lay", 3), level: 0.7, stand: "move" },
    jump: { files: files("chips-collide", 3), level: 0.6, stand: "capture" },
    crown: { files: files("chips-stack", 1), level: 0.6, stand: "match" },
    place: { files: files("card-place", 4), level: 0.45, stand: "move" },
    draw_card: { files: files("card-slide", 3), level: 0.35, stand: "flip" }
  };
  // Where the recordings are: beside this script.
  var HERE = typeof document !== "undefined" && document.currentScript
    ? document.currentScript.src.replace(/[^/]*$/, "") + "sounds/" : "sounds/";

  function createSoundEngine(host) {
    var globalObject = host || (typeof window !== "undefined" ? window : null);
    var audioContext = null;
    var masterGain = null;
    var muted = false;
    var unavailable = false;
    var scheduledUntil = 0;
    var noiseBuffer = null;
    var rack = null; // the compressor and room for layered cues
    var downloads = {}; // file name to a promise of its bytes
    var recordings = {}; // file name to decoded audio

    function audioContextConstructor() {
      if (!globalObject) {
        return null;
      }
      return globalObject.AudioContext || globalObject.webkitAudioContext || null;
    }

    function ensureContext() {
      if (unavailable) {
        return null;
      }
      if (audioContext && audioContext.state !== "closed") {
        return audioContext;
      }

      var AudioContextConstructor = audioContextConstructor();
      if (!AudioContextConstructor) {
        unavailable = true;
        return null;
      }

      try {
        audioContext = new AudioContextConstructor();
        masterGain = audioContext.createGain();
        masterGain.gain.value = muted ? 0 : MASTER_VOLUME;
        masterGain.connect(audioContext.destination);
        scheduledUntil = 0;
        return audioContext;
      } catch (error) {
        audioContext = null;
        masterGain = null;
        unavailable = true;
        return null;
      }
    }

    function setMasterVolume(value) {
      if (!audioContext || !masterGain) {
        return;
      }

      var now = audioContext.currentTime;
      var parameter = masterGain.gain;
      try {
        if (typeof parameter.cancelScheduledValues === "function") {
          parameter.cancelScheduledValues(now);
        }
        if (typeof parameter.setValueAtTime === "function") {
          parameter.setValueAtTime(value, now);
        } else {
          parameter.value = value;
        }
      } catch (error) {
        parameter.value = value;
      }
    }

    function cueLength(cue) {
      return cue.notes.reduce(function (length, note) {
        return Math.max(length, note.offset + note.duration);
      }, 0);
    }

    function reportAudioFailure(message, error) {
      var consoleObject = globalObject && globalObject.console;
      if (!consoleObject && typeof console !== "undefined") {
        consoleObject = console;
      }
      if (consoleObject && typeof consoleObject.warn === "function") {
        consoleObject.warn("GameSound: " + message, error);
      }
    }

    function setPitch(parameter, note, start) {
      if (typeof parameter.setValueAtTime === "function") {
        parameter.setValueAtTime(note.frequency, start);
      } else {
        parameter.value = note.frequency;
      }
      if (note.to && typeof parameter.exponentialRampToValueAtTime === "function") {
        parameter.exponentialRampToValueAtTime(note.to, start + note.duration);
      }
    }

    // Built on first use. Whatever a browser lacks is simply left out.
    function room(context) {
      if (rack && rack.context === context) {
        return rack;
      }
      var input = context.createGain();
      var output = masterGain;
      if (context.createDynamicsCompressor) {
        output = context.createDynamicsCompressor();
        output.threshold.value = -12;
        output.knee.value = 8;
        output.ratio.value = 6;
        output.attack.value = 0.004;
        output.release.value = 0.16;
        output.connect(masterGain);
      }
      input.connect(output);
      var send = null;
      if (context.createConvolver) {
        // A room made from noise dying away, different in each ear.
        var length = Math.round(context.sampleRate * ROOM);
        var tail = context.createBuffer(2, length, context.sampleRate);
        for (var side = 0; side < 2; side += 1) {
          var data = tail.getChannelData(side);
          for (var i = 0; i < length; i += 1) {
            data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / length, 3.5);
          }
        }
        var convolver = context.createConvolver();
        convolver.buffer = tail;
        send = context.createGain();
        send.gain.value = 0.7;
        send.connect(convolver);
        convolver.connect(output);
      }
      rack = { context: context, input: input, send: send };
      return rack;
    }

    // A fast attack, so it is heard the instant it is asked for.
    function envelope(context, note, start, space) {
      var gain = context.createGain();
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.linearRampToValueAtTime(note.volume, start + (note.attack || 0.003));
      gain.gain.exponentialRampToValueAtTime(0.0001, start + note.duration);
      var last = gain;
      if (space && note.pan && context.createStereoPanner) {
        last = context.createStereoPanner();
        last.pan.value = note.pan;
        gain.connect(last);
      }
      last.connect(space ? space.input : masterGain);
      if (space && space.send && note.wet) {
        var share = context.createGain();
        share.gain.value = note.wet;
        last.connect(share);
        share.connect(space.send);
      }
      return gain;
    }

    function scheduleNoise(context, note, start, space) {
      if (!context.createBufferSource || !context.createBiquadFilter) {
        return;
      }
      if (!noiseBuffer || noiseBuffer.sampleRate !== context.sampleRate) {
        noiseBuffer = context.createBuffer(1, context.sampleRate, context.sampleRate);
        var data = noiseBuffer.getChannelData(0);
        for (var i = 0; i < data.length; i += 1) {
          data[i] = Math.random() * 2 - 1;
        }
      }
      var source = context.createBufferSource();
      var filter = context.createBiquadFilter();
      source.buffer = noiseBuffer;
      filter.type = note.noise;
      setPitch(filter.frequency, note, start);
      source.connect(filter);
      filter.connect(envelope(context, note, start, space));
      // Each burst from a different stretch of the noise, so no two match.
      source.start(start, Math.random() * 0.05);
      source.stop(start + note.duration + 0.02);
    }

    // A second tone shaking the first's pitch, fading fast: a struck bell.
    function ring(context, oscillator, note, start) {
      var shaker = context.createOscillator();
      var depth = context.createGain();
      shaker.frequency.value = note.frequency * note.fm.ratio;
      depth.gain.setValueAtTime(note.frequency * note.fm.index, start);
      depth.gain.exponentialRampToValueAtTime(1, start + note.duration * 0.6);
      shaker.connect(depth);
      depth.connect(oscillator.frequency);
      shaker.start(start);
      shaker.stop(start + note.duration + 0.02);
    }

    function scheduleNote(context, note, start, space) {
      if (note.noise) {
        scheduleNoise(context, note, start, space);
        return;
      }
      var oscillator = context.createOscillator();
      oscillator.type = note.type;
      setPitch(oscillator.frequency, note, start);
      var out = envelope(context, note, start, space);
      oscillator.connect(out);
      if (note.fm) {
        ring(context, oscillator, note, start);
      }
      oscillator.start(start);
      oscillator.stop(start + note.duration + 0.02);
    }

    // Moves sound at once, over whatever is still ringing. Only a fanfare waits,
    // briefly, so as not to bury the move that brought it about.
    function scheduleCue(context, cue, priority, rate) {
      var now = context.currentTime + 0.002;
      var start = priority ? Math.max(now, Math.min(scheduledUntil, now + MAX_LEAD)) : now;
      var vary = 0.92 + Math.random() * 0.16;
      var space = cue.layered ? room(context) : null;
      // Knocks repeated often are never quite the same pitch twice.
      var drift = cue.vary ? 0.98 + Math.random() * 0.04 : 1;
      cue.notes.forEach(function (note) {
        var by = (note.noise ? vary * rate : rate) * drift;
        var played = by === 1 ? note : Object.assign({}, note,
          { frequency: note.frequency * by, to: note.to && note.to * by });
        scheduleNote(context, played, start + note.offset, space);
      });
      scheduledUntil = start + cueLength(cue);
      return true;
    }

    // Fetches ahead of time, so the first move already has its real sound.
    function preload(names) {
      if (!globalObject || typeof globalObject.fetch !== "function" ||
          /^file:/.test(String(globalObject.location && globalObject.location.protocol))) {
        return;
      }
      names.forEach(function (name) {
        (SAMPLES[name] ? SAMPLES[name].files : []).forEach(function (file) {
          if (!downloads[file]) {
            downloads[file] = globalObject.fetch(HERE + file).then(function (response) {
              return response.ok ? response.arrayBuffer() : null;
            }).catch(function () { return null; });
          }
        });
      });
    }

    // Turns fetched bytes into audio, once there is a context to do it in.
    function decode(context) {
      Object.keys(downloads).forEach(function (file) {
        if (recordings[file] !== undefined || typeof context.decodeAudioData !== "function") {
          return;
        }
        recordings[file] = null;
        downloads[file].then(function (bytes) {
          return bytes && context.decodeAudioData(bytes.slice(0));
        }).then(function (audio) {
          recordings[file] = audio || null;
        }).catch(function () {
          // A browser that can't read the format keeps the stand-in.
        });
      });
    }

    // One of the recordings, never quite the same twice.
    function playRecording(context, sample, rate) {
      var ready = sample.files.filter(function (file) { return recordings[file]; });
      if (!ready.length) {
        return false;
      }
      var source = context.createBufferSource();
      source.buffer = recordings[ready[Math.floor(Math.random() * ready.length)]];
      if (source.playbackRate) {
        source.playbackRate.value = rate * (0.96 + Math.random() * 0.08);
      }
      var level = context.createGain();
      level.gain.value = sample.level;
      source.connect(level);
      level.connect(masterGain);
      source.start(context.currentTime);
      return true;
    }

    // `rate` raises the pitch, for one capture after another.
    function play(name, rate) {
      var sample = SAMPLES[name];
      var cue = CUES[sample ? sample.stand : name];
      if (muted || !cue) {
        return false;
      }

      var context = ensureContext();
      if (!context) {
        return false;
      }

      function playWhenRunning() {
        if (muted || !masterGain) {
          return false;
        }
        try {
          if (sample) {
            decode(context);
            if (playRecording(context, sample, rate || 1)) {
              return true;
            }
          }
          return scheduleCue(context, cue, PRIORITY_CUES[name] === true, rate || 1);
        } catch (error) {
          reportAudioFailure("could not schedule audio cue", error);
          return false;
        }
      }

      if (context.state === "suspended" && typeof context.resume === "function") {
        var resumeResult;
        try {
          resumeResult = context.resume();
        } catch (error) {
          reportAudioFailure("could not resume audio context", error);
          return false;
        }

        if (resumeResult && typeof resumeResult.then === "function") {
          try {
            resumeResult
              .then(function () {
                playWhenRunning();
              })
              .catch(function (error) {
                reportAudioFailure("audio context resume was rejected", error);
              });
          } catch (error) {
            reportAudioFailure("could not wait for audio context resume", error);
          }
          // The cue is not scheduled before return, so report false
          // synchronously while it waits for the resume to settle.
          return false;
        }

        return playWhenRunning();
      }

      return playWhenRunning();
    }

    function setMuted(nextMuted) {
      muted = Boolean(nextMuted);
      setMasterVolume(muted ? 0 : MASTER_VOLUME);
      return muted;
    }

    function isMuted() {
      return muted;
    }

    // Browsers hold audio back until the first touch or key. Waking it then,
    // not at the first sound, keeps that first sound from arriving late.
    function wake() {
      if (muted) {
        return;
      }
      var context = ensureContext();
      if (context) {
        decode(context);
      }
      if (context && context.state === "suspended" && typeof context.resume === "function") {
        var resumed = context.resume();
        if (resumed && resumed.catch) {
          resumed.catch(function () {});
        }
      }
    }
    if (globalObject && typeof globalObject.addEventListener === "function") {
      ["pointerdown", "keydown"].forEach(function (name) {
        globalObject.addEventListener(name, wake, { capture: true, once: true });
      });
    }

    return {
      play: play,
      preload: preload,
      setMuted: setMuted,
      isMuted: isMuted
    };
  }

  return { createSoundEngine: createSoundEngine };
});
