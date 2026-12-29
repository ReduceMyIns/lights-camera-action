// Built-in sound effects and music loops, made from math so the app needs no sound files.
// The voices here imitate real instruments (plucked string, electric piano, marimba, piano, pad,
// strings, brass, soft drums) so things sound warm instead of like an old video game.
(function () {
  'use strict';
  var SR = 44100;
  var TAU = Math.PI * 2;

  function buf(sec) { return new Float32Array(Math.floor(sec * SR)); }
  function env(t, a, d) { return t < a ? t / a : Math.exp(-(t - a) / d); }
  function osc(type, ph) {
    var x = ph % 1;
    if (type === 'sq') return x < 0.5 ? 0.6 : -0.6;
    if (type === 'saw') return 2 * x - 1;
    if (type === 'tri') return 4 * Math.abs(x - 0.5) - 1;
    return Math.sin(TAU * x);
  }
  // Seeded noise so a sound is the same every time.
  function rng(seed) { var s = seed || 1; return function () { s = (s * 16807) % 2147483647; return s / 1073741823.5 - 1; }; }

  // Sweep: frequency slides from f0 to f1.
  function sweep(sec, f0, f1, type, a, d, vol) {
    var b = buf(sec), ph = 0, f = f0, ratio = Math.pow(f1 / f0, 1 / Math.max(1, b.length));
    for (var i = 0; i < b.length; i++) {
      ph += f / SR; f *= ratio;
      b[i] = osc(type, ph) * env(i / SR, a, d) * vol;
    }
    return b;
  }
  function noise(sec, a, d, vol, lp, seed) {
    var b = buf(sec), r = rng(seed), y = 0;
    for (var i = 0; i < b.length; i++) {
      var t = i / SR;
      y += (r() - y) * lp;
      b[i] = y * env(t, a, d) * vol;
    }
    return b;
  }
  function mixInto(dst, src, atSec, gain) {
    var o = Math.floor(atSec * SR), g = gain == null ? 1 : gain;
    for (var i = 0; i < src.length && o + i < dst.length; i++) dst[o + i] += src[i] * g;
  }
  function midi(n) { return 440 * Math.pow(2, (n - 69) / 12); }
  function lpf(b, k) { var y = 0; for (var i = 0; i < b.length; i++) { y += (b[i] - y) * k; b[i] = y; } return b; }
  function fadeIn(b, sec) { var n = Math.min(b.length, Math.floor(sec * SR)); for (var i = 0; i < n; i++) b[i] *= i / n; return b; }
  function fadeOut(b, sec) { var n = Math.min(b.length, Math.floor(sec * SR)), L = b.length; for (var i = 0; i < n; i++) b[L - 1 - i] *= i / n; return b; }

  // ---------- instrument voices ----------
  // Sum of sine partials [ratio, amp, decaySec (0 = no decay), phase]. Each partial is a two-multiply
  // resonator, so there is no Math.sin or Math.exp inside the sample loop.
  function additive(freq, sec, vol, parts) {
    var b = buf(sec), n = b.length;
    for (var p = 0; p < parts.length; p++) {
      var f = freq * parts[p][0];
      if (f > SR * 0.42) continue;
      var w = TAU * f / SR, tau = parts[p][2], ph = parts[p][3] || 0, A = parts[p][1] * vol;
      var r = tau ? Math.exp(-1 / (tau * SR)) : 1;
      var k = 2 * r * Math.cos(w), r2 = r * r;
      var y2 = A * Math.sin(ph - w) / r, y1 = A * Math.sin(ph), y;
      for (var i = 0; i < n; i++) { b[i] += y1; y = k * y1 - r2 * y2; y2 = y1; y1 = y; }
    }
    return b;
  }
  // Plucked string (Karplus-Strong) with a tuning allpass so high notes stay in tune.
  function pluck(freq, sec, vol, d, bright) {
    var b = buf(sec), n = b.length, i;
    var s = 0.5 - (freq - 250) / 2500; s = s < 0.2 ? 0.2 : s > 0.5 ? 0.5 : s;
    var D = SR / freq - s, L = Math.floor(D), fr = D - L;
    if (fr < 0.15) { L -= 1; fr += 1; }
    if (L < 2) return additive(freq, sec, vol, [[1, 1, d]]);
    var C = (1 - fr) / (1 + fr);
    var line = new Float64Array(L), r = rng(1 + Math.round(freq * 7) % 9973), y = 0, mean = 0, pk = 1e-9;
    for (i = 0; i < L; i++) { y += (r() - y) * bright; line[i] = y; mean += y; }
    mean /= L;
    for (i = 0; i < L; i++) { line[i] -= mean; if (Math.abs(line[i]) > pk) pk = Math.abs(line[i]); }
    for (i = 0; i < L; i++) line[i] /= pk;
    var rho = Math.exp(-1 / (freq * d));
    var p = 0, xp = 0, lpP = 0, apP = 0, an = SR * 0.0015, x, lp, ap;
    for (i = 0; i < n; i++) {
      x = line[p];
      lp = (1 - s) * x + s * xp;
      ap = C * lp + lpP - C * apP;
      xp = x; lpP = lp; apP = ap;
      line[p] = ap * rho;
      b[i] = x * vol * (i < an ? i / an : 1);
      if (++p === L) p = 0;
    }
    return b;
  }
  // Warm overdriven guitar: a plucked string pushed through a soft clipper and a lowpass.
  function gtr(freq, sec, vol, d) {
    var b = pluck(freq, sec, 1, d * 1.6, 0.6), y = 0;
    for (var i = 0; i < b.length; i++) { y += (Math.tanh(b[i] * 3) - y) * 0.28; b[i] = y * vol * 0.7; }
    return b;
  }
  // Soft electric piano: 2-operator FM whose brightness fades after the attack.
  function epiano(freq, sec, vol, a, d) {
    var b = buf(sec), n = b.length, w = TAU * freq / SR;
    var I0 = 1.4 * Math.min(1, Math.sqrt(330 / freq)), ei = 1, gi = Math.exp(-1 / (0.15 * SR));
    var ea = vol, ga = Math.exp(-1 / (d * SR)), an = Math.max(1, a * SR);
    for (var i = 0; i < n; i++) {
      var ph = w * i;
      b[i] = Math.sin(ph + (I0 * ei + 0.12) * Math.sin(ph)) * ea * (i < an ? i / an : 1);
      ei *= gi; ea *= ga;
    }
    return b;
  }
  // Detuned saws through a two-pole lowpass. Used for strings (slow attack) and brass (filter opens with the attack).
  function sawVoice(freq, sec, vol, dets, fc, a, rel, d, brassy) {
    var b = buf(sec), n = b.length, k = 1 - Math.exp(-TAU * Math.min(fc, 7000) / SR);
    var ph = [0.13, 0.52, 0.81], inc = [], j, y1 = 0, y2 = 0, m = dets.length;
    for (j = 0; j < m; j++) inc.push(freq * dets[j] / SR);
    var an = Math.max(1, a * SR), rn = Math.max(1, rel * SR), e2 = 1, g2 = d ? Math.exp(-1 / (d * SR)) : 1;
    for (var i = 0; i < n; i++) {
      var s = 0;
      for (j = 0; j < m; j++) { ph[j] += inc[j]; if (ph[j] >= 1) ph[j] -= 1; s += 2 * ph[j] - 1; }
      var e = i < an ? i / an : 1, kk = brassy ? k * (0.2 + 0.8 * e * (0.5 + 0.5 * e2)) : k;
      y1 += (s - y1) * kk; y2 += (y1 - y2) * kk;
      if (brassy) e *= 0.65 + 0.35 * e2;
      if (n - i < rn) e *= (n - i) / rn;
      b[i] = y2 * e * vol / m;
      e2 *= g2;
    }
    return b;
  }
  function smoothEnv(b, a, rel) {
    var n = b.length, an = Math.min(n, Math.floor(a * SR)), rn = Math.min(n, Math.floor(rel * SR)), i;
    for (i = 0; i < an; i++) b[i] *= 0.5 - 0.5 * Math.cos(Math.PI * i / an);
    for (i = 0; i < rn; i++) b[n - 1 - i] *= 0.5 - 0.5 * Math.cos(Math.PI * i / rn);
    return b;
  }
  var ADD = {
    marimba: function (d) { return [[1, 1, d], [3.93, 0.28, d * 0.18], [9.6, 0.07, d * 0.06]]; },
    vibes: function (d) { return [[1, 1, d], [4, 0.18, d * 0.4], [10, 0.04, d * 0.1]]; },
    mbox: function (d) { return [[1, 1, d], [2, 0.1, d * 0.5], [3, 0.2, d * 0.3], [6.27, 0.12, d * 0.08]]; },
    bell: function (d) { return [[0.5, 0.25, d * 1.3], [1, 1, d], [2, 0.45, d * 0.8], [2.76, 0.28, d * 0.5], [5.4, 0.14, d * 0.25], [8.9, 0.05, d * 0.12]]; },
    kalimba: function (d) { return [[1, 1, d], [2, 0.08, d * 0.5], [5.4, 0.2, d * 0.1], [8.3, 0.06, d * 0.05]]; },
    piano: function (d, f) {
      var q = f > 440 ? Math.sqrt(440 / f) : 1, B = 0.0004, a = [[1.0015, 0.45, d * q], [1, 0.25, d * q * 3]];
      [1, 0.45, 0.22, 0.12, 0.06, 0.03].forEach(function (amp, h) { var m = h + 1; a.push([m * Math.sqrt(1 + B * m * m), amp * 0.6, d * q / (1 + h * 0.45)]); });
      return a;
    }
  };
  var ADD_DECAY = { marimba: 0.25, vibes: 1, mbox: 0.7, bell: 1, kalimba: 0.45, piano: 0.8 };

  // One note. type is a plain wave ('sin', 'tri', 'sq', 'saw') or an instrument:
  // 'pluck', 'harp', 'gtr', 'epiano', 'marimba', 'vibes', 'mbox', 'bell', 'kalimba', 'piano',
  // 'bass', 'pad', 'strings', 'brass', 'softsq'.
  function note(freq, sec, type, vol, a, d, o) {
    var b, i, n, t, y1, y2, k, ph;
    o = o || {};
    if (ADD[type]) { b = fadeIn(additive(freq, sec, vol, ADD[type](d || ADD_DECAY[type], freq)), a || 0.0015); return fadeOut(b, 0.02); }
    switch (type) {
      case 'pluck': return fadeOut(pluck(freq, sec, vol, d || 0.6, 0.5), 0.02);
      case 'harp': return fadeOut(pluck(freq, sec, vol, d || 1, 0.22), 0.02);
      case 'gtr': return fadeOut(gtr(freq, sec, vol, d || 0.4), 0.02);
      case 'epiano': return fadeOut(epiano(freq, sec, vol, a || 0.004, d || 0.6), 0.02);
      case 'pad':
        b = additive(freq, sec, vol * 0.4, [[0.996, 1, 0, 0.3], [1, 1, 0, 1.7], [1.004, 1, 0, 3.9], [2.001, 0.22, 0, 0.9], [3, 0.06, 0, 2.2]]);
        t = Math.min(0.3, sec * 0.35);
        return smoothEnv(b, a || t, o.rel || t);
      case 'strings':
        t = Math.min(0.3, sec * 0.35);
        return sawVoice(freq, sec, vol, [0.994, 1, 1.007], freq * 5 + 300, a || t, o.rel || t, 0, false);
      case 'brass':
        return sawVoice(freq, sec, vol * 1.6, [1, 1.003], freq * 5 + 500, a || 0.035, Math.min(0.04, sec * 0.3), d || 0.3, true);
      case 'bass':
        b = additive(freq, sec, vol, [[1, 1, 0], [2, 0.22, 0], [3, 0.05, 0]]);
        n = b.length; var sus = o.sus == null ? 0.5 : o.sus, e = 1, g = Math.exp(-1 / ((d || 0.4) * SR)), an = Math.max(1, (a || 0.012) * SR);
        for (i = 0; i < n; i++) { b[i] *= (sus + (1 - sus) * e) * (i < an ? i / an : 1); e *= g; }
        return fadeOut(b, Math.min(0.05, sec * 0.3));
      case 'softsq':
        b = buf(sec); n = b.length; k = 1 - Math.exp(-TAU * Math.min(freq * 3 + 500, 6000) / SR); y1 = 0; y2 = 0; ph = 0;
        for (i = 0; i < n; i++) {
          ph += freq / SR; if (ph >= 1) ph -= 1;
          y1 += ((ph < 0.5 ? 0.6 : -0.6) - y1) * k; y2 += (y1 - y2) * k;
          b[i] = y2 * env(i / SR, a || 0.005, d || 0.25) * vol;
        }
        return fadeOut(b, 0.02);
    }
    b = buf(sec); ph = 0;
    for (i = 0; i < b.length; i++) {
      t = i / SR;
      ph += freq / SR;
      var tail = Math.min(1, (sec - t) / 0.02);
      b[i] = osc(type, ph) * env(t, a || 0.005, d || 0.25) * vol * tail;
    }
    return b;
  }

  // ---------- soft drums ----------
  function bandNoise(sec, a, d, vol, kLo, kHi, seed) {
    var b = buf(sec), r = rng(seed), lo = 0, hi = 0, e = vol, g = Math.exp(-1 / (d * SR)), an = Math.max(1, a * SR);
    for (var i = 0; i < b.length; i++) {
      var x = r();
      hi += (x - hi) * kHi; lo += (hi - lo) * kLo;
      b[i] = (hi - lo) * (i < an ? (0.5 - 0.5 * Math.cos(Math.PI * i / an)) : e);
      if (i < an) b[i] *= vol; else e *= g;
    }
    return fadeOut(b, 0.005);
  }
  function thump(sec, f0, f1, glide, d, vol) {
    var b = buf(sec), ph = 0, e = 1, g = Math.exp(-1 / (d * SR)), fe = 1, fg = Math.exp(-1 / (glide * SR)), an = 0.005 * SR;
    for (var i = 0; i < b.length; i++) {
      ph += TAU * (f1 + (f0 - f1) * fe) / SR;
      b[i] = Math.sin(ph) * e * vol * (i < an ? i / an : 1);
      e *= g; fe *= fg;
    }
    return fadeOut(b, 0.01);
  }
  var DRUMS = {
    kick: function (v) { return thump(0.3, 105, 44, 0.035, 0.1, v * 0.75); },
    tom: function (v) { return thump(0.45, 130, 72, 0.06, 0.16, v); },
    shaker: function (v) { return bandNoise(0.075, 0.007, 0.016, v * 0.7, 0.25, 0.6, 51); },
    hat: function (v) { return bandNoise(0.075, 0.007, 0.016, v * 0.7, 0.25, 0.6, 51); },
    brush: function (v) { return bandNoise(0.16, 0.012, 0.04, v, 0.08, 0.45, 53); },
    snare: function (v) { var b = bandNoise(0.2, 0.002, 0.05, v, 0.06, 0.5, 55); mixInto(b, thump(0.12, 210, 170, 0.02, 0.035, v * 0.5), 0); return b; },
    clap: function (v) { var b = buf(0.25); [0, 0.011, 0.023].forEach(function (o, j) { mixInto(b, bandNoise(0.2, 0.001, j === 2 ? 0.05 : 0.012, v, 0.1, 0.4, 57 + j), o); }); return b; },
    wood: function (v) { return fadeOut(additive(820, 0.09, v, [[1, 1, 0.02], [2.7, 0.35, 0.01]]), 0.01); }
  };

  // ---------- room sound ----------
  // Four feedback combs and two allpasses. With wrap, the tail that runs past the end is folded
  // back onto the start, so a music loop repeats with no click.
  function reverb(src, nOut, wrap, fb, damp) {
    var cd = [1557, 1617, 1491, 1422], cb = [], ci = [0, 0, 0, 0], cl = [0, 0, 0, 0], j;
    for (j = 0; j < 4; j++) cb.push(new Float32Array(cd[j]));
    var a1 = new Float32Array(556), a2 = new Float32Array(225), i1 = 0, i2 = 0;
    var N = src.length, wet = new Float32Array(nOut), d1 = 1 - damp;
    for (var k = wrap ? -Math.min(N, 3 * SR) : 0; k < nOut; k++) {
      var idx = k < 0 ? k + N : k, x = idx < N ? src[idx] : 0, s = 0, v, o;
      for (j = 0; j < 4; j++) {
        var bf = cb[j], p = ci[j], y = bf[p];
        s += y; cl[j] = y * d1 + cl[j] * damp + 1e-20; bf[p] = x + cl[j] * fb;
        ci[j] = p + 1 === cd[j] ? 0 : p + 1;
      }
      v = a1[i1]; o = v - s; a1[i1] = s + v * 0.5; if (++i1 === 556) i1 = 0; s = o;
      v = a2[i2]; o = v - s; a2[i2] = s + v * 0.5; if (++i2 === 225) i2 = 0;
      if (k >= 0) wet[k] = o * 0.25;
    }
    return wet;
  }
  // Adds a room tail to a sound effect. wet is how loud the room is next to the sound.
  function verb(b, tailSec, wet, fb) {
    var out = new Float32Array(b.length + Math.floor(tailSec * SR)), w = reverb(b, out.length, false, fb || 0.8, 0.35);
    out.set(b);
    for (var i = 0; i < out.length; i++) out[i] += w[i] * wet * 0.35;
    return fadeOut(out, Math.min(0.2, tailSec));
  }

  var SFX = {
    'Pop': function () { return sweep(0.12, 900, 200, 'sin', 0.002, 0.03, 0.9); },
    'Boing': function () {
      var b = buf(0.7), ph = 0;
      for (var i = 0; i < b.length; i++) {
        var t = i / SR;
        var f = 180 + 120 * Math.sin(TAU * 9 * t) * Math.exp(-t * 3) + 200 * t;
        ph += f / SR;
        b[i] = osc('tri', ph) * env(t, 0.005, 0.25) * 0.9;
      }
      return lpf(b, 0.4);
    },
    'Whoosh': function () {
      var b = buf(0.8), r = rng(7), y = 0;
      for (var i = 0; i < b.length; i++) {
        var t = i / SR, k = t / 0.8;
        var lp = 0.02 + 0.5 * Math.sin(Math.PI * k);
        y += (r() - y) * lp;
        b[i] = y * Math.sin(Math.PI * k) * 0.9;
      }
      return b;
    },
    'Laser': function () { return lpf(sweep(0.35, 1800, 180, 'saw', 0.002, 0.15, 0.6), 0.3); },
    'Ding': function () { return note(1318.5, 1.4, 'bell', 0.6, 0.002, 0.5); },
    'Drum': function () {
      var b = buf(0.4);
      mixInto(b, sweep(0.4, 160, 45, 'sin', 0.002, 0.12, 0.75), 0);
      mixInto(b, noise(0.08, 0.001, 0.02, 0.3, 0.6, 3), 0);
      return b;
    },
    'Clap': function () {
      var b = buf(0.4);
      [0, 0.012, 0.025].forEach(function (o, j) { mixInto(b, bandNoise(0.3, 0.001, j === 2 ? 0.06 : 0.015, 0.9, 0.08, 0.5, 11 + j), o); });
      return b;
    },
    'Ta-da': function () {
      var b = buf(1.4);
      [[60, 0], [64, 0.12], [67, 0.24]].forEach(function (n) { mixInto(b, note(midi(n[0]), 0.16, 'brass', 0.3, 0.02), n[1]); });
      [60, 72, 76, 79].forEach(function (n) { mixInto(b, note(midi(n), 1.0, 'brass', 0.2, 0.03, 0.5), 0.38); });
      mixInto(b, bandNoise(1.0, 0.002, 0.3, 0.12, 0.3, 0.9, 43), 0.38);
      return verb(b, 0.6, 0.5);
    },
    'Uh-oh': function () {
      var b = buf(1.5);
      [[58, 0], [57, 0.35], [56, 0.7]].forEach(function (n) { mixInto(b, note(midi(n[0]), 0.33, 'brass', 0.3, 0.04, 0.4), n[1]); });
      mixInto(b, lpf(sweep(0.45, midi(55), midi(52), 'saw', 0.04, 0.5, 0.45), 0.12), 1.05);
      return b;
    },
    'Zap': function () {
      var b = buf(0.3), r = rng(5), ph = 0;
      for (var i = 0; i < b.length; i++) {
        var t = i / SR;
        ph += (600 + 500 * r()) / SR;
        b[i] = osc('sq', ph) * env(t, 0.002, 0.08) * 0.7;
      }
      return lpf(b, 0.35);
    },
    'Splash': function () { return noise(0.9, 0.01, 0.25, 0.9, 0.25, 21); },
    'Step': function () { return noise(0.12, 0.001, 0.025, 0.9, 0.12, 31); },
    'Spooky': function () {
      var b = buf(2.2), ph = 0;
      for (var i = 0; i < b.length; i++) {
        var t = i / SR;
        var f = 420 + 60 * Math.sin(TAU * 5 * t) - 80 * t;
        ph += f / SR;
        b[i] = osc('sin', ph) * Math.sin(Math.PI * t / 2.2) * 0.5;
      }
      return verb(b, 0.8, 0.6);
    },
    'Twinkle': function () {
      var b = buf(1.5);
      [84, 88, 91, 96, 91, 96].forEach(function (n, j) { mixInto(b, note(midi(n), 0.9, 'mbox', 0.35, 0.002, 0.3), j * 0.1); });
      return verb(b, 0.5, 0.5);
    },
    'Beep': function () { return note(880, 0.2, 'softsq', 0.5, 0.004, 1); },
    'Crash': function () {
      var b = buf(1.2);
      mixInto(b, noise(1.2, 0.002, 0.3, 0.55, 0.9, 41), 0);
      mixInto(b, sweep(0.5, 120, 40, 'sin', 0.002, 0.2, 0.44), 0);
      return b;
    }
  };


  // ---------- more sound effects ----------
  function seqNotes(list, step, type, vol, len, decay) {
    var b = buf(list.length * step + (len || step) + 0.3);
    list.forEach(function (n, i) { if (n != null) mixInto(b, note(midi(n), len || step, type, vol, 0.004, decay || 0.15), i * step); });
    return b;
  }
  function repeat(src, times, gap) { var b = buf(times * gap + src.length / SR); for (var i = 0; i < times; i++) mixInto(b, src, i * gap); return b; }
  function am(b, hz, depth) { for (var i = 0; i < b.length; i++) b[i] *= 1 - depth * (0.5 + 0.5 * Math.sin(TAU * hz * i / SR)); return b; }
  function custom(sec, fn) { var b = buf(sec), ph = 0; for (var i = 0; i < b.length; i++) { var t = i / SR; var r = fn(t, ph); ph += r[0] / SR; b[i] = r[1]; } return b; }
  function mix(sec, parts) { var b = buf(sec); parts.forEach(function (p) { mixInto(b, p[0], p[1] || 0, p[2]); }); return b; }

  // Game sounds stay playful, but rounded off so they are not harsh.
  SFX['Coin'] = function () { return mix(0.75, [[seqNotes([83, 88], 0.08, 'softsq', 0.3, 0.35, 0.15)], [seqNotes([83, 88], 0.08, 'mbox', 0.3, 0.35, 0.2)]]); };
  SFX['Power up'] = function () { return seqNotes([60, 64, 67, 72, 76, 79, 84], 0.07, 'softsq', 0.4, 0.12); };
  SFX['Jump'] = function () { return lpf(sweep(0.25, 300, 900, 'sq', 0.004, 0.2, 0.45), 0.3); };
  SFX['Level up'] = function () { return seqNotes([72, 76, 79, 84, null, 79, 84], 0.11, 'epiano', 0.5, 0.4, 0.3); };
  SFX['Game over'] = function () { return seqNotes([67, 64, 60, 55, 48], 0.22, 'softsq', 0.4, 0.3, 0.25); };
  SFX['Explosion'] = function () { return mix(1.5, [[noise(1.5, 0.005, 0.45, 0.9, 0.08, 61)], [sweep(0.8, 110, 30, 'sin', 0.002, 0.3, 0.5)]]); };
  SFX['Warp'] = function () { return lpf(sweep(0.9, 200, 2400, 'saw', 0.3, 0.3, 0.4), 0.3); };
  SFX['Hit'] = function () { return mix(0.2, [[noise(0.15, 0.001, 0.03, 0.8, 0.5, 71)], [lpf(sweep(0.15, 400, 100, 'sq', 0.001, 0.04, 0.4), 0.3)]]); };
  SFX['Correct'] = function () { return seqNotes([76, 84], 0.12, 'bell', 0.45, 0.8, 0.35); };
  SFX['Buzzer'] = function () { return lpf(note(120, 0.6, 'saw', 0.7, 0.01, 5), 0.15); };
  SFX['Slide up'] = function () { return sweep(0.6, 250, 1500, 'sin', 0.02, 1, 0.5); };
  SFX['Slide down'] = function () { return sweep(0.7, 1500, 200, 'sin', 0.02, 1, 0.5); };
  SFX['Spring'] = function () { return lpf(custom(0.6, function (t, ph) { return [520 + 320 * Math.sin(TAU * 14 * t) * Math.exp(-t * 4), osc('tri', ph) * env(t, 0.004, 0.2) * 0.8]; }), 0.5); };
  SFX['Bonk'] = function () { return mix(0.25, [[sweep(0.18, 520, 260, 'sin', 0.001, 0.05, 0.9)], [note(1040, 0.08, 'marimba', 0.3, 0.001, 0.03)]]); };
  SFX['Slip'] = function () { return mix(0.75, [[sweep(0.35, 400, 1800, 'sin', 0.01, 0.5, 0.5)], [SFX['Bonk'](), 0.42]]); };
  SFX['Raspberry'] = function () { return lpf(custom(0.7, function (t, ph) { var gate = Math.sin(TAU * (30 - 8 * t) * t) > 0 ? 1 : 0.15; return [95 - 25 * t, osc('saw', ph) * gate * env(t, 0.01, 0.4) * 0.8]; }), 0.3); };
  SFX['Squeak'] = function () { return repeat(sweep(0.12, 1400, 2400, 'sin', 0.01, 0.1, 0.5), 2, 0.17); };
  SFX['Tiptoe'] = function () { return seqNotes([72, 74, 76, 77, 79, 81, 83, 84], 0.13, 'pluck', 0.7, 0.3, 0.12); };
  SFX['Run away'] = function () { var b = buf(1.4), s = SFX['Step'](), t = 0, g = 0.16; for (var i = 0; i < 14; i++) { mixInto(b, s, t, 1 - i * 0.05); t += g; g *= 0.92; } return b; };
  SFX['Swish'] = function () { var b = buf(0.3), r = rng(8), y = 0; for (var i = 0; i < b.length; i++) { var k = i / b.length; y += (r() - y) * (0.1 + 0.6 * k); b[i] = y * Math.sin(Math.PI * k) * 0.9; } return b; };
  SFX['Magic wand'] = function () { return verb(seqNotes([84, 88, 91, 96, 100, 103, 108], 0.05, 'mbox', 0.3, 0.7, 0.35), 0.5, 0.6); };
  SFX['Poof'] = function () { return noise(0.5, 0.02, 0.12, 0.8, 0.15, 81); };
  SFX['Thunder'] = function () { return am(noise(3, 0.02, 0.9, 3, 0.03, 91), 7, 0.5); };
  SFX['Wind'] = function () { var b = buf(3), r = rng(9), y = 0; for (var i = 0; i < b.length; i++) { var t = i / SR; y += (r() - y) * (0.03 + 0.05 * (1 + Math.sin(TAU * 0.6 * t))); b[i] = y * Math.sin(Math.PI * t / 3) * 2; } return b; };
  SFX['Rain'] = function () { var b = noise(4, 0.4, 9, 0.5, 0.8, 101); for (var i = 0; i < SR; i++) b[b.length - 1 - i] *= i / SR; return b; };
  SFX['Heartbeat'] = function () { var k = sweep(0.2, 90, 45, 'sin', 0.004, 0.07, 0.9); return repeat(mix(0.5, [[k], [k, 0.2, 0.7]]), 4, 0.85); };
  SFX['UFO'] = function () { return custom(2, function (t, ph) { return [600 + 400 * Math.sin(TAU * 6 * t), osc('sin', ph) * Math.sin(Math.PI * t / 2) * 0.5]; }); };
  SFX['Robot'] = function () { return seqNotes([50, 62, 55, 67, 52, 64, 58, 70], 0.09, 'softsq', 0.45, 0.08, 1); };
  SFX['Dun dun dun'] = function () {
    var b = buf(2.6);
    [[50, 0, 0.45], [46, 0.5, 0.45], [43, 1.0, 1.5]].forEach(function (h) {
      mixInto(b, note(midi(h[0]), h[2], 'brass', 0.3, 0.03, 0.6), h[1]);
      mixInto(b, note(midi(h[0] - 12), h[2], 'strings', 0.4, 0.03), h[1]);
      mixInto(b, DRUMS.tom(0.5), h[1]);
    });
    mixInto(b, note(midi(31), 1.5, 'bass', 0.45, 0.02, 0.9), 1.0);
    return verb(b, 0.8, 0.6);
  };
  SFX['Cymbal'] = function () { return bandNoise(1.5, 0.002, 0.45, 0.8, 0.35, 0.95, 111); };
  SFX['Ba-dum-tss'] = function () { return mix(2, [[SFX['Drum']()], [SFX['Drum'](), 0.18], [SFX['Cymbal'](), 0.42]]); };
  SFX['Drum roll'] = function () { var b = buf(3.2), t = 0, i = 0; while (t < 1.7) { mixInto(b, noise(0.05, 0.001, 0.012, 0.3 + 0.3 * t / 1.7, 0.7, 120 + i), t); t += 0.045; i++; } mixInto(b, SFX['Crash'](), 1.72); return b; };
  SFX['Applause'] = function () { var b = buf(3.5), r = rng(17); for (var i = 0; i < 260; i++) { var t = (r() + 1) / 2 * 3.2; var g = Math.sin(Math.PI * t / 3.3); mixInto(b, noise(0.05, 0.001, 0.012, 0.25, 0.5 + 0.2 * r(), 200 + i), t, g); } return b; };
  SFX['Fanfare'] = function () { return verb(seqNotes([67, 67, 67, 72, null, 76, null, 72, 76, 79], 0.13, 'brass', 0.3, 0.3, 0.25), 0.5, 0.5); };
  SFX['Doorbell'] = function () { return mix(2.2, [[note(659.3, 1.2, 'bell', 0.45, 0.003, 0.5)], [note(523.3, 1.7, 'bell', 0.45, 0.003, 0.6), 0.45]]); };
  SFX['Knock'] = function () { return repeat(mix(0.12, [[sweep(0.1, 240, 110, 'sin', 0.001, 0.025, 0.9)], [bandNoise(0.03, 0.001, 0.006, 0.5, 0.1, 0.5, 141)]]), 3, 0.18); };
  SFX['Phone ring'] = function () { var ring = am(mix(0.9, [[note(1400, 0.9, 'sin', 0.25, 0.005, 9)], [note(2000, 0.9, 'sin', 0.2, 0.005, 9)]]), 22, 1); return repeat(ring, 2, 1.3); };
  SFX['Alarm clock'] = function () { var b = buf(1.6); for (var i = 0; i < 24; i++) mixInto(b, note(i % 2 ? 2250 : 1800, 0.25, 'bell', 0.3, 0.001, 0.08), i * 0.055); return b; };
  SFX['Tick tock'] = function () { var b = buf(4); for (var i = 0; i < 8; i++) mixInto(b, note(i % 2 ? 1400 : 1900, 0.03, 'sin', 0.6, 0.001, 0.01), i * 0.5); return b; };
  SFX['Camera click'] = function () { return mix(0.2, [[noise(0.03, 0.001, 0.008, 0.8, 0.9, 131)], [noise(0.04, 0.001, 0.01, 0.6, 0.6, 132), 0.09]]); };
  SFX['Car horn'] = function () { var h = function (s) { return mix(s, [[note(349.2, s, 'brass', 0.3, 0.012, 9)], [note(440, s, 'brass', 0.3, 0.012, 9)]]); }; return mix(1.2, [[h(0.2)], [h(0.7), 0.3]]); };
  SFX['Siren'] = function () { return lpf(custom(3, function (t, ph) { return [650 + 250 * Math.sin(TAU * 0.7 * t), osc('sq', ph) * Math.min(1, t * 5, (3 - t) * 5) * 0.5]; }), 0.2); };
  SFX['Whistle'] = function () { return am(note(2700, 0.7, 'sin', 0.5, 0.01, 9), 38, 0.6); };
  SFX['Bubbles'] = function () { var b = buf(1.6), r = rng(23); for (var i = 0; i < 9; i++) { var f = 500 + 400 * (r() + 1); mixInto(b, sweep(0.08, f, f * 2, 'sin', 0.004, 0.05, 0.5), i * 0.16 + 0.04 * r() + 0.05); } return b; };
  SFX['Drip'] = function () { return sweep(0.09, 1800, 900, 'sin', 0.001, 0.03, 0.6); };
  SFX['Bird'] = function () { var c = custom(0.12, function (t, ph) { return [3000 + 900 * Math.sin(TAU * 30 * t) + 4000 * t, osc('sin', ph) * Math.sin(Math.PI * t / 0.12) * 0.5]; }); return mix(1.1, [[c], [c, 0.18], [c, 0.36], [c, 0.75], [c, 0.9]]); };
  SFX['Cricket'] = function () { return repeat(am(note(4200, 0.12, 'sin', 0.35, 0.01, 9), 45, 1), 4, 0.24); };
  SFX['Quack'] = function () { var q = am(sweep(0.2, 520, 380, 'saw', 0.01, 0.2, 0.5), 95, 0.8); return lpf(mix(0.6, [[q], [q, 0.28]]), 0.5); };
  SFX['Moo'] = function () { return lpf(custom(1.5, function (t, ph) { return [105 + 25 * Math.sin(Math.PI * t / 1.5), osc('saw', ph) * Math.sin(Math.PI * t / 1.5) * 0.8]; }), 0.09); };

  // ---------- music stings and natural sounds ----------
  function chordHit(notes, type, vol, sec, d, strum) { var b = buf(sec + notes.length * (strum || 0)); notes.forEach(function (n, j) { mixInto(b, note(midi(n), sec, type, vol, 0, d), j * (strum || 0)); }); return b; }
  SFX['Harp glide'] = function () {
    var ns = [], sc = [0, 2, 4, 7, 9], i;
    for (i = 0; i < 18; i++) ns.push(48 + 12 * Math.floor(i / 5) + sc[i % 5]);
    return verb(seqNotes(ns, 0.055, 'harp', 0.5, 1.4, 0.9), 0.9, 0.7);
  };
  SFX['Piano chord'] = function () { return verb(chordHit([48, 55, 60, 64, 67, 72], 'piano', 0.3, 2.4, 1.1, 0.008), 0.8, 0.5); };
  SFX['Sad piano'] = function () {
    var b = buf(4.2);
    [[69, 0], [64, 0.45], [60, 0.9], [57, 1.35]].forEach(function (n) { mixInto(b, note(midi(n[0]), 1.6, 'piano', 0.4, 0, 0.9), n[1]); });
    mixInto(b, chordHit([45, 52, 57, 60], 'piano', 0.3, 2.3, 1.2, 0.02), 1.85);
    return verb(b, 0.9, 0.7);
  };
  SFX['Suspense strings'] = function () {
    var b = buf(3.4);
    [38, 50, 57, 62, 65].forEach(function (n) { mixInto(b, note(midi(n), 3.4, 'strings', 0.3, 2.4, 0, { rel: 0.5 }), 0); });
    return verb(am(b, 9, 0.35), 0.9, 0.6);
  };
  SFX['Happy strum'] = function () { var c = chordHit([48, 55, 60, 64, 67, 72], 'pluck', 0.4, 1.8, 0.7, 0.022); return verb(mix(2.2, [[c], [chordHit([72, 67, 64, 60], 'pluck', 0.3, 1.6, 0.7, 0.018), 0.32]]), 0.6, 0.45); };
  SFX['Music box twinkle'] = function () { return verb(seqNotes([84, 84, 91, 91, 93, 93, 91], 0.22, 'mbox', 0.4, 1.0, 0.5), 0.6, 0.5); };
  SFX['Bell toll'] = function () {
    var one = additive(196, 3.4, 0.4, [[0.5, 0.6, 3], [1, 1, 2.2], [1.19, 0.6, 1.6], [1.5, 0.3, 1.2], [2, 0.6, 1.2], [2.51, 0.25, 0.8], [3.01, 0.2, 0.6], [4.1, 0.12, 0.4], [5.3, 0.06, 0.25]]);
    return verb(mix(5.2, [[fadeOut(fadeIn(one, 0.003), 0.3)], [one, 1.8, 0.9]]), 1, 0.5, 0.86);
  };
  SFX['Wind chimes'] = function () {
    var b = buf(3.6), r = rng(29), tones = [84, 86, 88, 91, 93, 96, 98], i;
    for (i = 0; i < 14; i++) {
      var at = (r() + 1) / 2 * 2.4 * (i / 14) + i * 0.09, n = tones[Math.floor((r() + 1) / 2 * 6.99)];
      mixInto(b, additive(midi(n), 1.2, 0.2 + 0.1 * r(), [[1, 1, 0.45], [2.76, 0.4, 0.2], [5.4, 0.15, 0.08]]), at);
    }
    return verb(b, 0.8, 0.5);
  };
  SFX['Kalimba'] = function () { return verb(seqNotes([72, 76, 79, 84, 79, 88, 84], 0.17, 'kalimba', 0.5, 0.9, 0.45), 0.5, 0.4); };
  SFX['Dramatic drum'] = function () {
    var hit = mix(1.2, [[thump(1.2, 100, 46, 0.05, 0.4, 0.9)], [lpf(noise(0.12, 0.002, 0.03, 1.5, 0.3, 151), 0.2)]]);
    return verb(mix(1.6, [[hit, 0, 0.6], [hit, 0.32]]), 1.4, 1.2, 0.86);
  };
  SFX['Gong'] = function () {
    var g = additive(82, 4.5, 0.3, [[1, 1, 2.6], [1.48, 0.7, 2.2], [2.02, 0.6, 1.9], [2.74, 0.5, 1.5], [3.37, 0.4, 1.2], [4.1, 0.35, 1], [5.43, 0.25, 0.7], [6.8, 0.18, 0.5], [8.9, 0.1, 0.3]]);
    return verb(fadeOut(fadeIn(g, 0.02), 0.5), 1, 0.6, 0.86);
  };
  SFX['Cat purr'] = function () {
    var b = buf(3), r = rng(37), y = 0, ph = 0;
    for (var i = 0; i < b.length; i++) {
      var t = i / SR, breath = Math.sin(Math.PI * t / 1.5), up = breath > 0;
      ph += (up ? 26 : 22) / SR; if (ph >= 1) ph -= 1;
      var pulse = Math.exp(-ph * 5);
      y += (r() - y) * 0.06;
      b[i] = (y * 2.2 + 0.35 * Math.sin(TAU * 2 * ph)) * pulse * (0.25 + 0.75 * Math.abs(breath)) * (up ? 1 : 0.7);
    }
    return fadeOut(fadeIn(lpf(b, 0.25), 0.1), 0.3);
  };

  var GROUPS = [
    ['Cartoon', ['Pop', 'Boing', 'Spring', 'Bonk', 'Slip', 'Slide up', 'Slide down', 'Raspberry', 'Squeak', 'Tiptoe', 'Run away', 'Step', 'Whoosh', 'Swish', 'Splash', 'Uh-oh', 'Ta-da']],
    ['Music stings', ['Harp glide', 'Happy strum', 'Piano chord', 'Sad piano', 'Suspense strings', 'Music box twinkle', 'Kalimba', 'Dramatic drum', 'Gong', 'Bell toll']],
    ['Game', ['Coin', 'Power up', 'Jump', 'Level up', 'Game over', 'Hit', 'Laser', 'Zap', 'Beep', 'Warp', 'Explosion', 'Crash', 'Correct', 'Buzzer']],
    ['Magic and spooky', ['Twinkle', 'Magic wand', 'Poof', 'Spooky', 'UFO', 'Robot', 'Dun dun dun', 'Thunder', 'Wind', 'Rain', 'Heartbeat']],
    ['Drums and cheers', ['Drum', 'Clap', 'Cymbal', 'Ba-dum-tss', 'Drum roll', 'Applause', 'Fanfare', 'Ding']],
    ['Things and animals', ['Doorbell', 'Knock', 'Phone ring', 'Alarm clock', 'Tick tock', 'Camera click', 'Car horn', 'Siren', 'Whistle', 'Wind chimes', 'Bubbles', 'Drip', 'Bird', 'Cricket', 'Quack', 'Moo', 'Cat purr']]
  ];

  // A tiny step sequencer. step = seconds per step; tracks hold [stepIndex, midiNote, lengthInSteps].
  // Track type is a drum ('kick', 'shaker', 'snare', 'brush', 'clap', 'tom', 'wood') or any note() voice.
  // Notes that ring past the end wrap round to the start, and so does the room echo, so loops repeat cleanly.
  var RING = { pluck: 1, harp: 1, gtr: 1, epiano: 1, marimba: 1, vibes: 1, mbox: 1, bell: 1, kalimba: 1, piano: 1 };
  function song(steps, step, tracks, opt) {
    opt = opt || {};
    var b = buf(steps * step), N = b.length, send = new Float32Array(N), i;
    tracks.forEach(function (tr) {
      var cache = {}, drum = DRUMS[tr.type], rv = tr.rev != null ? tr.rev : (drum ? 0.25 : tr.type === 'bass' ? 0.4 : 1);
      tr.notes.forEach(function (n) {
        var key = drum ? 'd' : n[1] + '|' + n[2], x = cache[key];
        if (!x) {
          if (drum) x = drum(tr.vol);
          else {
            var L = n[2] * step, d = tr.decay || 0.3, sec;
            if (RING[tr.type]) sec = Math.min(L + (tr.ring != null ? tr.ring : 3 * d), 3.5);
            else if (tr.type === 'pad' || tr.type === 'strings') sec = L + 0.3;
            else if (tr.type === 'bass') sec = L + 0.05;
            else sec = L * (tr.gate || 0.95);
            x = note(midi(n[1]), sec, tr.type, tr.vol, tr.attack, d, tr);
          }
          cache[key] = x;
        }
        var at = n[0] * step;
        if (opt.swing && Math.floor(n[0]) % 2 === 1) at += opt.swing * step;
        var o = Math.floor(at * SR) % N, g = n[3] == null ? 1 : n[3];
        for (var j = 0; j < x.length; j++) { var v = x[j] * g; b[o] += v; send[o] += v * rv; if (++o === N) o = 0; }
      });
    });
    if (opt.wave) { // slow sea swells that are silent at the loop point
      var r = rng(77), y = 0;
      for (i = 0; i < N; i++) { var e = Math.sin(Math.PI * 2 * i / N); e *= e; y += (r() - y) * (0.03 + 0.1 * e); var w = y * e * opt.wave; b[i] += w; send[i] += w * 0.3; }
    }
    // Soften clipping, then add the room.
    var wet = reverb(send, N, true, 0.8, 0.35), sd = 0, sw = 0;
    for (i = 0; i < N; i++) { b[i] = Math.tanh(b[i] * 1.2) * 0.8; sd += b[i] * b[i]; sw += wet[i] * wet[i]; }
    var g = sw > 0 ? (opt.wet || 0.2) * Math.sqrt(sd / sw) : 0;
    for (i = 0; i < N; i++) b[i] += wet[i] * g;
    return b;
  }
  function seq(list, len) { return list.map(function (n, i) { return n == null ? null : [i * (len || 1), n, len || 1]; }).filter(Boolean); }
  function every(n, steps, off) { var a = []; for (var i = off || 0; i < steps; i += n) a.push([i, 0, 1]); return a; }
  // Chords: one array of notes per slot of len steps. strum spreads the notes a little, like fingers on strings.
  function chords(list, len, strum) { var a = []; list.forEach(function (c, i) { if (c) c.forEach(function (n, j) { a.push([i * len + j * (strum || 0), n, len]); }); }); return a; }
  // Strummed rhythm: every bar plays its chord on each of the hit steps.
  function strums(list, barLen, hits, strum) { var a = []; list.forEach(function (c, i) { hits.forEach(function (h, q) { c.forEach(function (n, j) { a.push([i * barLen + h + (q % 2 ? c.length - 1 - j : j) * strum, n, 1, q % 2 ? 0.7 : 1]); }); }); }); return a; }

  var MUSIC = {
    'Happy day': function () {
      var mel = [72, 76, 79, 76, 72, 76, 79, 84, 77, 81, 84, 81, 79, 76, 74, 72, 72, 76, 79, 76, 72, 76, 79, 84, 86, 84, 81, 77, 79, 77, 74, 72];
      return song(32, 0.21, [
        { type: 'pluck', vol: 0.42, decay: 0.5, notes: seq(mel) },
        { type: 'marimba', vol: 0.16, decay: 0.2, notes: seq(mel) },
        { type: 'bass', vol: 0.3, decay: 0.5, notes: seq([48, 48, 53, 55, 48, 48, 53, 55], 4) },
        { type: 'pad', vol: 0.07, notes: chords([[60, 64, 67], [60, 64, 67], [60, 65, 69], [59, 62, 67], [60, 64, 67], [60, 64, 67], [60, 65, 69], [59, 62, 67]], 4) },
        { type: 'kick', vol: 0.4, notes: every(4, 32) },
        { type: 'shaker', vol: 0.16, notes: every(2, 32, 1) }
      ]);
    },
    'Adventure': function () {
      return song(32, 0.19, [
        { type: 'brass', vol: 0.2, decay: 0.25, attack: 0.02, notes: seq([57, null, 64, 62, 64, null, 69, null, 67, null, 64, 62, 60, 62, 64, null, 57, null, 64, 62, 64, null, 72, null, 71, null, 67, 64, 62, 64, 57, null]) },
        { type: 'bass', vol: 0.3, decay: 0.4, notes: seq([45, 45, 41, 41, 43, 43, 45, 45, 45, 45, 41, 41, 43, 43, 40, 40], 2) },
        { type: 'strings', vol: 0.09, notes: chords([[57, 60, 64], [57, 60, 65], [55, 59, 62], [57, 60, 64], [57, 60, 64], [57, 60, 65], [55, 59, 62], [55, 59, 64]], 4) },
        { type: 'kick', vol: 0.42, notes: every(4, 32).concat(every(8, 32, 6)) },
        { type: 'shaker', vol: 0.13, notes: every(1, 32) }
      ]);
    },
    'Spooky night': function () {
      return song(32, 0.3, [
        { type: 'mbox', vol: 0.3, decay: 0.8, notes: seq([64, null, 63, null, 64, null, 59, null, 62, null, 60, null, 57, null, null, null, 64, null, 63, null, 64, null, 59, null, 62, null, 60, null, 56, null, null, null]) },
        { type: 'bass', vol: 0.26, decay: 1.2, sus: 0.6, notes: seq([45, 44, 45, 40], 8) },
        { type: 'strings', vol: 0.09, notes: chords([[57, 64], [56, 62], [57, 64], [52, 59]], 8) },
        { type: 'shaker', vol: 0.07, notes: every(4, 32, 2) }
      ], { wet: 0.28 });
    },
    'Chill': function () {
      return song(32, 0.28, [
        { type: 'epiano', vol: 0.3, decay: 0.8, notes: seq([67, null, 71, 74, null, 71, null, 69, null, 72, null, 76, null, 72, null, null, 66, null, 69, 74, null, 69, null, 67, null, 71, null, 74, null, 79, null, null]) },
        { type: 'bass', vol: 0.28, decay: 1.4, sus: 0.6, notes: seq([43, 45, 38, 43], 8) },
        { type: 'pad', vol: 0.08, notes: chords([[55, 59, 62], [57, 60, 64], [54, 57, 62], [55, 59, 62]], 8) },
        { type: 'kick', vol: 0.28, notes: every(8, 32) },
        { type: 'brush', vol: 0.12, notes: every(8, 32, 4) }
      ]);
    },
    'Silly march': function () {
      return song(32, 0.17, [
        { type: 'marimba', vol: 0.42, decay: 0.22, notes: seq([67, 67, 72, null, 67, 67, 72, null, 74, 72, 71, 69, 67, null, 62, null, 67, 67, 72, null, 67, 67, 76, null, 77, 76, 74, 71, 72, null, 72, null]) },
        { type: 'brass', vol: 0.2, decay: 0.2, attack: 0.02, gate: 1.08, notes: seq([48, 55, 48, 55, 50, 55, 43, 55, 48, 55, 48, 55, 53, 55, 48, 48], 2) },
        { type: 'pad', vol: 0.05, notes: chords([[60, 64, 67], [59, 62, 67], [60, 64, 67], [60, 64, 67]], 8) },
        { type: 'kick', vol: 0.36, notes: every(4, 32) },
        { type: 'snare', vol: 0.16, notes: every(4, 32, 2) }
      ]);
    },
    'Big finish': function () {
      return song(32, 0.2, [
        { type: 'brass', vol: 0.2, decay: 0.5, notes: seq([60, 64, 67, 72, 65, 69, 72, 77, 67, 71, 74, 79, 72, 76, 79, 84], 2) },
        { type: 'strings', vol: 0.09, notes: chords([[48, 60, 64, 67], [53, 60, 65, 69], [55, 62, 67, 71], [60, 64, 67, 72]], 8) },
        { type: 'bass', vol: 0.26, decay: 0.6, notes: seq([36, 41, 43, 48], 8) },
        { type: 'kick', vol: 0.4, notes: every(2, 32) },
        { type: 'snare', vol: 0.12, notes: every(4, 32, 2) },
        { type: 'shaker', vol: 0.11, notes: every(1, 32) }
      ]);
    }
  };


  MUSIC['Sneaky'] = function () {
    return song(32, 0.24, [
      { type: 'pluck', vol: 0.5, decay: 0.25, notes: seq([45, null, 48, null, 50, null, 51, 50, 48, null, 45, null, 43, null, 44, null, 45, null, 48, null, 50, null, 51, 50, 53, null, 51, null, 50, 48, 45, null]) },
      { type: 'marimba', vol: 0.24, decay: 0.12, notes: seq([null, 69, null, 69, null, 72, null, null, null, 69, null, 69, null, 68, null, null, null, 69, null, 69, null, 72, null, null, null, 75, null, 74, null, null, 69, null]) },
      { type: 'strings', vol: 0.07, notes: chords([[57, 60], [57, 60], [57, 60], [56, 59]], 8) },
      { type: 'bass', vol: 0.16, decay: 1, sus: 0.8, notes: seq([33, 33, 33, 32], 8) },
      { type: 'shaker', vol: 0.1, notes: every(2, 32, 1) }
    ]);
  };
  MUSIC['Space trip'] = function () {
    return song(32, 0.26, [
      { type: 'epiano', vol: 0.28, decay: 1, notes: seq([76, null, null, 83, null, null, 81, null, 79, null, null, 76, null, null, 74, null, 76, null, null, 83, null, null, 86, null, 84, null, null, 81, null, null, 79, null]) },
      { type: 'pad', vol: 0.09, notes: chords([[52, 55, 59], [48, 52, 55], [55, 59, 62], [50, 54, 57]], 8) },
      { type: 'bass', vol: 0.26, decay: 0.4, notes: seq([40, 40, 36, 36, 43, 43, 38, 38], 4) },
      { type: 'shaker', vol: 0.07, notes: every(2, 32) }
    ], { wet: 0.3 });
  };
  MUSIC['Lullaby'] = function () {
    return song(24, 0.36, [
      { type: 'mbox', vol: 0.36, decay: 0.9, notes: seq([76, 76, 79, null, 76, 76, 79, null, 76, 79, 84, 83, 81, 81, 79, null, 74, 76, 77, 74, 74, 76, 77, null]) },
      { type: 'epiano', vol: 0.12, decay: 1.2, notes: seq([48, 48, 48, 43, 43, 48], 4) },
      { type: 'pad', vol: 0.09, notes: chords([[48, 60, 64], [48, 60, 64], [48, 60, 64], [43, 59, 62], [43, 59, 62], [48, 60, 64]], 4) }
    ], { wet: 0.26 });
  };
  MUSIC['Rock out'] = function () {
    return song(32, 0.16, [
      { type: 'gtr', vol: 0.3, decay: 0.3, notes: seq([40, 40, 52, 40, 40, 50, 40, 52, 43, 43, 55, 43, 45, 45, 57, 45, 40, 40, 52, 40, 40, 50, 40, 52, 47, 47, 59, 47, 45, 45, 43, 43]) },
      { type: 'gtr', vol: 0.3, decay: 0.6, notes: seq([64, null, null, 67, null, null, 69, null, 67, null, null, 64, 62, null, 64, null, 64, null, null, 67, null, null, 71, null, 74, null, 71, null, 69, 67, 64, null]) },
      { type: 'bass', vol: 0.22, decay: 0.2, notes: seq([28, 28, 31, 33, 28, 28, 35, 33], 4) },
      { type: 'kick', vol: 0.45, notes: every(4, 32).concat(every(8, 32, 3)) },
      { type: 'snare', vol: 0.2, notes: every(4, 32, 2) },
      { type: 'shaker', vol: 0.12, notes: every(2, 32, 1) }
    ], { wet: 0.14 });
  };
  MUSIC['Game time'] = function () {
    var mel = [76, 76, null, 76, null, 72, 76, null, 79, null, null, null, 67, null, null, null, 72, null, null, 67, null, null, 64, null, null, 69, null, 71, null, 70, 69, null];
    return song(32, 0.14, [
      { type: 'marimba', vol: 0.4, decay: 0.2, notes: seq(mel) },
      { type: 'softsq', vol: 0.1, decay: 0.1, notes: seq(mel) },
      { type: 'bass', vol: 0.3, decay: 0.15, sus: 0.2, notes: seq([50, 50, null, 50, null, 50, 50, null, 55, null, null, null, 43, null, null, null, 48, null, null, 43, null, null, 40, null, null, 45, null, 47, null, 46, 45, null]) },
      { type: 'pad', vol: 0.1, notes: chords([[60, 64, 67], [59, 62, 67], [60, 64, 67], [57, 60, 64]], 8) },
      { type: 'bass', vol: 0.16, decay: 1, sus: 0.8, notes: seq([36, 31, 36, 33], 8) },
      { type: 'shaker', vol: 0.12, notes: every(2, 32) }
    ]);
  };
  MUSIC['Mystery'] = function () {
    return song(32, 0.27, [
      { type: 'harp', vol: 0.45, decay: 0.6, notes: seq([50, 57, 62, 57, 50, 57, 63, 57, 50, 57, 65, 57, 50, 57, 63, 57, 48, 55, 60, 55, 48, 55, 62, 55, 49, 57, 64, 57, 49, 57, 61, 57]) },
      { type: 'epiano', vol: 0.24, decay: 1.2, notes: seq([74, null, null, null, 75, null, null, null, 77, null, null, null, 75, null, 74, null, 72, null, null, null, 74, null, null, null, 76, null, null, null, 73, null, null, null]) },
      { type: 'strings', vol: 0.05, notes: chords([[50, 57], [50, 57], [48, 55], [49, 57]], 8) }
    ], { wet: 0.26 });
  };
  MUSIC['Dance party'] = function () {
    return song(32, 0.125, [
      { type: 'epiano', vol: 0.2, decay: 0.2, notes: seq([null, null, 69, null, null, null, 69, null, null, null, 72, null, null, null, 72, null, null, null, 65, null, null, null, 65, null, null, null, 67, null, null, null, 67, 67]) },
      { type: 'pluck', vol: 0.42, decay: 0.3, notes: seq([81, null, 84, 81, null, 79, null, 76, 84, null, 88, 84, null, 81, null, 79, 77, null, 81, 77, null, 76, null, 72, 79, null, 83, 79, null, 86, 84, 83]) },
      { type: 'bass', vol: 0.32, decay: 0.14, sus: 0.25, notes: seq([45, null, 45, 57, 45, null, 45, 57, 48, null, 48, 60, 48, null, 48, 60, 41, null, 41, 53, 41, null, 41, 53, 43, null, 43, 55, 43, null, 43, 55]) },
      { type: 'pad', vol: 0.06, notes: chords([[57, 60, 64], [60, 64, 67], [53, 57, 60], [55, 59, 62]], 8) },
      { type: 'kick', vol: 0.45, notes: every(4, 32) },
      { type: 'clap', vol: 0.14, notes: every(8, 32, 4) },
      { type: 'shaker', vol: 0.13, notes: every(4, 32, 2) }
    ], { wet: 0.15 });
  };
  MUSIC['Victory march'] = function () {
    return song(32, 0.2, [
      { type: 'brass', vol: 0.22, decay: 0.3, attack: 0.02, notes: seq([67, null, 67, 67, 72, null, 72, null, 74, null, 74, 74, 79, null, null, null, 77, null, 76, 74, 76, null, 72, null, 74, null, 71, null, 72, null, null, null]) },
      { type: 'strings', vol: 0.1, notes: seq([60, 64, 62, 67, 65, 64, 62, 60], 4) },
      { type: 'bass', vol: 0.3, decay: 0.2, sus: 0.3, notes: seq([48, 55, 48, 55, 50, 55, 43, 55, 53, 55, 48, 55, 43, 50, 48, 48], 2) },
      { type: 'kick', vol: 0.36, notes: every(4, 32) },
      { type: 'snare', vol: 0.16, notes: every(4, 32, 2).concat(every(16, 32, 15)) }
    ]);
  };
  MUSIC['Rainy day'] = function () {
    return song(32, 0.32, [
      { type: 'piano', vol: 0.3, decay: 0.9, ring: 1.8, notes: seq([69, null, 72, null, 76, null, 72, null, 67, null, 71, null, 74, null, 71, null, 65, null, 69, null, 72, null, 69, null, 64, null, 68, null, 71, null, null, null]) },
      { type: 'bass', vol: 0.24, decay: 1.6, sus: 0.6, notes: seq([45, 43, 41, 40], 8) },
      { type: 'pad', vol: 0.08, notes: chords([[57, 60, 64], [55, 59, 62], [53, 57, 60], [52, 56, 59]], 8) }
    ], { wet: 0.26 });
  };
  MUSIC['Cowboy'] = function () {
    return song(32, 0.19, [
      { type: 'pluck', vol: 0.5, decay: 0.3, notes: seq([43, null, 50, null, 43, null, 50, 50, 43, null, 50, null, 43, null, 50, 50, 48, null, 55, null, 48, null, 55, 55, 50, null, 57, null, 43, null, 50, null]) },
      { type: 'pluck', vol: 0.45, decay: 0.6, notes: seq([67, null, 71, 74, null, 71, 74, null, 76, null, 74, 71, null, 67, null, null, 72, null, 76, 79, null, 76, 72, null, 74, null, 72, 69, 67, null, null, null]) },
      { type: 'bass', vol: 0.24, decay: 0.3, sus: 0.7, notes: seq([31, 31, 36, 38], 8) },
      { type: 'pad', vol: 0.04, notes: chords([[55, 59, 62], [55, 59, 62], [55, 60, 64], [54, 57, 62]], 8) },
      { type: 'wood', vol: 0.12, notes: every(4, 32).concat(every(4, 32, 1)) },
      { type: 'shaker', vol: 0.13, notes: every(2, 32, 1) }
    ]);
  };

  // ---------- more styles ----------
  MUSIC['Sunny ukulele'] = function () {
    return song(32, 0.2, [
      { type: 'pluck', vol: 0.22, decay: 0.35, notes: strums([[67, 72, 76], [69, 72, 76], [69, 72, 77], [67, 71, 74]], 8, [0, 2, 3, 5, 6], 0.07) },
      { type: 'pluck', vol: 0.4, decay: 0.6, notes: seq([84, null, 83, 84, null, 79, null, 76, 81, null, 79, 81, null, 76, null, 72, 77, null, 76, 77, null, 81, null, 84, 86, null, 83, null, 79, null, 74, null]) },
      { type: 'bass', vol: 0.28, decay: 0.4, notes: seq([48, 48, 45, 45, 41, 41, 43, 43], 4) },
      { type: 'shaker', vol: 0.12, notes: every(2, 32, 1) }
    ]);
  };
  MUSIC['Dreamy piano'] = function () {
    return song(32, 0.3, [
      { type: 'piano', vol: 0.2, decay: 0.8, ring: 1.5, notes: seq([48, 55, 60, 64, 67, 64, 60, 55, 45, 52, 57, 60, 64, 60, 57, 52, 41, 48, 53, 57, 60, 57, 53, 48, 43, 50, 55, 59, 62, 59, 55, 50]) },
      { type: 'piano', vol: 0.32, decay: 1, ring: 2, notes: seq([null, null, null, null, 76, null, 79, null, 84, null, null, 83, null, 79, null, null, null, null, null, null, 81, null, 84, null, 86, null, 83, null, 79, null, null, null]) },
      { type: 'pad', vol: 0.06, notes: chords([[60, 64, 71], [57, 60, 67], [57, 60, 64], [55, 59, 62]], 8) }
    ], { wet: 0.3 });
  };
  MUSIC['Campfire'] = function () {
    return song(32, 0.22, [
      { type: 'pluck', vol: 0.4, decay: 0.7, notes: seq([43, 50, 55, 59, 62, 59, 55, 50, 40, 47, 52, 55, 59, 55, 52, 47, 48, 52, 55, 60, 64, 60, 55, 52, 50, 57, 62, 66, 69, 66, 62, 57]) },
      { type: 'pluck', vol: 0.4, decay: 0.8, notes: seq([null, null, 71, null, 74, null, 71, null, 67, null, null, null, 64, null, 67, null, 72, null, null, null, 76, null, 72, null, 74, null, null, 69, null, null, null, null]) },
      { type: 'bass', vol: 0.2, decay: 0.8, sus: 0.6, notes: seq([31, 28, 36, 38], 8) },
      { type: 'shaker', vol: 0.08, notes: every(2, 32, 1) }
    ]);
  };
  MUSIC['Music box'] = function () {
    return song(32, 0.25, [
      { type: 'mbox', vol: 0.36, decay: 0.8, notes: seq([79, null, 76, null, 72, null, 76, null, 79, null, 84, null, 83, null, 79, null, 77, null, 74, null, 71, null, 74, null, 77, null, 76, null, 74, null, 72, null]) },
      { type: 'mbox', vol: 0.16, decay: 0.6, notes: seq([60, 64, 67, 64, 60, 64, 67, 64, 60, 64, 67, 64, 60, 64, 67, 64, 59, 62, 67, 62, 59, 62, 67, 62, 59, 62, 65, 62, 60, 64, 67, 64]) }
    ], { wet: 0.28 });
  };
  MUSIC['Jazz walk'] = function () {
    return song(32, 0.18, [
      { type: 'bass', vol: 0.36, decay: 0.3, sus: 0.3, notes: seq([50, 53, 57, 60, 43, 47, 50, 53, 48, 52, 55, 57, 57, 55, 52, 49], 2) },
      { type: 'epiano', vol: 0.13, decay: 0.5, notes: [[3, [65, 69, 72]], [6, [65, 69, 72]], [11, [65, 71, 74]], [14, [65, 71, 74]], [19, [64, 71, 74]], [22, [64, 71, 74]], [27, [61, 64, 67]], [30, [61, 64, 67]]].reduce(function (a, c) { c[1].forEach(function (n) { a.push([c[0], n, 1]); }); return a; }, []) },
      { type: 'vibes', vol: 0.3, decay: 0.7, notes: seq([null, null, 81, null, 77, null, 74, 77, null, 79, null, 77, 74, null, 71, null, 76, null, null, 79, null, 76, 72, null, 73, null, 76, null, 79, 81, null, null]) },
      { type: 'brush', vol: 0.14, notes: every(4, 32, 2) },
      { type: 'shaker', vol: 0.08, notes: every(2, 32).concat(every(4, 32, 3)) }
    ], { swing: 0.3 });
  };
  MUSIC['Ocean calm'] = function () {
    return song(32, 0.34, [
      { type: 'pad', vol: 0.1, notes: chords([[50, 57, 62, 66], [47, 54, 59, 62], [43, 50, 55, 59], [45, 52, 57, 61]], 8) },
      { type: 'harp', vol: 0.3, decay: 1, notes: seq([62, 66, 69, 74, 59, 62, 66, 71, 55, 59, 62, 67, 57, 61, 64, 69], 2) },
      { type: 'epiano', vol: 0.2, decay: 1.4, notes: seq([null, null, null, null, 78, null, null, null, 74, null, null, null, null, null, 71, null, null, null, null, null, 74, null, null, null, 73, null, null, null, 76, null, null, null]) },
      { type: 'bass', vol: 0.18, decay: 1.5, sus: 0.7, notes: seq([38, 35, 31, 33], 8) }
    ], { wet: 0.32, wave: 0.5 });
  };

  var cache = {};
  window.LCASounds = {
    sfxNames: Object.keys(SFX),
    sfxGroups: GROUPS,
    musicNames: Object.keys(MUSIC),
    // Returns an AudioBuffer for a built-in sound, building it the first time.
    get: function (actx, kind, name) {
      var key = kind + ':' + name;
      if (cache[key]) return cache[key];
      var gen = (kind === 'music' ? MUSIC : SFX)[name];
      if (!gen) return null;
      var data = gen(), peak = 0, i;
      for (i = 0; i < data.length; i++) { var v = Math.abs(data[i]); if (v > peak) peak = v; }
      if (peak > 0.92) for (i = 0; i < data.length; i++) data[i] *= 0.92 / peak;
      var ab = actx.createBuffer(1, data.length, SR);
      ab.getChannelData(0).set(data);
      cache[key] = ab;
      return ab;
    },
    _raw: { SFX: SFX, MUSIC: MUSIC }
  };
})();
