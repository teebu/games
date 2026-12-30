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
  var PRIORITY_CUES = { win: true, draw: true, lose: true, sunk: true, quad: true };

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
    // Falling blocks.
    shift: cue(tone("square", 620, 0, 0.022, 0.035)),
    rotate: cue(tone("square", 520, 0, 0.045, 0.05, 900)),
    lock: cue(tone("sine", 190, 0, 0.07, 0.3, 70), noise("lowpass", 900, 0, 0.04, 0.3)),
    clear: cue(tone("square", 523.25, 0, 0.07, 0.07), tone("square", 783.99, 0.045, 0.07, 0.07),
      tone("square", 1046.5, 0.09, 0.14, 0.07), noise("highpass", 3000, 0, 0.14, 0.12)),
    quad: cue(tone("square", 523.25, 0, 0.08, 0.09), tone("square", 659.25, 0.06, 0.08, 0.09),
      tone("square", 783.99, 0.12, 0.08, 0.09), tone("square", 1046.5, 0.18, 0.3, 0.09),
      noise("highpass", 2400, 0, 0.3, 0.16)),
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

    // A fast attack, so it is heard the instant it is asked for.
    function envelope(context, note, start) {
      var gain = context.createGain();
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.linearRampToValueAtTime(note.volume, start + 0.003);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + note.duration);
      gain.connect(masterGain);
      return gain;
    }

    function scheduleNoise(context, note, start) {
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
      filter.connect(envelope(context, note, start));
      source.start(start);
      source.stop(start + note.duration + 0.02);
    }

    function scheduleNote(context, note, start) {
      if (note.noise) {
        scheduleNoise(context, note, start);
        return;
      }
      var oscillator = context.createOscillator();
      oscillator.type = note.type;
      setPitch(oscillator.frequency, note, start);
      oscillator.connect(envelope(context, note, start));
      oscillator.start(start);
      oscillator.stop(start + note.duration + 0.02);
    }

    // Moves sound at once, over whatever is still ringing. Only a fanfare waits,
    // briefly, so as not to bury the move that brought it about.
    function scheduleCue(context, cue, priority, rate) {
      var now = context.currentTime + 0.002;
      var start = priority ? Math.max(now, Math.min(scheduledUntil, now + MAX_LEAD)) : now;
      var vary = 0.92 + Math.random() * 0.16;
      cue.notes.forEach(function (note) {
        var by = note.noise ? vary * rate : rate;
        var played = by === 1 ? note : Object.assign({}, note,
          { frequency: note.frequency * by, to: note.to && note.to * by });
        scheduleNote(context, played, start + note.offset);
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
