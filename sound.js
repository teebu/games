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
  var MAX_QUEUE_DELAY = 0.15;
  var PRIORITY_CUES = { win: true, draw: true, lose: true, sunk: true };
  var CUES = {
    miss: {
      notes: [
        { frequency: 220, offset: 0, duration: 0.1, type: "sine", volume: 0.16 },
        { frequency: 165, offset: 0.06, duration: 0.14, type: "sine", volume: 0.1 }
      ]
    },
    hit: {
      notes: [
        { frequency: 196, offset: 0, duration: 0.1, type: "square", volume: 0.12 },
        { frequency: 130.81, offset: 0.05, duration: 0.16, type: "square", volume: 0.1 }
      ]
    },
    sunk: {
      notes: [
        { frequency: 196, offset: 0, duration: 0.12, type: "sawtooth", volume: 0.12 },
        { frequency: 146.83, offset: 0.1, duration: 0.14, type: "sawtooth", volume: 0.12 },
        { frequency: 98, offset: 0.22, duration: 0.3, type: "sawtooth", volume: 0.14 }
      ]
    },
    lose: {
      notes: [
        { frequency: 392, offset: 0, duration: 0.16, type: "triangle", volume: 0.16 },
        { frequency: 329.63, offset: 0.12, duration: 0.16, type: "triangle", volume: 0.16 },
        { frequency: 261.63, offset: 0.24, duration: 0.26, type: "triangle", volume: 0.18 }
      ]
    },
    move: {
      notes: [
        { frequency: 440, offset: 0, duration: 0.08, type: "sine", volume: 0.2 }
      ]
    },
    win: {
      notes: [
        { frequency: 523.25, offset: 0, duration: 0.16, type: "triangle", volume: 0.18 },
        { frequency: 659.25, offset: 0.09, duration: 0.16, type: "triangle", volume: 0.18 },
        { frequency: 783.99, offset: 0.18, duration: 0.22, type: "triangle", volume: 0.2 }
      ]
    },
    draw: {
      notes: [
        { frequency: 392, offset: 0, duration: 0.14, type: "sine", volume: 0.16 },
        { frequency: 293.66, offset: 0.12, duration: 0.2, type: "sine", volume: 0.16 }
      ]
    }
  };

  function createSoundEngine(host) {
    var globalObject = host || (typeof window !== "undefined" ? window : null);
    var audioContext = null;
    var masterGain = null;
    var muted = false;
    var unavailable = false;
    var scheduledUntil = 0;
    var pendingMoveOscillators = [];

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
        return Math.max(length, note.offset + note.duration + 0.02);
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

    function scheduleNote(context, note, start) {
      var oscillator = context.createOscillator();
      var noteGain = context.createGain();
      var frequency = oscillator.frequency;
      var end = start + note.duration + 0.02;

      oscillator.type = note.type;
      if (typeof frequency.setValueAtTime === "function") {
        frequency.setValueAtTime(note.frequency, start);
      } else {
        frequency.value = note.frequency;
      }

      noteGain.gain.setValueAtTime(0.0001, start);
      noteGain.gain.linearRampToValueAtTime(note.volume, start + 0.012);
      noteGain.gain.exponentialRampToValueAtTime(0.0001, start + note.duration);
      oscillator.connect(noteGain);
      noteGain.connect(masterGain);
      oscillator.start(start);
      oscillator.stop(end);
      return { oscillator: oscillator, end: end };
    }

    function discardPendingMoveCues(now) {
      pendingMoveOscillators.forEach(function (entry) {
        try {
          entry.oscillator.stop(now);
        } catch (error) {
          reportAudioFailure("could not cancel a queued audio cue", error);
        }
      });
      pendingMoveOscillators = [];
    }

    function prunePendingMoveCues(now) {
      pendingMoveOscillators = pendingMoveOscillators.filter(function (entry) {
        return entry.end > now;
      });
    }

    function scheduleCue(context, cue, priority) {
      var earliestStart = context.currentTime + 0.01;
      prunePendingMoveCues(context.currentTime);
      var start = Math.max(earliestStart, scheduledUntil);
      if (start - earliestStart > MAX_QUEUE_DELAY) {
        if (!priority) {
          return false;
        }
        discardPendingMoveCues(context.currentTime);
        start = earliestStart;
      }
      var scheduled = cue.notes.map(function (note) {
        return scheduleNote(context, note, start + note.offset);
      });
      if (!priority) {
        scheduled.forEach(function (entry) {
          pendingMoveOscillators.push(entry);
        });
      }
      scheduledUntil = start + cueLength(cue);
      return true;
    }

    function play(name) {
      var cue = CUES[name];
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
          return scheduleCue(context, cue, PRIORITY_CUES[name] === true);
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

    return {
      play: play,
      setMuted: setMuted,
      isMuted: isMuted
    };
  }

  return { createSoundEngine: createSoundEngine };
});
