/* fxlib.js - Lights, Camera, Action: drawn stickers and full-frame overlay effects.
 * Plain ES5, no dependencies, canvas 2D path calls only. Exports window.LCAArt.
 *
 * Coordinates: x to the right, y DOWN.
 * Stickers are drawn in "units": the context is scaled so that 100 units = s
 * pixels, and the sticker spans roughly x = -50..50. Outlines are 3 units
 * (= s * 0.03), colour #222, round joins.
 */
(function () {
  'use strict';

  var TAU = Math.PI * 2;
  var OUT = '#222';

  /* ---------- small helpers ---------- */

  function h(i, k) {
    var x = Math.sin(i * 127.1 + k * 311.7) * 43758.5453;
    return x - Math.floor(x);
  }
  function wrap(v, span) {
    v = v % span;
    return v < 0 ? v + span : v;
  }
  function pen(g, w) {
    g.lineWidth = w;
    g.strokeStyle = OUT;
    g.lineJoin = 'round';
    g.lineCap = 'round';
  }
  function fs(g, col) {
    g.fillStyle = col;
    g.fill();
    g.stroke();
  }
  function circ(g, x, y, r) {
    g.beginPath();
    g.arc(x, y, r, 0, TAU);
  }
  function quad(g, x1, y1, x2, y2, x3, y3, x4, y4) {
    g.beginPath();
    g.moveTo(x1, y1);
    g.lineTo(x2, y2);
    g.lineTo(x3, y3);
    g.lineTo(x4, y4);
    g.closePath();
  }
  function star5(g, x, y, r) {
    var j, a, rr;
    g.beginPath();
    for (j = 0; j < 10; j++) {
      a = -Math.PI / 2 + j * Math.PI / 5;
      rr = (j % 2) ? r * 0.45 : r;
      if (j === 0) { g.moveTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); }
      else { g.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); }
    }
    g.closePath();
  }
  /* adds a 4-point sparkle to the current path */
  function star4(g, x, y, r) {
    g.moveTo(x, y - r);
    g.quadraticCurveTo(x, y, x + r, y);
    g.quadraticCurveTo(x, y, x, y + r);
    g.quadraticCurveTo(x, y, x - r, y);
    g.quadraticCurveTo(x, y, x, y - r);
  }

  /* ---------- stickers (unit space, 100 units wide) ---------- */

  var S = {};

  /* origin = top of the head. Two pointy ears rise above it, one each side,
     with a 24-unit gap in the middle for the head. */
  S.catEars = function (g) {
    var sx;
    for (sx = -1; sx <= 1; sx += 2) {
      g.beginPath();
      g.moveTo(sx * 48, 6);
      g.quadraticCurveTo(sx * 46, -24, sx * 38, -44);
      g.quadraticCurveTo(sx * 22, -26, sx * 12, -4);
      g.quadraticCurveTo(sx * 30, -2, sx * 48, 6);
      g.closePath();
      fs(g, '#f4a742');
      g.beginPath();
      g.moveTo(sx * 41, -4);
      g.lineTo(sx * 37, -30);
      g.lineTo(sx * 22, -6);
      g.closePath();
      g.fillStyle = '#ff9ec4';
      g.fill();
    }
  };

  /* origin = tip of the nose. Pink nose on the origin, "w" mouth just below,
     three whiskers going out to each side. */
  S.catFace = function (g) {
    var sx;
    g.lineWidth = 2.4;
    g.beginPath();
    for (sx = -1; sx <= 1; sx += 2) {
      g.moveTo(sx * 15, 3); g.lineTo(sx * 49, -8);
      g.moveTo(sx * 15, 7); g.lineTo(sx * 49, 6);
      g.moveTo(sx * 15, 11); g.lineTo(sx * 47, 20);
    }
    g.stroke();
    g.lineWidth = 3;
    g.beginPath();
    g.moveTo(0, 6);
    g.lineTo(0, 12);
    g.quadraticCurveTo(-1, 21, -7, 20);
    g.quadraticCurveTo(-12, 19, -12, 14);
    g.moveTo(0, 12);
    g.quadraticCurveTo(1, 21, 7, 20);
    g.quadraticCurveTo(12, 19, 12, 14);
    g.stroke();
    g.beginPath();
    g.moveTo(-8, -6);
    g.quadraticCurveTo(0, -9, 8, -6);
    g.quadraticCurveTo(5, 3, 0, 6);
    g.quadraticCurveTo(-5, 3, -8, -6);
    g.closePath();
    fs(g, '#ff7fb0');
  };

  /* origin = top of the head. Two tall ears stand up from it, leaning out a bit. */
  S.bunnyEars = function (g) {
    var sx;
    for (sx = -1; sx <= 1; sx += 2) {
      g.beginPath();
      g.ellipse(sx * 24, -48, 15, 50, sx * 0.16, 0, TAU);
      fs(g, '#f7f3ee');
      g.beginPath();
      g.ellipse(sx * 24, -46, 7, 36, sx * 0.16, 0, TAU);
      g.fillStyle = '#ffadc9';
      g.fill();
    }
  };

  /* origin = top of the head. Floppy ears start just above it at each side
     and hang DOWN beside the face. */
  S.dogEars = function (g) {
    var sx;
    for (sx = -1; sx <= 1; sx += 2) {
      g.beginPath();
      g.moveTo(sx * 16, -10);
      g.bezierCurveTo(sx * 38, -24, sx * 56, 0, sx * 48, 36);
      g.bezierCurveTo(sx * 44, 54, sx * 26, 48, sx * 26, 26);
      g.bezierCurveTo(sx * 26, 10, sx * 22, 0, sx * 16, -10);
      g.closePath();
      fs(g, '#9a6233');
      g.beginPath();
      g.ellipse(sx * 38, 22, 5, 15, sx * -0.1, 0, TAU);
      g.fillStyle = '#7a4a21';
      g.fill();
    }
  };

  /* origin = just under the nose (middle of the upper lip). Handlebar halves
     sweep out to each side and curl up at the tips. */
  S.mustache = function (g) {
    var sx;
    for (sx = -1; sx <= 1; sx += 2) {
      g.beginPath();
      g.moveTo(0, -3);
      g.bezierCurveTo(sx * 10, -16, sx * 30, -12, sx * 38, 0);
      g.bezierCurveTo(sx * 42, 6, sx * 49, 2, sx * 46, -10);
      g.bezierCurveTo(sx * 53, 8, sx * 40, 20, sx * 28, 14);
      g.bezierCurveTo(sx * 18, 9, sx * 8, 12, 0, 6);
      g.closePath();
      fs(g, '#4a2c12');
    }
  };

  /* origin = the mouth. A U-shaped beard: sideburns go up each side to y=-30,
     the chin hangs to y=58, and a notch at the top middle leaves the mouth open. */
  S.beard = function (g) {
    g.beginPath();
    g.moveTo(-48, -30);
    g.bezierCurveTo(-50, 22, -30, 58, 0, 58);
    g.bezierCurveTo(30, 58, 50, 22, 48, -30);
    g.lineTo(35, -30);
    g.quadraticCurveTo(32, 2, 18, 4);
    g.quadraticCurveTo(0, 14, -18, 4);
    g.quadraticCurveTo(-32, 2, -35, -30);
    g.closePath();
    fs(g, '#7a4a21');
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(-14, 30); g.quadraticCurveTo(-10, 38, -12, 46);
    g.moveTo(0, 32); g.quadraticCurveTo(3, 40, 0, 50);
    g.moveTo(14, 30); g.quadraticCurveTo(10, 38, 12, 46);
    g.stroke();
  };

  /* origin = bridge of the nose, between the eyes. One round lens over each eye. */
  S.glasses = function (g) {
    var sx;
    g.lineWidth = 4;
    g.beginPath();
    g.moveTo(-6, -3);
    g.quadraticCurveTo(0, -10, 6, -3);
    g.moveTo(-43, -4); g.lineTo(-49, -8);
    g.moveTo(43, -4); g.lineTo(49, -8);
    g.stroke();
    for (sx = -1; sx <= 1; sx += 2) {
      circ(g, sx * 24, 0, 19);
      fs(g, 'rgba(150,210,255,0.45)');
      g.lineWidth = 2.5;
      g.strokeStyle = 'rgba(255,255,255,0.8)';
      g.beginPath();
      g.arc(sx * 24, 0, 13, Math.PI * 1.1, Math.PI * 1.4);
      g.stroke();
      g.strokeStyle = OUT;
      g.lineWidth = 4;
    }
  };

  /* origin = bridge of the nose, between the eyes. Dark lens over each eye. */
  S.shades = function (g) {
    var sx;
    for (sx = -1; sx <= 1; sx += 2) {
      g.beginPath();
      g.moveTo(sx * 5, -11);
      g.lineTo(sx * 45, -13);
      g.quadraticCurveTo(sx * 50, -12, sx * 48, -4);
      g.bezierCurveTo(sx * 46, 18, sx * 30, 20, sx * 22, 18);
      g.bezierCurveTo(sx * 10, 16, sx * 5, 6, sx * 5, -11);
      g.closePath();
      fs(g, '#15151c');
      quad(g, sx * 26 - 12, -5, sx * 26 - 6, -7, sx * 26 - 11, 5, sx * 26 - 17, 7);
      g.fillStyle = '#ffffff';
      g.fill();
    }
    g.lineWidth = 5;
    g.beginPath();
    g.moveTo(-6, -9);
    g.lineTo(6, -9);
    g.stroke();
  };

  /* origin = top of the head, where the brim sits. The hat rises above (to y=-76). */
  S.topHat = function (g) {
    g.beginPath();
    g.moveTo(-28, -6);
    g.lineTo(-32, -70);
    g.quadraticCurveTo(0, -80, 32, -70);
    g.lineTo(28, -6);
    g.closePath();
    fs(g, '#3a3a3a');
    quad(g, -29.3, -27, 29.3, -27, 28.3, -11, -28.3, -11);
    fs(g, '#e03a3a');
    g.beginPath();
    g.ellipse(0, -3, 48, 8, 0, 0, TAU);
    fs(g, '#3a3a3a');
  };

  /* origin = top of the head, middle of the cone's base. Cone points up to
     y=-95 with a pom-pom on the tip. */
  S.partyHat = function (g) {
    var k, f1, f2, w1, w2;
    g.beginPath();
    g.moveTo(-44, 0);
    g.lineTo(0, -95);
    g.lineTo(44, 0);
    g.quadraticCurveTo(0, 12, -44, 0);
    g.closePath();
    fs(g, '#35c4f0');
    g.fillStyle = '#ff5fa2';
    for (k = 0; k < 3; k++) {
      f1 = 0.14 + k * 0.27;
      f2 = f1 + 0.13;
      w1 = 44 * (1 - f1) - 1.6;
      w2 = 44 * (1 - f2) - 1.6;
      quad(g, -w1, -95 * f1, w1, -95 * f1, w2, -95 * f2, -w2, -95 * f2);
      g.fill();
    }
    circ(g, 0, -97, 10);
    fs(g, '#ffd23f');
  };

  /* origin = top of the head, middle of the crown's bottom edge. Points rise to y=-55. */
  S.crown = function (g) {
    g.beginPath();
    g.moveTo(-46, 0);
    g.lineTo(-44, -45);
    g.lineTo(-25, -22);
    g.lineTo(0, -55);
    g.lineTo(25, -22);
    g.lineTo(44, -45);
    g.lineTo(46, 0);
    g.closePath();
    fs(g, '#ffd23f');
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(-46, -17);
    g.lineTo(46, -17);
    g.stroke();
    circ(g, -27, -8, 5); fs(g, '#3d8bff');
    circ(g, 0, -8, 5.5); fs(g, '#ff3b5c');
    circ(g, 27, -8, 5); fs(g, '#34c77b');
    g.lineWidth = 3;
    circ(g, -44, -45, 4.5); fs(g, '#ffd23f');
    circ(g, 0, -55, 4.5); fs(g, '#ffd23f');
    circ(g, 44, -45, 4.5); fs(g, '#ffd23f');
  };

  /* origin = top of the forehead / front of the hair. A low silver arch with a
     tall middle peak (to y=-34) carrying a pink gem. */
  S.tiara = function (g) {
    g.beginPath();
    g.moveTo(-46, 8);
    g.quadraticCurveTo(0, -12, 46, 8);
    g.lineTo(34, -8);
    g.lineTo(24, -4);
    g.lineTo(14, -20);
    g.lineTo(7, -12);
    g.lineTo(0, -34);
    g.lineTo(-7, -12);
    g.lineTo(-14, -20);
    g.lineTo(-24, -4);
    g.lineTo(-34, -8);
    g.closePath();
    fs(g, '#dfe6ee');
    circ(g, 0, -16, 6);
    fs(g, '#ff5fa2');
    g.lineWidth = 2;
    circ(g, -14, -9, 2.5); fs(g, '#ffffff');
    circ(g, 14, -9, 2.5); fs(g, '#ffffff');
  };

  /* origin = top of the head, middle of the brim. Crown rises to y=-51, the
     brim curls up at both ends. */
  S.cowboyHat = function (g) {
    g.beginPath();
    g.moveTo(-26, -4);
    g.bezierCurveTo(-31, -40, -22, -53, -10, -50);
    g.quadraticCurveTo(0, -42, 10, -50);
    g.bezierCurveTo(22, -53, 31, -40, 26, -4);
    g.closePath();
    fs(g, '#b9773a');
    quad(g, -27.6, -21, 27.6, -21, 26.6, -10, -26.6, -10);
    fs(g, '#5a3414');
    g.beginPath();
    g.moveTo(-50, -15);
    g.bezierCurveTo(-40, 11, 40, 11, 50, -15);
    g.bezierCurveTo(36, -5, -36, -5, -50, -15);
    g.closePath();
    fs(g, '#c98a48');
  };

  /* origin = top of the head, middle of the brim. Bent cone rises to y=-100,
     tip leaning to the right. */
  S.wizardHat = function (g) {
    g.beginPath();
    g.moveTo(-34, -4);
    g.quadraticCurveTo(-10, -50, 10, -100);
    g.quadraticCurveTo(18, -50, 34, -4);
    g.closePath();
    fs(g, '#7b3fc4');
    g.fillStyle = '#ffe14d';
    star5(g, -7, -29, 7.5); g.fill();
    star5(g, 6, -53, 5.5); g.fill();
    star5(g, 13, -23, 4.5); g.fill();
    g.beginPath();
    g.ellipse(0, -2, 48, 9, 0, 0, TAU);
    fs(g, '#6a33ad');
  };

  /* origin = middle of the forehead, where the cap's lower edge sits. Dome
     rises to about y=-42, the visor sticks out just below the origin. */
  S.cap = function (g) {
    g.beginPath();
    g.moveTo(-38, 0);
    g.bezierCurveTo(-42, -56, 42, -56, 38, 0);
    g.closePath();
    fs(g, '#2f7de1');
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(0, -41); g.quadraticCurveTo(-16, -30, -19, -4);
    g.moveTo(0, -41); g.quadraticCurveTo(16, -30, 19, -4);
    g.stroke();
    circ(g, 0, -20, 8);
    fs(g, '#ffffff');
    g.lineWidth = 3;
    circ(g, 0, -42, 4);
    fs(g, '#1d5bb0');
    g.beginPath();
    g.moveTo(-41, -3);
    g.bezierCurveTo(-20, -11, 20, -11, 41, -3);
    g.bezierCurveTo(48, 8, 30, 15, 0, 15);
    g.bezierCurveTo(-30, 15, -48, 8, -41, -3);
    g.closePath();
    fs(g, '#1d5bb0');
  };

  /* origin = the knot of the bow. Loops go out left and right, two short
     tails hang below. */
  S.bow = function (g) {
    var sx;
    for (sx = -1; sx <= 1; sx += 2) {
      g.beginPath();
      g.moveTo(sx * 2, 4);
      g.lineTo(sx * 20, 36);
      g.lineTo(sx * 9, 30);
      g.lineTo(sx * 3, 36);
      g.closePath();
      fs(g, '#f0508f');
    }
    for (sx = -1; sx <= 1; sx += 2) {
      g.beginPath();
      g.moveTo(sx * 5, -3);
      g.bezierCurveTo(sx * 22, -30, sx * 49, -32, sx * 47, 0);
      g.bezierCurveTo(sx * 49, 32, sx * 22, 30, sx * 5, 3);
      g.closePath();
      fs(g, '#ff6fa8');
      g.lineWidth = 2;
      g.beginPath();
      g.moveTo(sx * 11, 0);
      g.quadraticCurveTo(sx * 22, -4, sx * 32, -2);
      g.stroke();
      g.lineWidth = 3;
    }
    g.beginPath();
    g.ellipse(0, 0, 8, 10, 0, 0, TAU);
    fs(g, '#f0508f');
  };

  /* origin = the knot, at the collar. Wings go out left and right. */
  S.bowTie = function (g) {
    var sx;
    for (sx = -1; sx <= 1; sx += 2) {
      g.beginPath();
      g.moveTo(sx * 6, -5);
      g.lineTo(sx * 46, -24);
      g.quadraticCurveTo(sx * 50, 0, sx * 46, 24);
      g.lineTo(sx * 6, 5);
      g.closePath();
      fs(g, '#e52d2d');
      g.fillStyle = '#ffffff';
      g.beginPath();
      g.moveTo(sx * 22 + 3, -6); g.arc(sx * 22, -6, 3, 0, TAU);
      g.moveTo(sx * 23 + 3, 7); g.arc(sx * 23, 7, 3, 0, TAU);
      g.moveTo(sx * 36 + 3, -11); g.arc(sx * 36, -11, 3, 0, TAU);
      g.moveTo(sx * 35 + 3, 3); g.arc(sx * 35, 3, 3, 0, TAU);
      g.moveTo(sx * 38 + 3, 14); g.arc(sx * 38, 14, 3, 0, TAU);
      g.fill();
    }
    g.beginPath();
    g.ellipse(0, 0, 8, 9, 0, 0, TAU);
    fs(g, '#c21f1f');
  };

  /* origin = the knot at the collar. The tie hangs DOWN from it to y=150.
     A tie is naturally narrow: it is about 44 units wide, not the full 100. */
  S.tie = function (g) {
    g.beginPath();
    g.moveTo(-9, 11);
    g.lineTo(-22, 125);
    g.lineTo(0, 150);
    g.lineTo(22, 125);
    g.lineTo(9, 11);
    g.closePath();
    fs(g, '#2f6fe0');
    g.strokeStyle = '#8fc0ff';
    g.lineWidth = 6;
    g.lineCap = 'butt';
    g.beginPath();
    g.moveTo(-11.5, 50); g.lineTo(10, 36);
    g.moveTo(-15.5, 85); g.lineTo(14, 71);
    g.moveTo(-17.5, 119); g.lineTo(17.5, 104);
    g.stroke();
    pen(g, 3);
    quad(g, -14, -11, 14, -11, 9, 11, -9, 11);
    fs(g, '#2459b8');
  };

  /* origin = front of the neck. The scarf wraps across (x -48..48) and one end
     hangs down on the right to y=66. */
  S.scarf = function (g) {
    var k, y0, xa, xb, ta, tb;
    g.beginPath();
    g.moveTo(10, 6);
    g.lineTo(34, 6);
    g.lineTo(40, 62);
    g.lineTo(14, 66);
    g.closePath();
    fs(g, '#e8433f');
    g.fillStyle = '#ffd23f';
    for (k = 0; k < 2; k++) {
      y0 = 30 + k * 17;
      quad(g,
        11.5 + 4 * (y0 - 6) / 60, y0,
        32.5 + 6 * (y0 - 6) / 56, y0,
        32.5 + 6 * (y0 + 8 - 6) / 56, y0 + 8,
        11.5 + 4 * (y0 + 8 - 6) / 60, y0 + 8);
      g.fill();
    }
    g.beginPath();
    g.moveTo(-48, -12);
    g.quadraticCurveTo(0, 6, 48, -12);
    g.lineTo(48, 10);
    g.quadraticCurveTo(0, 30, -48, 10);
    g.closePath();
    fs(g, '#e8433f');
    g.fillStyle = '#ffd23f';
    for (k = 0; k < 4; k++) {
      xa = -42 + k * 24;
      xb = xa + 12;
      ta = (xa + 48) / 96;
      tb = (xb + 48) / 96;
      quad(g,
        xa, -12 + 36 * ta - 36 * ta * ta + 1.6,
        xb, -12 + 36 * tb - 36 * tb * tb + 1.6,
        xb, 10 + 40 * tb - 40 * tb * tb - 1.6,
        xa, 10 + 40 * ta - 40 * ta * ta - 1.6);
      g.fill();
    }
  };

  /* origin = top of the head. The gold ring floats above it (centre y=-22)
     and bobs very slightly. */
  S.halo = function (g, t) {
    var y = -22 + Math.sin(t * 2.2) * 1.5;
    g.beginPath();
    g.ellipse(0, y, 42, 11, 0, 0, TAU);
    g.lineWidth = 11;
    g.strokeStyle = OUT;
    g.stroke();
    g.lineWidth = 5.5;
    g.strokeStyle = '#ffd23f';
    g.stroke();
  };

  /* origin = top of the head. One branching antler grows up and out from each
     side of it (to y=-70). */
  S.antlers = function (g) {
    var sx, pass;
    for (pass = 0; pass < 2; pass++) {
      g.lineWidth = pass ? 5.5 : 11;
      g.strokeStyle = pass ? '#a9713c' : OUT;
      g.beginPath();
      for (sx = -1; sx <= 1; sx += 2) {
        g.moveTo(sx * 12, 0);
        g.quadraticCurveTo(sx * 12, -30, sx * 30, -48);
        g.lineTo(sx * 26, -70);
        g.moveTo(sx * 15, -22);
        g.lineTo(sx * 36, -24);
        g.moveTo(sx * 30, -48);
        g.lineTo(sx * 45, -58);
        g.moveTo(sx * 21, -36);
        g.lineTo(sx * 8, -52);
      }
      g.stroke();
    }
  };

  /* origin = tip of the nose; the ball is centred on it. */
  S.redNose = function (g) {
    circ(g, 0, 0, 46);
    fs(g, '#ee2b2b');
    g.beginPath();
    g.ellipse(-16, -19, 12, 7, -0.6, 0, TAU);
    g.fillStyle = '#ffffff';
    g.fill();
    circ(g, -27, -4, 3);
    g.fill();
  };

  /* origin = centre of the eye to cover. The strap runs across the whole
     width, slanting down to the right. */
  S.pirate = function (g) {
    g.lineWidth = 4;
    g.beginPath();
    g.moveTo(-50, -24);
    g.lineTo(50, -10);
    g.stroke();
    g.lineWidth = 3;
    g.beginPath();
    g.moveTo(-25, -19);
    g.lineTo(25, -13);
    g.bezierCurveTo(29, 12, 12, 26, 0, 26);
    g.bezierCurveTo(-12, 26, -29, 10, -25, -19);
    g.closePath();
    fs(g, '#26262e');
  };

  /* origin = middle of the head (between the ears). The band arcs over the
     top of the head, an ear cup sits at each side. */
  S.headphones = function (g) {
    var sx;
    g.beginPath();
    g.arc(0, 4, 40, Math.PI, TAU);
    g.lineWidth = 11;
    g.strokeStyle = OUT;
    g.stroke();
    g.lineWidth = 5.5;
    g.strokeStyle = '#4b4b5a';
    g.stroke();
    pen(g, 3);
    for (sx = -1; sx <= 1; sx += 2) {
      g.beginPath();
      g.ellipse(sx * 40, 10, 8.5, 17, 0, 0, TAU);
      fs(g, '#ff5a8a');
      g.beginPath();
      g.ellipse(sx * 34, 10, 4, 13, 0, 0, TAU);
      fs(g, '#4b4b5a');
    }
  };

  /* origin = top of the forehead. A green band curves over it with five
     flowers along the band. */
  var FLOWER_COLS = ['#ff7fb0', '#ffffff', '#b78cff', '#ffffff', '#ff7fb0'];
  S.flowerCrown = function (g) {
    var k, j, a, tt, x, y;
    g.beginPath();
    g.moveTo(-48, 6);
    g.quadraticCurveTo(0, -10, 48, 6);
    g.lineWidth = 8;
    g.stroke();
    g.lineWidth = 3.5;
    g.strokeStyle = '#3fae4f';
    g.stroke();
    g.strokeStyle = OUT;
    for (k = 0; k < 5; k++) {
      tt = 0.1 + k * 0.2;
      x = -48 + 96 * tt;
      y = 6 - 32 * tt + 32 * tt * tt - 2;
      g.beginPath();
      for (j = 0; j < 5; j++) {
        a = -Math.PI / 2 + j * TAU / 5;
        g.moveTo(x + Math.cos(a) * 5.5 + 4.8, y + Math.sin(a) * 5.5);
        g.arc(x + Math.cos(a) * 5.5, y + Math.sin(a) * 5.5, 4.8, 0, TAU);
      }
      g.lineWidth = 4;
      g.stroke();
      g.fillStyle = FLOWER_COLS[k];
      g.fill();
      circ(g, x, y, 3.4);
      g.lineWidth = 1.5;
      fs(g, '#ffd23f');
    }
  };

  /* origin = bridge of the nose, between the eyes. Red mask with a see-through
     hole over each eye (at x = -22 and x = 22). */
  S.superMask = function (g) {
    g.beginPath();
    g.moveTo(0, -8);
    g.bezierCurveTo(12, -18, 40, -21, 50, -15);
    g.bezierCurveTo(48, 4, 36, 17, 22, 17);
    g.bezierCurveTo(12, 17, 6, 8, 0, 6);
    g.bezierCurveTo(-6, 8, -12, 17, -22, 17);
    g.bezierCurveTo(-36, 17, -48, 4, -50, -15);
    g.bezierCurveTo(-40, -21, -12, -18, 0, -8);
    g.closePath();
    /* eye holes: drawn the other way round so the nonzero rule leaves them open */
    g.moveTo(33, -1);
    g.ellipse(22, -1, 11, 7, 0, 0, TAU, true);
    g.closePath();
    g.moveTo(-11, -1);
    g.ellipse(-22, -1, 11, 7, 0, 0, TAU, true);
    g.closePath();
    fs(g, '#e52d2d');
  };

  /* origin = tip of the nose. One soft pink circle on each cheek. */
  S.blush = function (g) {
    g.fillStyle = 'rgba(255,105,150,0.5)';
    g.beginPath();
    g.ellipse(-31, 0, 18, 13, 0, 0, TAU);
    g.fill();
    g.beginPath();
    g.ellipse(31, 0, 18, 13, 0, 0, TAU);
    g.fill();
  };

  var STICKERS = [
    { id: 'catEars', label: '🐱 Cat ears' },
    { id: 'catFace', label: '😺 Cat nose' },
    { id: 'bunnyEars', label: '🐰 Bunny ears' },
    { id: 'dogEars', label: '🐶 Dog ears' },
    { id: 'antlers', label: '🦌 Antlers' },
    { id: 'redNose', label: '🔴 Red nose' },
    { id: 'mustache', label: '🥸 Mustache' },
    { id: 'beard', label: '🧔 Beard' },
    { id: 'glasses', label: '👓 Glasses' },
    { id: 'shades', label: '😎 Shades' },
    { id: 'pirate', label: '☠ Eye patch' },
    { id: 'superMask', label: '🦸 Hero mask' },
    { id: 'blush', label: '😊 Blush' },
    { id: 'topHat', label: '🎩 Top hat' },
    { id: 'partyHat', label: '🥳 Party hat' },
    { id: 'crown', label: '👑 Crown' },
    { id: 'tiara', label: '💎 Tiara' },
    { id: 'cowboyHat', label: '🤠 Cowboy hat' },
    { id: 'wizardHat', label: '🧙 Wizard hat' },
    { id: 'cap', label: '🧢 Cap' },
    { id: 'halo', label: '😇 Halo' },
    { id: 'flowerCrown', label: '🌼 Flower crown' },
    { id: 'headphones', label: '🎧 Headphones' },
    { id: 'bow', label: '🎀 Hair bow' },
    { id: 'bowTie', label: '🤵 Bow tie' },
    { id: 'tie', label: '👔 Tie' },
    { id: 'scarf', label: '🧣 Scarf' }
  ];

  function drawSticker(g, id, s, t) {
    var u;
    if (!S.hasOwnProperty(id)) { return; }
    u = s / 100;
    if (!(u > 0)) { return; }
    g.save();
    g.scale(u, u);
    pen(g, 3);
    S[id](g, +t || 0);
    g.restore(); /* also puts globalAlpha back */
  }

  /* ---------- full-frame effects: pure functions of (t, W, H) ---------- */

  var F = {};
  var CONFETTI = ['#ff4d6d', '#ffd23f', '#35c4f0', '#34c77b', '#b78cff', '#ff9a3c'];
  var HEARTS = ['#ff4d6d', '#ff8fab', '#e63946'];
  var LEAVES = ['#e8742c', '#d6452b', '#f0a830', '#b5521e'];
  var PETALS = ['#ffc2d4', '#ff8fb1'];
  var DISCO = ['#ff3b7f', '#35c4f0', '#ffd23f', '#34c77b', '#b78cff', '#ff9a3c'];
  var SPARK = ['#ffffff', '#fff3a6'];

  F.sparkles = function (g, t, W, H, a0) {
    var c, i, x, y, r;
    g.globalAlpha = a0 * 0.92;
    for (c = 0; c < 2; c++) {
      g.fillStyle = SPARK[c];
      g.beginPath();
      for (i = c; i < 40; i += 2) {
        x = wrap(h(i, 1) * (W + 80) + (30 + h(i, 2) * 90) * t, W + 80) - 40;
        y = h(i, 3) * H + Math.sin(t * 0.7 + i) * 12;
        r = (7 + h(i, 4) * 13) * (0.55 + 0.45 * Math.sin(t * (3 + h(i, 5) * 4) + i * 1.7));
        star4(g, x, y, r);
      }
      g.fill();
    }
  };

  F.snow = function (g, t, W, H, a0) {
    var c, i, x, y, r;
    g.fillStyle = '#ffffff';
    for (c = 0; c < 2; c++) {
      g.globalAlpha = a0 * (c ? 0.55 : 0.9);
      g.beginPath();
      for (i = c; i < 60; i += 2) {
        r = 2 + h(i, 1) * 4.5;
        y = wrap(h(i, 2) * (H + 40) + (40 + h(i, 3) * 60) * t, H + 40) - 20;
        x = wrap(h(i, 4) * (W + 40) + Math.sin(t * (0.8 + h(i, 5)) + i) * 22, W + 40) - 20;
        g.moveTo(x + r, y);
        g.arc(x, y, r, 0, TAU);
      }
      g.fill();
    }
  };

  F.confetti = function (g, t, W, H, a0) {
    var c, i, x, y, a, ca, sa, hw, hh;
    g.globalAlpha = a0 * 0.95;
    for (c = 0; c < 6; c++) {
      g.fillStyle = CONFETTI[c];
      g.beginPath();
      for (i = c; i < 54; i += 6) {
        y = wrap(h(i, 1) * (H + 40) + (90 + h(i, 2) * 110) * t, H + 40) - 20;
        x = wrap(h(i, 3) * (W + 40) + Math.sin(t * (1 + h(i, 4)) + i) * 26, W + 40) - 20;
        a = t * (1.5 + h(i, 5) * 3) + i;
        ca = Math.cos(a);
        sa = Math.sin(a);
        hw = 7;
        hh = 4 * (0.2 + 0.8 * Math.abs(Math.cos(t * (3 + h(i, 6) * 3) + i * 2)));
        g.moveTo(x - hw * ca + hh * sa, y - hw * sa - hh * ca);
        g.lineTo(x + hw * ca + hh * sa, y + hw * sa - hh * ca);
        g.lineTo(x + hw * ca - hh * sa, y + hw * sa + hh * ca);
        g.lineTo(x - hw * ca - hh * sa, y - hw * sa + hh * ca);
        g.closePath();
      }
      g.fill();
    }
  };

  F.hearts = function (g, t, W, H, a0) {
    var c, i, x, y, r;
    g.globalAlpha = a0 * 0.85;
    for (c = 0; c < 3; c++) {
      g.fillStyle = HEARTS[c];
      g.beginPath();
      for (i = c; i < 30; i += 3) {
        r = 9 + h(i, 1) * 13;
        y = H + 30 - wrap(h(i, 2) * (H + 60) + (45 + h(i, 3) * 60) * t, H + 60);
        x = wrap(h(i, 4) * (W + 60) + Math.sin(t * (0.9 + h(i, 5)) + i) * 20, W + 60) - 30;
        g.moveTo(x, y + r * 0.9);
        g.bezierCurveTo(x - r * 1.6, y - r * 0.2, x - r * 0.7, y - r * 1.2, x, y - r * 0.35);
        g.bezierCurveTo(x + r * 0.7, y - r * 1.2, x + r * 1.6, y - r * 0.2, x, y + r * 0.9);
      }
      g.fill();
    }
  };

  F.bubbles = function (g, t, W, H, a0) {
    var pass, i, x, y, r;
    for (pass = 0; pass < 2; pass++) {
      g.beginPath();
      for (i = 0; i < 30; i++) {
        r = 8 + h(i, 1) * 20;
        y = H + 40 - wrap(h(i, 2) * (H + 80) + (35 + h(i, 3) * 55) * t, H + 80);
        x = wrap(h(i, 4) * (W + 80) + Math.sin(t * (1.1 + h(i, 5)) + i * 2) * 16, W + 80) - 40;
        if (pass === 0) {
          g.moveTo(x + r, y);
          g.arc(x, y, r, 0, TAU);
        } else {
          g.moveTo(x - r * 0.35 + r * 0.2, y - r * 0.4);
          g.arc(x - r * 0.35, y - r * 0.4, r * 0.2, 0, TAU);
        }
      }
      if (pass === 0) {
        g.globalAlpha = a0;
        g.fillStyle = 'rgba(180,225,255,0.16)';
        g.fill();
        g.strokeStyle = 'rgba(255,255,255,0.85)';
        g.lineWidth = 2;
        g.stroke();
      } else {
        g.globalAlpha = a0 * 0.8;
        g.fillStyle = '#ffffff';
        g.fill();
      }
    }
  };

  F.rain = function (g, t, W, H, a0) {
    var i, v, x, y, L;
    g.globalAlpha = a0 * 0.55;
    g.strokeStyle = '#cfe4ff';
    g.lineWidth = 2;
    g.lineCap = 'round';
    g.beginPath();
    for (i = 0; i < 60; i++) {
      v = 700 + h(i, 1) * 400;
      L = 18 + h(i, 2) * 22;
      y = wrap(h(i, 3) * (H + 80) + v * t, H + 80) - 40;
      x = wrap(h(i, 4) * (W + 200) - 0.25 * v * t, W + 200) - 100;
      g.moveTo(x, y);
      g.lineTo(x + 0.25 * L, y - L);
    }
    g.stroke();
  };

  /* shooting stars travel down and to the right; each one restarts from a new
     hashed place every cycle */
  F.stars = function (g, t, W, H, a0) {
    var i, P, v, c, q, x, y, al, ux, uy, nx, ny, tail;
    ux = 0.866; uy = 0.5; nx = -0.5; ny = 0.866;
    for (i = 0; i < 6; i++) {
      P = 2.2 + h(i, 1) * 2;
      v = t / P + h(i, 2);
      c = Math.floor(v);
      q = (v - c) / 0.45;
      if (q >= 1) { continue; }
      x = (h(i * 31 + c, 3) * 1.1 - 0.25) * W + ux * 620 * q;
      y = (h(i * 31 + c, 4) * 0.6 - 0.1) * H + uy * 620 * q;
      al = Math.sin(Math.PI * q);
      tail = 110 * al + 10;
      g.globalAlpha = a0 * al * 0.55;
      g.fillStyle = '#ffffff';
      g.beginPath();
      g.moveTo(x + nx * 4, y + ny * 4);
      g.lineTo(x - ux * tail, y - uy * tail);
      g.lineTo(x - nx * 4, y - ny * 4);
      g.closePath();
      g.fill();
      g.globalAlpha = a0 * al;
      g.fillStyle = '#fff3a6';
      g.beginPath();
      star4(g, x, y, 13);
      g.fill();
    }
  };

  F.fireflies = function (g, t, W, H, a0) {
    var i, x, y, p;
    g.fillStyle = '#ffe94a';
    for (i = 0; i < 30; i++) {
      x = h(i, 1) * W + Math.sin(t * (0.2 + h(i, 2) * 0.3) + i * 2) * 60 + Math.sin(t * 0.13 + i) * 30;
      y = h(i, 3) * H + Math.cos(t * (0.17 + h(i, 4) * 0.3) + i * 3) * 50 + Math.sin(t * 0.11 + i * 5) * 20;
      p = 0.3 + 0.7 * (0.5 + 0.5 * Math.sin(t * (1.5 + h(i, 5) * 2) + i * 3));
      g.globalAlpha = a0 * 0.2 * p;
      g.beginPath();
      g.arc(x, y, 11, 0, TAU);
      g.fill();
      g.globalAlpha = a0 * 0.95 * p;
      g.beginPath();
      g.arc(x, y, 3.5, 0, TAU);
      g.fill();
    }
  };

  F.leaves = function (g, t, W, H, a0) {
    var c, i, x, y, a, ca, sa, L, wd;
    g.globalAlpha = a0 * 0.92;
    for (c = 0; c < 4; c++) {
      g.fillStyle = LEAVES[c];
      g.beginPath();
      for (i = c; i < 28; i += 4) {
        L = 12 + h(i, 1) * 8;
        wd = L * 0.75;
        y = wrap(h(i, 2) * (H + 60) + (50 + h(i, 3) * 50) * t, H + 60) - 30;
        x = wrap(h(i, 4) * (W + 60) + 25 * t * h(i, 7) + Math.sin(t * (0.8 + h(i, 5)) + i) * 40, W + 60) - 30;
        a = t * (0.6 + h(i, 6) * 1.6) + i * 1.3;
        ca = Math.cos(a);
        sa = Math.sin(a);
        g.moveTo(x - L * ca, y - L * sa);
        g.quadraticCurveTo(x - wd * sa, y + wd * ca, x + L * ca, y + L * sa);
        g.quadraticCurveTo(x + wd * sa, y - wd * ca, x - L * ca, y - L * sa);
      }
      g.fill();
    }
  };

  F.fireworks = function (g, t, W, H, a0) {
    var v, k, p, cx, cy, e, j, a, d, r;
    v = t / 1.2;
    k = Math.floor(v);
    p = v - k;
    cx = W * (0.15 + 0.7 * h(k, 1));
    cy = H * (0.15 + 0.5 * h(k, 2));
    e = 1 - (1 - p) * (1 - p);
    g.globalAlpha = a0 * (1 - p);
    g.fillStyle = CONFETTI[Math.floor(h(k, 3) * 6) % 6];
    r = 5 - 2.5 * p;
    g.beginPath();
    for (j = 0; j < 24; j++) {
      a = j / 24 * TAU + h(j, k) * 0.3;
      d = 170 * e * (0.6 + 0.4 * h(j + k * 13, 4));
      g.moveTo(cx + Math.cos(a) * d + r, cy + Math.sin(a) * d + 70 * p * p);
      g.arc(cx + Math.cos(a) * d, cy + Math.sin(a) * d + 70 * p * p, r, 0, TAU);
    }
    g.fill();
    g.fillStyle = '#ffffff';
    r = 3 - 1.5 * p;
    g.beginPath();
    for (j = 0; j < 12; j++) {
      a = j / 12 * TAU + h(j, k + 9) * 0.5;
      d = 80 * e * (0.5 + 0.5 * h(j + k * 7, 5));
      g.moveTo(cx + Math.cos(a) * d + r, cy + Math.sin(a) * d + 50 * p * p);
      g.arc(cx + Math.cos(a) * d, cy + Math.sin(a) * d + 50 * p * p, r, 0, TAU);
    }
    g.fill();
  };

  F.disco = function (g, t, W, H, a0) {
    var i, x, y;
    g.globalAlpha = a0 * 0.13;
    for (i = 0; i < 6; i++) {
      x = W * (0.5 + 0.5 * Math.sin(t * (0.3 + h(i, 1) * 0.4) + i * 2.1));
      y = H * (0.5 + 0.5 * Math.cos(t * (0.25 + h(i, 2) * 0.35) + i * 1.3));
      g.fillStyle = DISCO[i];
      g.beginPath();
      g.arc(x, y, 120 + h(i, 3) * 80, 0, TAU);
      g.fill();
    }
  };

  F.petals = function (g, t, W, H, a0) {
    var c, i, x, y, a, rx, ry;
    g.globalAlpha = a0 * 0.9;
    for (c = 0; c < 2; c++) {
      g.fillStyle = PETALS[c];
      g.beginPath();
      for (i = c; i < 36; i += 2) {
        rx = 7 + h(i, 1) * 6;
        ry = rx * (0.3 + 0.35 * Math.abs(Math.sin(t * (1 + h(i, 2) * 2) + i)));
        x = wrap(h(i, 3) * (W + 60) + (40 + h(i, 4) * 50) * t, W + 60) - 30;
        y = wrap(h(i, 5) * (H + 60) + (35 + h(i, 6) * 40) * t + Math.sin(t * 0.9 + i) * 10, H + 60) - 30;
        a = t * (0.5 + h(i, 7) * 1.2) + i;
        g.moveTo(x + rx * Math.cos(a), y + rx * Math.sin(a));
        g.ellipse(x, y, rx, ry, a, 0, TAU);
      }
      g.fill();
    }
  };

  var FX = [
    { id: 'sparkles', label: '✨ Sparkles' },
    { id: 'snow', label: '❄ Snow' },
    { id: 'confetti', label: '🎉 Confetti' },
    { id: 'hearts', label: '💕 Floating hearts' },
    { id: 'bubbles', label: '🫧 Bubbles' },
    { id: 'rain', label: '🌧 Rain' },
    { id: 'stars', label: '🌟 Shooting stars' },
    { id: 'fireflies', label: '🟡 Fireflies' },
    { id: 'leaves', label: '🍂 Falling leaves' },
    { id: 'fireworks', label: '🎆 Fireworks' },
    { id: 'disco', label: '🪩 Disco lights' },
    { id: 'petals', label: '🌸 Petals' }
  ];

  function drawFx(g, id, t, W, H) {
    var a0;
    if (!F.hasOwnProperty(id)) { return; }
    t = +t;
    if (!(t === t) || t === Infinity || t === -Infinity) { t = 0; }
    if (!(W > 0) || !(H > 0)) { return; }
    g.save();
    a0 = g.globalAlpha;
    if (!(a0 >= 0)) { a0 = 1; }
    F[id](g, t, W, H, a0);
    g.restore();
  }

  window.LCAArt = {
    stickers: STICKERS,
    drawSticker: drawSticker,
    fx: FX,
    drawFx: drawFx
  };
})();
