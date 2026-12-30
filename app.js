// Lights, Camera, Action: movie and stop motion maker.
(function () {
  'use strict';
  var VERSION = 'version 7';
  var $ = function (id) { return document.getElementById(id); };
  var W = 960, H = 540;
  var uid = function () { return Date.now().toString(36) + Math.random().toString(36).slice(2, 8); };
  var clamp = function (v, a, b) { return Math.max(a, Math.min(b, v)); };
  var fmt = function (s) { s = Math.max(0, s); var m = Math.floor(s / 60), r = Math.floor(s % 60); return m + ':' + (r < 10 ? '0' : '') + r; };
  var fmt1 = function (s) { return (Math.round(s * 10) / 10).toFixed(1) + 's'; };
  var r1 = function (v) { return Math.round(v * 10) / 10; };
  var B = window.AndroidBridge || null;
  var Art = window.LCAArt || { stickers: [], fx: [], drawSticker: function () {}, drawFx: function () {} };
  var screens = ['home', 'editor', 'stop', 'film'], current = 'home';

  // ---------- bug log: kept on the tablet only, and sent only when someone taps Send ----------
  var LOGKEY = 'lca_log', ALIVE = 'lca_alive', logBuf = [], logT = 0;
  try { logBuf = JSON.parse(localStorage.getItem(LOGKEY) || '[]'); if (!Array.isArray(logBuf)) logBuf = []; } catch (e) { logBuf = []; }
  function stamp() {
    var d = new Date(), p = function (n) { return (n < 10 ? '0' : '') + n; };
    return (d.getMonth() + 1) + '/' + d.getDate() + ' ' + p(d.getHours()) + ':' + p(d.getMinutes()) + ':' + p(d.getSeconds());
  }
  function flushLog() { clearTimeout(logT); logT = 0; try { localStorage.setItem(LOGKEY, JSON.stringify(logBuf)); } catch (e) {} }
  function log(kind, msg, now) {
    logBuf.push(stamp() + ' ' + kind + ' ' + String(msg).slice(0, 300));
    if (logBuf.length > 600) logBuf.splice(0, logBuf.length - 600);
    if (now) flushLog(); else if (!logT) logT = setTimeout(flushLog, 1500);
  }
  function errText(e) { return e ? (e.name ? e.name + ': ' : '') + (e.message || String(e)) : 'unknown'; }
  // For the end of a promise chain: write the problem down and (if given) tell the user in plain words.
  function oops(where, msg) { return function (e) { log('ERR', where + ': ' + errText(e), true); if (msg) toast(msg); }; }
  window.addEventListener('error', function (e) { log('ERR', 'script: ' + e.message + ' @' + String(e.filename || '').split('/').pop() + ':' + e.lineno, true); });
  window.addEventListener('unhandledrejection', function (e) { log('ERR', 'promise: ' + errText(e.reason), true); });
  document.addEventListener('click', function (e) {
    var b = e.target && e.target.closest && e.target.closest('button,.clip,.movieCard');
    if (!b) return;
    // Words she typed (names in credits, movie names) stay out of the diary: clips and movies are only called "a clip" and "a movie".
    if (b.classList.contains('movieCard')) { log('tap', current + ' > a movie'); return; }
    if (b.classList.contains('clip')) { log('tap', current + ' > clip ' + (Array.prototype.indexOf.call(b.parentNode.children, b) + 1)); return; }
    log('tap', current + ' > ' + (b.id || b.getAttribute('data-log') || String(b.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 28) || b.className));
  }, true);
  window.lcaNative = function (kind, msg) {
    log('TABLET', kind + ' ' + msg, true);
    if (kind === 'update') { onUpdate(String(msg)); return; }
    if (kind === 'report') { onReport(String(msg)); return; }
    if (kind === 'storage' && askedStorage) toast(msg === 'granted' ? 'Thank you! Now tap Save to gallery again.' : 'OK. Movies will be saved inside the app instead. Tap Save to gallery again.');
    if (kind === 'share' && msg === 'no-app') toast('No app on this tablet can take that.');
    if (kind === 'share' && msg === 'no-uri') toast('The tablet could not hand that movie over.');
  };
  (function () {
    var prev = null;
    try { prev = JSON.parse(localStorage.getItem(ALIVE) || 'null'); } catch (e) {}
    if (prev && !prev.bye) log('WARN', 'last time the app stopped without being closed (froze, was shut by the tablet, or the tablet died) on the ' + prev.scr + ' screen at ' + prev.t, true);
  })();
  function beat(bye) { try { localStorage.setItem(ALIVE, JSON.stringify({ t: stamp(), scr: current, bye: !!bye })); } catch (e) {} }
  var lastBeat = Date.now(), wasHidden = false;
  setInterval(function () {
    var now = Date.now(), gap = now - lastBeat; lastBeat = now;
    if (!document.hidden && !wasHidden && gap > 6000 && gap < 60000) log('WARN', 'the app was stuck for ' + Math.round(gap / 1000) + ' seconds on the ' + current + ' screen', true);
    if (!document.hidden) { wasHidden = false; beat(false); }
  }, 2000);
  function bridgeInfo() { try { return B && B.info ? JSON.parse(B.info()) : null; } catch (e) { return null; } }

  // ---------- storage (IndexedDB) ----------
  var db = null, dbOpening = null;
  function openDB() {
    if (dbOpening) return dbOpening;
    dbOpening = new Promise(function (res, rej) {
      var rq = indexedDB.open('lca', 3);
      // If the tablet never answers, give up after a while so the next tap can try again (instead of every button waiting forever).
      var slow = setTimeout(function () { if (dbOpening && !db) { dbOpening = null; log('ERR', 'storage did not open in 15 seconds', true); rej(new Error('storage did not open')); } }, 15000);
      rq.onblocked = function () { log('WARN', 'storage is busy with an older copy of the app'); };
      rq.onupgradeneeded = function () {
        var d = rq.result, have = d.objectStoreNames;
        if (!have.contains('projects')) d.createObjectStore('projects', { keyPath: 'id' });
        if (!have.contains('blobs')) d.createObjectStore('blobs');
        if (!have.contains('scenes')) d.createObjectStore('scenes', { keyPath: 'id' });
        if (!have.contains('snaps')) d.createObjectStore('snaps', { keyPath: 'id' });
      };
      rq.onsuccess = function () {
        clearTimeout(slow); db = rq.result; dbOpening = null;
        db.onversionchange = function () { try { db.close(); } catch (e) {} db = null; };
        db.onclose = function () { log('ERR', 'the tablet closed the app storage', true); db = null; };
        res();
      };
      rq.onerror = function () { clearTimeout(slow); dbOpening = null; rej(rq.error); };
    });
    return dbOpening;
  }
  function txOnce(store, mode, fn, ms) {
    return new Promise(function (res, rej) {
      var t, rq, out, done = false;
      // 'strict' asks the tablet to really write to its disk before saying "saved".
      try { t = mode === 'readwrite' ? db.transaction(store, mode, { durability: 'strict' }) : db.transaction(store, mode); }
      catch (e) { rej(e); return; }
      var wd = setTimeout(function () {
        if (done) return; done = true;
        log('ERR', 'storage did not answer (' + store + ' ' + mode + ')', true);
        try { t.abort(); } catch (e) {}
        try { db.close(); } catch (e) {}
        db = null;                       // start a fresh connection next time
        rej(new Error('storage timeout'));
      }, ms || 60000);
      t.oncomplete = function () { if (done) return; done = true; clearTimeout(wd); res(out); };
      t.onerror = t.onabort = function () { if (done) return; done = true; clearTimeout(wd); rej(t.error || new Error('storage error')); };
      try { rq = fn(t.objectStore(store)); } catch (e) { if (!done) { done = true; clearTimeout(wd); rej(e); } return; }
      if (rq) rq.onsuccess = function () { out = rq.result; };
    });
  }
  function tx(store, mode, fn, ms) {
    if (!db) return openDB().then(function () { return txOnce(store, mode, fn, ms); });
    return txOnce(store, mode, fn, ms).catch(function (e) {
      if (e && e.name === 'InvalidStateError') { db = null; return openDB().then(function () { return txOnce(store, mode, fn, ms); }); }
      throw e;
    });
  }
  var putBlob = function (blob) {
    if (!blob) return Promise.reject(new Error('nothing to save'));
    var id = uid();
    // Big videos get more time to be written before the app gives up.
    return tx('blobs', 'readwrite', function (s) { return s.put(blob, id); }, 60000 + Math.round((blob.size || 0) / 1048576) * 3000).then(function () { return id; });
  };
  var getBlob = function (id) { return tx('blobs', 'readonly', function (s) { return s.get(id); }); };
  var delBlob = function (id) { revoke(id); return tx('blobs', 'readwrite', function (s) { return s.delete(id); }); };
  var allProjects = function () { return tx('projects', 'readonly', function (s) { return s.getAll(); }).then(function (l) { return (l || []).map(migrate); }); };
  var putProject = function (p) { p.updated = Date.now(); return tx('projects', 'readwrite', function (s) { return s.put(p); }); };
  var delProject = function (id) { return tx('projects', 'readwrite', function (s) { return s.delete(id); }); };
  var allScenes = function () { return tx('scenes', 'readonly', function (s) { return s.getAll(); }).then(function (l) { return l || []; }); };
  var putScene = function (sc) { return tx('scenes', 'readwrite', function (s) { return s.put(sc); }); };
  var delScene = function (id) { return tx('scenes', 'readwrite', function (s) { return s.delete(id); }); };
  var allSnaps = function () { return tx('snaps', 'readonly', function (s) { return s.getAll(); }).then(function (l) { return l || []; }); };
  var delSnap = function (id) { return tx('snaps', 'readwrite', function (s) { return s.delete(id); }); };
  // Older movies had one song for the whole movie; now a movie has a list of songs, each on its own part.
  function migrate(p) {
    p.items = p.items || []; p.sfx = p.sfx || [];
    if (!p.songs) { p.songs = []; if (p.music) { var m = p.music; m.id = m.id || uid(); m.from = 0; m.to = null; p.songs.push(m); } }
    delete p.music;
    return p;
  }

  // Pictures are decoded only while needed, so a long stop motion scene does not fill the tablet's memory.
  var urls = {}, imgs = {}, imgOrder = [], lastGood = {};
  function urlFor(id) {
    if (!id) return Promise.resolve('');
    if (urls[id]) return Promise.resolve(urls[id]);
    return getBlob(id).then(function (b) { if (!b) return ''; if (!urls[id]) urls[id] = URL.createObjectURL(b); return urls[id]; }).catch(function (e) { log('ERR', 'read ' + errText(e)); return ''; });
  }
  function revoke(id) { if (urls[id]) { URL.revokeObjectURL(urls[id]); delete urls[id]; } delete imgs[id]; }
  function imgFor(id) {
    if (imgs[id]) return imgs[id];
    var im = new Image();
    imgs[id] = im; imgOrder.push(id);
    while (imgOrder.length > 20) { var old = imgOrder.shift(); if (old !== id) delete imgs[old]; }
    urlFor(id).then(function (u) { if (u) im.src = u; });
    return im;
  }
  function resetCaches() {
    Object.keys(urls).forEach(function (k) { URL.revokeObjectURL(urls[k]); });
    urls = {}; imgs = {}; imgOrder = []; lastGood = {}; decoded = {};
  }
  // Put a small picture into an <img> without keeping it in the cache.
  function thumbInto(pic, id) { if (id) urlFor(id).then(function (u) { if (u) pic.src = u; }); }

  // ---------- small UI helpers ----------
  var toastT = 0;
  function toast(msg) {
    var t = $('toast'); t.textContent = msg; t.hidden = false;
    clearTimeout(toastT); toastT = setTimeout(function () { t.hidden = true; }, msg.length > 60 ? 5200 : 2800);
  }
  function el(tag, props, kids) {
    var e = document.createElement(tag);
    if (props) Object.keys(props).forEach(function (k) {
      if (k === 'on') Object.keys(props.on).forEach(function (ev) { e.addEventListener(ev, props.on[ev]); });
      else if (k === 'style') e.style.cssText = props.style;
      else if (k in e) e[k] = props[k];
      else e.setAttribute(k, props[k]);
    });
    (kids || []).forEach(function (c) { if (c != null) e.appendChild(typeof c === 'string' ? document.createTextNode(c) : c); });
    return e;
  }
  function btn(label, fn, cls) { return el('button', { textContent: label, className: cls || '', on: { click: fn } }); }
  function hint(text) { return el('p', { className: 'hint', style: 'text-align:left;margin:0 0 6px', textContent: text }); }
  var modalClose = null;
  function modal(kids, onClose, wide) {
    var c = $('modalCard'); c.innerHTML = '';
    c.classList.toggle('wide', !!wide);
    kids.forEach(function (k) { if (k) c.appendChild(k); });
    $('modal').hidden = false; modalClose = onClose || null;
  }
  function closeModal() { $('modal').hidden = true; $('modalCard').innerHTML = ''; $('modalCard').classList.remove('wide'); var f = modalClose; modalClose = null; if (f) f(); }
  function confirmBox(text, yesLabel, yes, no) {
    modal([el('h2', { textContent: text }), el('div', { className: 'row' }, [btn('Cancel', function () { closeModal(); if (no) no(); }), btn(yesLabel, function () { closeModal(); yes(); }, 'primary')])]);
  }
  function show(name) { current = name; screens.forEach(function (s) { $(s).hidden = s !== name; }); log('screen', name); }
  function withTimeout(p, ms) { return Promise.race([p, new Promise(function (res) { setTimeout(function () { res(null); }, ms); })]); }
  function spaceLeft() {
    if (!navigator.storage || !navigator.storage.estimate) return Promise.resolve(null);
    return navigator.storage.estimate().then(function (e) { return { used: e.usage || 0, quota: e.quota || 0, free: (e.quota || 0) - (e.usage || 0) }; }).catch(function () { return null; });
  }
  var mb = function (n) { return Math.round(n / 1048576) + ' MB'; };
  // Warn before a big recording when the tablet is nearly full, so the work is not lost at the end.
  function warnIfFull() {
    return spaceLeft().then(function (s) {
      var inf = bridgeInfo(), tabletFree = inf && inf.freeMB != null ? inf.freeMB * 1048576 : null;
      var free = s ? s.free : null; if (tabletFree != null && (free == null || tabletFree < free)) free = tabletFree;
      if (free != null && free < 200 * 1048576) { log('WARN', 'low space: ' + mb(free) + ' free', true); toast('⚠ The tablet is almost full (' + mb(free) + ' left). Ask a grown-up to free some space, or this might not save.'); }
    });
  }

  // ---------- state ----------
  var P = null;          // open project
  var sel = null;        // selected item id
  var S = null;          // stop motion scene open in the studio
  var saveT = 0, lastSnapAt = 0, lastSnapData = '';
  function saveFail(e) { log('ERR', 'save failed: ' + errText(e), true); toast('⚠ That did not save. The tablet may be full. Ask a grown-up to open Fix-it on the first screen.'); }
  function saveNow() {
    clearTimeout(saveT); saveT = 0;
    if (!P) return Promise.resolve();
    var p = P;
    return putProject(p).then(function () { if (Date.now() - lastSnapAt > SNAP_EVERY && p.items.length) return takeSnap(p, 'auto'); }).catch(saveFail);
  }
  // Undo: the last 20 versions of the movie's plan, kept in memory while the movie is open.
  var undoStack = [], undoBase = '', undoAt = 0;
  function noteUndo(typing) {
    var now = planOf(P), t = Date.now();
    if (now === undoBase) return;
    if (undoBase && !(typing && t - undoAt < 1500)) {   // typing a name is one step, not one for every letter
      undoStack.push(undoBase); if (undoStack.length > 20) undoStack.shift(); }
    undoAt = typing ? t : 0; undoBase = now; undoUI();
  }
  function undoUI() { $('undoBtn').disabled = !undoStack.length; }
  function resetUndo() { undoStack = []; undoBase = P ? planOf(P) : ''; undoAt = 0; undoUI(); }
  function undoIds() {
    var ids = [];
    undoStack.concat(undoBase ? [undoBase] : []).forEach(function (d) { try { ids = ids.concat(blobIdsOfProject(JSON.parse(d))); } catch (e) {} });
    return ids;
  }
  function undo() {
    if (!P || !undoStack.length) return;
    if (playing) stopPlay(false);
    playTok++;
    var prev = undoStack.pop(), p = migrate(JSON.parse(prev)), at = playT;
    p.id = P.id; Object.keys(vids).forEach(dropVideo);
    P = p; undoBase = prev; undoAt = 0; cutMark = null;
    if (!sel || !item(sel)) sel = P.items.length ? P.items[0].id : null;
    $('movieName').value = P.name; undoUI(); renderEditor(); showAt(Math.min(at, totalDur()));
    clearTimeout(saveT); saveT = setTimeout(saveNow, 300); toast('Undone!');
  }
  $('undoBtn').addEventListener('click', undo);
  function save(typing) { noteUndo(typing === true); clearTimeout(saveT); saveT = setTimeout(saveNow, 300); }
  function item(id) { return P.items.filter(function (i) { return i.id === id; })[0]; }
  function itemDur(it) {
    if (it.type === 'video') return Math.max(0.1, (it.trimOut - it.trimIn) / (it.speed || 1));
    if (it.type === 'stop') return Math.max(0.1, it.frames.length / it.fps);
    return it.dur;
  }
  function layout() {
    var t = 0;
    return P.items.map(function (it) { var d = itemDur(it); var o = { it: it, start: t, dur: d }; t += d; return o; });
  }
  function totalDur() { return P.items.reduce(function (a, it) { return a + itemDur(it); }, 0); }
  function blobIdsOf(it) { var a = []; if (it.blobId) a.push(it.blobId); if (it.thumbId) a.push(it.thumbId); (it.frames || []).forEach(function (f) { a.push(f); }); return a; }
  function blobIdsOfProject(p) {
    var a = [];
    (p.items || []).forEach(function (it) { a = a.concat(blobIdsOf(it)); });
    (p.sfx || []).forEach(function (s) { if (s.blobId) a.push(s.blobId); });
    (p.songs || []).forEach(function (s) { if (s.blobId) a.push(s.blobId); });
    if (p.music && p.music.blobId) a.push(p.music.blobId);
    return a;
  }

  // ---------- restore points: copies of the movie's plan (not the pictures) to go back to ----------
  var SNAP_EVERY = 120000, SNAP_KEEP = 8;
  function planOf(p) { return JSON.stringify(p, function (k, v) { return k === 'updated' ? undefined : v; }); }
  function snapsFor(pid) { return allSnaps().then(function (l) { return l.filter(function (s) { return s.pid === pid; }).sort(function (a, b) { return b.at - a.at; }); }); }
  function takeSnap(p, why) {
    var data = planOf(p);
    if (data === lastSnapData) return Promise.resolve();
    lastSnapData = data; lastSnapAt = Date.now();
    var s = { id: uid(), pid: p.id, at: Date.now(), n: p.items.length, why: why || '', data: data };
    return tx('snaps', 'readwrite', function (st) { return st.put(s); }).then(function () { return pruneSnaps(p.id, SNAP_KEEP); }).catch(oops('restore point'));
  }
  function pruneSnaps(pid, keep) {
    return snapsFor(pid).then(function (l) {
      var extra = l.slice(keep), ids = {};
      if (!extra.length) return;
      return Promise.all(extra.map(function (s) {
        try { blobIdsOfProject(JSON.parse(s.data)).forEach(function (b) { ids[b] = 1; }); } catch (e) {}
        return delSnap(s.id);
      })).then(function () { return gcBlobs(Object.keys(ids)); });
    });
  }

  // ---------- filters and effects ----------
  var FILTERS = {
    'Black & white': { g: 'Looks', css: 'grayscale(1)' },
    'Old photo': { g: 'Looks', css: 'sepia(1)' },
    'Old film': { g: 'Looks', css: 'sepia(.8) contrast(1.2)', grain: true, spot: true },
    'Negative': { g: 'Looks', css: 'invert(1)' },
    'Super color': { g: 'Looks', css: 'saturate(2.4)' },
    'Night': { g: 'Looks', css: 'brightness(.55) saturate(.7) hue-rotate(200deg)' },
    'Dream blur': { g: 'Looks', css: 'blur(4px) brightness(1.1)' },
    'Punchy': { g: 'Looks', css: 'contrast(1.7)' },
    'Rainbow': { g: 'Looks', rainbow: true },
    'Alien': { g: 'Looks', css: 'hue-rotate(110deg) saturate(1.6)' },
    'Mirror': { g: 'Looks', mirror: true },
    'Light boost': { g: 'Lighting', css: 'brightness(1.25) contrast(1.08) saturate(1.1)' },
    'Fix a dark video': { g: 'Lighting', css: 'brightness(1.7) contrast(.92) saturate(1.15)' },
    'Bright': { g: 'Lighting', css: 'brightness(1.5)' },
    'Warm sunshine': { g: 'Lighting', css: 'sepia(.3) saturate(1.4) brightness(1.1)' },
    'Cool and calm': { g: 'Lighting', css: 'saturate(.85) brightness(1.05) hue-rotate(-10deg)' },
    'Spotlight': { g: 'Lighting', spot: true },
    'Wide screen': { g: 'Movie magic', over: 'wide' },
    'VHS tape': { g: 'Movie magic', css: 'saturate(1.5) contrast(1.1)', over: 'vhs' },
    'Security camera': { g: 'Movie magic', css: 'grayscale(1) contrast(1.25) brightness(1.1)', over: 'cctv' }
  };
  Art.fx.forEach(function (f) { FILTERS[f.label] = { g: 'Flying effects', fx: f.id }; });
  function activeFilters(it, local) {
    return (it.filters || []).filter(function (f) { return local >= f.from && local < f.to; });
  }
  function drawOver(g, kind, t) {
    g.save();
    if (kind === 'wide') { g.fillStyle = '#000'; g.fillRect(0, 0, W, H * 0.125); g.fillRect(0, H * 0.875, W, H * 0.125); }
    else {
      g.fillStyle = kind === 'vhs' ? 'rgba(0,0,0,.16)' : 'rgba(0,0,0,.22)';
      for (var y = 0; y < H; y += 6) g.fillRect(0, y, W, 2);
      if (kind === 'vhs') { var by = (t * 90) % (H + 60) - 60; g.fillStyle = 'rgba(255,255,255,.12)'; g.fillRect(0, by, W, 26); g.fillStyle = 'rgba(255,0,80,.10)'; g.fillRect(0, by + 26, W, 8); }
      g.font = 'bold 28px monospace'; g.textBaseline = 'top'; g.fillStyle = '#fff'; g.textAlign = 'left';
      if (kind === 'vhs') g.fillText('PLAY ▶  ' + fmt(t), 34, 28);
      else { g.fillText('CAM 1   00:' + (t < 600 ? '0' : '') + fmt(t), 34, 28); if (t % 1 < 0.6) { g.fillStyle = '#ff3b3b'; g.beginPath(); g.arc(W - 110, 43, 10, 0, Math.PI * 2); g.fill(); g.fillText('REC', W - 90, 28); } }
    }
    g.restore();
  }
  // How bright (and how loud) a clip is at this moment: 0 is all faded out, 1 is normal.
  function fadeK(it, local, dur) {
    var a = it.fadeIn || 0, b = it.fadeOut || 0, k = 1;
    if (a + b > dur) { var q = dur / (a + b); a *= q; b *= q; }
    if (a) k = Math.min(k, local / a);
    if (b) k = Math.min(k, (dur - local) / b);
    return clamp(k, 0, 1);
  }
  // A sticker with no times shows for the whole clip.
  function stOn(st, local) { return st.from == null || (local >= st.from && local < st.to); }

  // ---------- drawing ----------
  var stage = $('stage'), ctx = stage.getContext('2d');
  function drawFit(g, src, sw, sh) {
    if (!sw || !sh) return;
    var k = Math.min(W / sw, H / sh), dw = sw * k, dh = sh * k;
    g.drawImage(src, (W - dw) / 2, (H - dh) / 2, dw, dh);
  }
  // Fonts packed into the app (fonts/), so they look the same on every tablet. Name on the button: [file, family].
  var FONTS = { 'Plain': null, 'Fun': 'fun', 'Comic': 'comic', 'Chunky': 'chunky', 'Fancy': 'fancy', 'Handwriting': 'hand', 'Typewriter': 'typewriter', 'Video game': 'arcade', 'Space': 'space', 'Spooky': 'spooky' };
  function fam(name) { return FONTS[name] ? '"LCA ' + FONTS[name] + '", sans-serif' : 'sans-serif'; }
  function loadFonts() {
    if (!window.FontFace || !document.fonts) return Promise.resolve();
    return Promise.all(Object.keys(FONTS).filter(function (k) { return FONTS[k]; }).map(function (k) {
      var f = new FontFace('LCA ' + FONTS[k], 'url(fonts/' + FONTS[k] + '.woff2)', { weight: '100 900' });
      return f.load().then(function (x) { document.fonts.add(x); }).catch(function () { log('WARN', 'the ' + k + ' font did not load'); });
    }));
  }
  function fontRow(d, onPick) {
    var row = el('div', { className: 'chips' });
    Object.keys(FONTS).forEach(function (name) {
      var b = btn(name, function () { d.font = name; Array.prototype.forEach.call(row.children, function (x) { x.classList.toggle('on', x === b); }); if (onPick) onPick(); }, (d.font || 'Plain') === name ? 'on' : '');
      b.style.fontFamily = fam(name); row.appendChild(b);
    });
    return row;
  }
  function fitFont(g, lines, size, weight, ff) {
    ff = ff || 'sans-serif';
    lines.forEach(function (l) { while (size > 22) { g.font = weight + size + 'px ' + ff; if (g.measureText(l).width < W - 80) break; size -= 4; } });
    g.font = weight + size + 'px ' + ff;
    return size;
  }
  var MOVES = ['Still', 'Zoom in', 'Slide up', 'Bounce', 'Typing'];
  function drawTitle(g, it, local, dur) {
    if (local == null) { local = 1e3; dur = 1e4; }
    if (it.count) { drawCount(g, it, local, dur); return; }
    if (it.page) { drawCredits(g, it, local, dur); return; }
    var ff = fam(it.font);
    g.fillStyle = it.bg; g.fillRect(0, 0, W, H);
    g.save();
    g.fillStyle = it.color; g.textAlign = 'center'; g.textBaseline = 'middle';
    var lines = String(it.text || '').split('\n').slice(0, 6), head = String(it.head || '');
    var k = clamp(local / Math.min(1, dur / 3), 0, 1), ez = 1 - Math.pow(1 - k, 3);
    if (playing || scrubbing) {
      if (it.move === 'Zoom in') { var z = 0.8 + 0.25 * clamp(local / dur, 0, 1); g.translate(W / 2, H / 2); g.scale(z, z); g.translate(-W / 2, -H / 2); }
      else if (it.move === 'Slide up') g.translate(0, (1 - ez) * H * 0.8);
      else if (it.move === 'Bounce') g.translate(0, -Math.abs(Math.cos(k * Math.PI * 2.5)) * (1 - k) * H * 0.55);
      else if (it.move === 'Typing') {
        var all = lines.join('').length, left = Math.floor(all * clamp(local / Math.max(0.5, dur * 0.6), 0, 1));
        var shown = lines.map(function (l) { var c = l.slice(0, Math.max(0, left)); left -= l.length; return c; });
      }
    }
    var size = lines.length > 2 ? 58 : head ? 72 : 84, hs = 0, top = H / 2;
    if (head) { hs = fitFont(g, [head.toUpperCase()], 40, '', ff); g.globalAlpha = 0.85; top = H / 2 + hs * 0.8; }
    size = fitFont(g, lines, size, 'bold ', ff);
    var block = lines.length * size * 1.2;
    if (head) {
      g.font = hs + 'px ' + ff;
      g.fillText(head.toUpperCase(), W / 2, top - block / 2 - hs * 0.9);
      g.globalAlpha = 1; g.font = 'bold ' + size + 'px ' + ff;
    }
    (shown || lines).forEach(function (l, i) { g.fillText(l, W / 2, top + (i - (lines.length - 1) / 2) * size * 1.2); });
    g.restore();
  }
  // Old movie countdown: one number for each second.
  function drawCount(g, it, local, dur) {
    var t = local >= dur ? 0 : local, n = Math.max(1, Math.ceil(dur - t - 0.001)), part = 1 - ((dur - t) - Math.floor(dur - t - 0.001));
    g.save();
    g.fillStyle = '#e8dfc8'; g.fillRect(0, 0, W, H);
    g.fillStyle = 'rgba(60,40,30,.28)'; g.beginPath(); g.moveTo(W / 2, H / 2); g.arc(W / 2, H / 2, W, -Math.PI / 2, -Math.PI / 2 + part * Math.PI * 2); g.closePath(); g.fill();
    g.strokeStyle = '#3a2a20'; g.lineWidth = 5;
    g.beginPath(); g.moveTo(0, H / 2); g.lineTo(W, H / 2); g.moveTo(W / 2, 0); g.lineTo(W / 2, H); g.stroke();
    [200, 175].forEach(function (r) { g.beginPath(); g.arc(W / 2, H / 2, r, 0, Math.PI * 2); g.stroke(); });
    g.fillStyle = '#3a2a20'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = 'bold 260px ' + fam('Fun'); g.fillText(String(n), W / 2, H / 2 + 14);
    g.restore();
  }
  // The credits page: a ready-made page with places to fill in. It sits still or rolls up like at the end of a real movie.
  var LOOKS = {
    'Movie theater': { bg: '#000000', color: '#ffffff', head: '#ffd23f', font: 'Plain' },
    'Party': { bg: '#cf2f72', color: '#ffffff', head: '#ffe9a6', font: 'Fun', dots: ['#ffd23f', '#4de1c1', '#ffffff', '#6c4cf1'] },
    'Storybook': { bg: '#fff3d6', color: '#5a3a22', head: '#a3182f', font: 'Handwriting', frame: '#a3182f' },
    'Space': { bg: '#0b1030', color: '#ffffff', head: '#4de1c1', font: 'Space', dots: ['#ffffff', '#cfe3ff'], tiny: true },
    'Spooky': { bg: '#12081c', color: '#c8ff9e', head: '#ff8a3d', font: 'Spooky' }
  };
  function drawCredits(g, it, local, dur) {
    var L = LOOKS[it.page.look] || LOOKS['Movie theater'], ff = fam(it.font || L.font), seed = 7, i;
    g.save();
    g.fillStyle = L.bg; g.fillRect(0, 0, W, H);
    if (L.dots) for (i = 0; i < 60; i++) {
      seed = (seed * 16807) % 2147483647; var dx = seed % W; seed = (seed * 16807) % 2147483647; var dy = seed % H;
      g.fillStyle = L.dots[i % L.dots.length]; g.globalAlpha = 0.8; g.beginPath(); g.arc(dx, dy, L.tiny ? 1 + i % 3 : 5 + i % 6, 0, Math.PI * 2); g.fill();
    }
    g.globalAlpha = 1;
    if (L.frame) { g.strokeStyle = L.frame; g.lineWidth = 6; g.strokeRect(24, 24, W - 48, H - 48); g.lineWidth = 2; g.strokeRect(36, 36, W - 72, H - 72); }
    var out = [], y = 0;
    it.page.rows.forEach(function (r) {
      var lines = String(r.t || '').split('\n').map(function (x) { return x.trim(); }).filter(Boolean); if (!lines.length) return;
      if (r.h) { out.push({ s: r.h, size: 26, y: y + 16, head: true }); y += 36; }
      var big = r.big ? 64 : 42;
      lines.forEach(function (l) { out.push({ s: l, size: big, y: y + big * 0.6 }); y += big * 1.2; });
      y += 26;
    });
    y = Math.max(1, y - 26);
    g.textAlign = 'center'; g.textBaseline = 'middle';
    var room = H - 110, k = 1, top;
    if (it.page.roll && (playing || scrubbing)) { top = H - (H + y) * clamp(local / dur, 0, 1); }
    else { k = Math.min(1, room / y); top = (H - y * k) / 2; }
    g.translate(W / 2, top); g.scale(k, k);
    out.forEach(function (o) {
      var sz = o.size; g.fillStyle = o.head ? L.head : L.color;
      do { g.font = (o.head ? '' : 'bold ') + sz + 'px ' + ff; if (g.measureText(o.s).width * k < W - 120) break; sz -= 3; } while (sz > 14);
      g.fillText(o.s, 0, o.y);
    });
    g.restore();
  }
  // ---------- stickers (all drawn by the app; emoji come from the tablet's own font) ----------
  var EMOJI = {
    'Faces': ['😎', '🤣', '😱', '😍', '🤪', '😴', '🥳', '😇', '🤓', '😡', '🥶', '🤯', '😭', '🤫'],
    'Cats and pets': ['🐱', '😺', '😹', '😻', '🙀', '😼', '🐾', '🐶', '🐰', '🦊', '🐼', '🦄', '🦖', '🐸'],
    'Clothes': ['👑', '🎩', '🧢', '👒', '🕶', '👓', '🎀', '👗', '👔', '🧣', '🧤', '👟', '👠', '💍'],
    'Fun stuff': ['💥', '❤️', '⭐', '🔥', '💧', '💤', '🎈', '🌈', '⚡', '👻', '🍕', '🎵', '❓', '❗', '💬', '🏆']
  };
  function stickerLabel(st) {
    if (st.kind === 'eyes') return '👀 Googly eyes';
    if (st.kind === 'bubble') return '💬 ' + st.text;
    if (st.kind === 'pow') return '💥 ' + st.text;
    if (st.kind === 'banner') return '📰 ' + (st.label || 'Banner') + (st.text ? ': ' + st.text : '');
    if (st.kind === 'art') { var a = Art.stickers.filter(function (x) { return x.id === st.art; })[0]; return a ? a.label : 'Sticker'; }
    return st.ch || 'Sticker';
  }
  function drawBanner(g, st, t) {
    var h = H * 0.13, top = st.pos === 'top' ? H * 0.05 : H - h - H * 0.06, fs = h * 0.5;
    var lab = String(st.label || ''), txt = String(st.text || '');
    g.save();
    g.textBaseline = 'middle'; g.textAlign = 'left';
    g.fillStyle = 'rgba(12,12,34,.9)'; g.fillRect(0, top, W, h);
    var ff = fam(st.font);
    g.font = 'bold ' + fs + 'px ' + ff;
    var lw = lab ? g.measureText(lab).width + fs * 1.2 : 0;
    g.save();
    g.beginPath(); g.rect(lw, top, W - lw, h); g.clip();
    g.fillStyle = '#fff'; g.font = (fs * 0.92) + 'px ' + ff;
    var tw = g.measureText(txt).width, room = W - lw - fs, x = lw + fs * 0.5;
    if (tw > room) x = W - (t * 130) % (tw + W - lw);       // too long to fit: slide it along like a news ticker
    g.fillText(txt, x, top + h / 2);
    g.restore();
    if (lab) {
      g.fillStyle = st.color || '#e63946'; g.fillRect(0, top, lw, h);
      g.fillStyle = '#fff'; g.font = 'bold ' + fs + 'px ' + ff; g.fillText(lab, fs * 0.6, top + h / 2);
    }
    g.restore();
  }
  function drawSticker(g, st, t) {
    if (st.kind === 'banner') { drawBanner(g, st, t); return; }
    var sz = st.size || 140, x = 0, y = 0;
    g.save();
    g.translate(st.x * W, st.y * H);
    if (st.rot) g.rotate(st.rot);
    g.lineJoin = 'round';
    if (st.kind === 'art') Art.drawSticker(g, st.art, sz, t);
    else if (st.kind === 'eyes') {
      var r = sz * 0.3;
      [-1, 1].forEach(function (side, i) {
        var cx = x + side * r * 1.05, ang = t * 7 + i * 1.3;
        g.beginPath(); g.arc(cx, y, r, 0, Math.PI * 2); g.fillStyle = '#fff'; g.fill(); g.lineWidth = Math.max(3, r * 0.12); g.strokeStyle = '#111'; g.stroke();
        g.beginPath(); g.arc(cx + Math.cos(ang) * r * 0.4, y + Math.abs(Math.sin(ang * 1.7)) * r * 0.45, r * 0.45, 0, Math.PI * 2); g.fillStyle = '#111'; g.fill();
      });
    } else if (st.kind === 'bubble' || st.kind === 'pow') {
      var fs = Math.max(16, sz * 0.3), txt = String(st.text || '');
      g.font = 'bold ' + fs + 'px ' + fam(st.font); g.textAlign = 'center'; g.textBaseline = 'middle';
      var w = Math.max(fs * 2, g.measureText(txt).width + fs * 1.4), h = fs * 2.1;
      g.beginPath();
      if (st.kind === 'pow') {
        var n = 14, rx = w * 0.72, ry = h * 1.05;
        for (var k = 0; k < n * 2; k++) { var a = Math.PI * k / n, q = k % 2 ? 0.72 : 1; g[k ? 'lineTo' : 'moveTo'](x + Math.cos(a) * rx * q, y + Math.sin(a) * ry * q); }
        g.closePath(); g.fillStyle = '#ffd23f'; g.fill(); g.lineWidth = 5; g.strokeStyle = '#e63946'; g.stroke();
        g.fillStyle = '#e63946';
      } else {
        var rr = h / 2, l = x - w / 2, tp = y - h / 2;
        g.moveTo(l + rr, tp); g.lineTo(l + w - rr, tp); g.arc(l + w - rr, y, rr, -Math.PI / 2, Math.PI / 2);
        g.lineTo(x + fs * 0.2, tp + h); g.lineTo(x - fs * 0.6, tp + h + fs * 0.9); g.lineTo(x - fs * 0.5, tp + h); g.lineTo(l + rr, tp + h); g.arc(l + rr, y, rr, Math.PI / 2, Math.PI * 1.5);
        g.closePath(); g.fillStyle = '#fff'; g.fill(); g.lineWidth = 5; g.strokeStyle = '#111'; g.stroke();
        g.fillStyle = '#111';
      }
      g.fillText(txt, x, y + fs * 0.05);
    } else {
      g.font = sz + 'px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#fff';
      g.fillText(st.ch || '⭐', x, y);
    }
    g.restore();
  }
  var grainSeed = 1;
  function drawItem(seg, local, t) {
    var it = seg.it, fl = activeFilters(it, local);
    var css = [], mirror = false, grain = false, spot = false, fxs = [], overs = [];
    fl.forEach(function (f) {
      var d = FILTERS[f.name]; if (!d) return;
      if (d.css) css.push(d.css);
      if (d.rainbow) css.push('hue-rotate(' + Math.floor((t * 180) % 360) + 'deg) saturate(1.5)');
      if (d.mirror) mirror = true;
      if (d.grain) grain = true;
      if (d.spot) spot = true;
      if (d.over && overs.indexOf(d.over) < 0) overs.push(d.over);
      if (d.fx && fxs.indexOf(d.fx) < 0) fxs.push(d.fx);
    });
    ctx.save();
    ctx.filter = 'none';
    ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H);
    var Td = Math.min(0.4, seg.dur / 3), kin = clamp(local / Td, 0, 1), kout = clamp((seg.dur - local) / Td, 0, 1), over = null;
    // A clip can have its own way of coming in; otherwise it uses the movie's.
    var tr = playing ? (it.trans || P.trans || 'None') : 'None', first = seg.start < 0.001;
    if (tr === 'Fade') over = ['#000', 1 - Math.min(kin, kout)];
    else if (!first && kin < 1) {
      var ez = 1 - (1 - kin) * (1 - kin);
      if (tr === 'Flash') over = ['#fff', 1 - kin];
      else if (tr === 'Slide') ctx.translate((1 - ez) * W, 0);
      else if (tr === 'Drop') ctx.translate(0, -(1 - ez) * H);
      else if (tr === 'Zoom') { ctx.translate(W / 2, H / 2); ctx.scale(0.3 + 0.7 * ez, 0.3 + 0.7 * ez); ctx.translate(-W / 2, -H / 2); ctx.globalAlpha = kin; }
      else if (tr === 'Spin') { ctx.translate(W / 2, H / 2); ctx.rotate((1 - ez) * -1.2); ctx.scale(0.2 + 0.8 * ez, 0.2 + 0.8 * ez); ctx.translate(-W / 2, -H / 2); }
    }
    ctx.beginPath(); ctx.rect(0, 0, W, H); ctx.clip();
    // The picture itself gets the colour filters; stickers and flying effects are drawn plain on top (much faster).
    ctx.save();
    ctx.filter = css.length ? css.join(' ') : 'none';
    if (mirror) { ctx.translate(W, 0); ctx.scale(-1, 1); }
    var z = it.zoom || 1;
    if (z > 1) { ctx.translate(W / 2 - (it.panX || 0) * (z - 1) * W / 2, H / 2 - (it.panY || 0) * (z - 1) * H / 2); ctx.scale(z, z); ctx.translate(-W / 2, -H / 2); }
    if (it.type === 'title') drawTitle(ctx, it, local, seg.dur);
    else if (it.type === 'stop') {
      var n = it.frames.length, pos = local * it.fps, idx = clamp(Math.floor(pos), 0, n - 1);
      var im = imgFor(it.frames[idx]), nx = idx + 1 < n ? imgFor(it.frames[idx + 1]) : null;
      if (im.complete && im.naturalWidth) lastGood[it.id] = im; else im = lastGood[it.id];   // while the next photo loads, keep showing the last one
      if (im) drawFit(ctx, im, im.naturalWidth, im.naturalHeight);
      if (it.slide && nx && nx.complete && nx.naturalWidth) {
        var left = (idx + 1 - pos) / it.fps;                 // seconds until the next photo: blend into it at the end
        if (left < 0.5) { var ga = ctx.globalAlpha; ctx.globalAlpha = ga * (1 - left / 0.5); drawFit(ctx, nx, nx.naturalWidth, nx.naturalHeight); ctx.globalAlpha = ga; }
      }
    } else if (it.type === 'video') {
      var v = vids[it.id];
      if (v && v.readyState >= 2) drawFit(ctx, v, v.videoWidth, v.videoHeight);
    }
    ctx.restore();
    fxs.forEach(function (k) { try { Art.drawFx(ctx, k, t, W, H); } catch (e) {} });
    (it.stickers || []).forEach(function (st) { if (stOn(st, local)) drawSticker(ctx, st, t); });
    ctx.restore();
    if (over && over[1] > 0.005) { ctx.save(); ctx.globalAlpha = over[1]; ctx.fillStyle = over[0]; ctx.fillRect(0, 0, W, H); ctx.restore(); }
    if (grain) {
      ctx.save();
      for (var i = 0; i < 90; i++) {
        grainSeed = (grainSeed * 16807) % 2147483647;
        var x = grainSeed % W; grainSeed = (grainSeed * 16807) % 2147483647; var y = grainSeed % H;
        ctx.fillStyle = i % 3 ? 'rgba(255,255,255,.12)' : 'rgba(0,0,0,.18)';
        ctx.fillRect(x, y, i % 9 === 0 ? 1 : 2, i % 9 === 0 ? 40 : 2);
      }
      ctx.restore();
    }
    if (spot) {
      ctx.save();
      var gr = ctx.createRadialGradient(W / 2, H / 2, H * 0.35, W / 2, H / 2, H * 0.8);
      gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(1, 'rgba(0,0,0,.6)');
      ctx.fillStyle = gr; ctx.fillRect(0, 0, W, H);
      ctx.restore();
    }
    overs.forEach(function (k) { drawOver(ctx, k, t); });
    // Clip fades show while playing or sliding, so a paused clip never looks like an empty black screen.
    if ((it.fadeIn || it.fadeOut) && (playing || scrubbing)) {
      var fk = fadeK(it, local, seg.dur);
      if (fk < 0.995) { ctx.save(); ctx.globalAlpha = 1 - fk; ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H); ctx.restore(); }
    }
  }
  function segAt(t, L) {
    L = L || layout();
    for (var i = 0; i < L.length; i++) if (t < L[i].start + L[i].dur) return L[i];
    return L[L.length - 1] || null;
  }
  function blank(msg) {
    ctx.filter = 'none'; ctx.fillStyle = '#2b1a30'; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#e9c9dc'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.font = '28px sans-serif';
    ctx.fillText(msg, W / 2, H / 2);
  }

  // ---------- video elements ----------
  var vids = {};
  function ensureVideo(it) {
    if (vids[it.id]) return vids[it.id];
    var v = document.createElement('video');
    v.playsInline = true; v.preload = 'auto'; v.muted = false;
    vids[it.id] = v;
    urlFor(it.blobId).then(function (u) { if (u) v.src = u; else log('ERR', 'a video clip has no data any more', true); });
    return v;
  }
  function dropVideo(id) { var v = vids[id]; if (v) { try { v.pause(); v.removeAttribute('src'); v.load(); } catch (e) {} delete vids[id]; delete vidNodes[id]; } }
  // A small tablet can only play a few videos at once, so only the clip showing and the next one stay loaded.
  function trimVideos(keep) {
    var ks = Object.keys(vids);
    if (ks.length <= 3) return;
    ks.forEach(function (k) { if (keep.indexOf(k) < 0) dropVideo(k); });
  }
  function pauseAllVideos() { Object.keys(vids).forEach(function (k) { try { vids[k].pause(); } catch (e) {} }); }

  // ---------- audio ----------
  var actx = null, master = null, speaker = null, recDest = null, vidNodes = {}, decoded = {};
  function audio() {
    if (!actx) {
      var AC = window.AudioContext || window.webkitAudioContext;
      actx = new AC();
      master = actx.createGain();
      speaker = actx.createGain();
      master.connect(speaker); speaker.connect(actx.destination);
    }
    if (actx.state !== 'running') { try { var p = actx.resume(); if (p && p.catch) p.catch(function () {}); } catch (e) {} }
    return actx;
  }
  function hookVideo(it) {
    var v = ensureVideo(it);
    if (!vidNodes[it.id]) {
      try {
        var g = audio().createGain();
        audio().createMediaElementSource(v).connect(g); g.connect(master);
        vidNodes[it.id] = g;
      } catch (e) {}
    }
    if (vidNodes[it.id]) vidNodes[it.id].gain.value = it.mute ? 0 : (it.vol == null ? 1 : it.vol);
    return v;
  }
  function isSong(s) { return !!s.music; }
  function syncBuf(s) {
    if (s.kind === 'builtin') { try { return LCASounds.get(audio(), isSong(s) ? 'music' : 'sfx', s.name); } catch (e) { return null; } }
    if (s.kind === 'pack') return decoded['p:' + s.path] || null;
    return decoded[s.blobId] || null;
  }
  function bufferFor(s) {
    var b = syncBuf(s);
    if (b || s.kind === 'builtin') return Promise.resolve(b);
    var key = s.kind === 'pack' ? 'p:' + s.path : s.blobId;
    var src = s.kind === 'pack' ? fetch(s.path).then(function (r) { return r.arrayBuffer(); }) : getBlob(s.blobId).then(function (bl) { if (!bl) throw new Error('sound data is missing'); return bl.arrayBuffer(); });
    return src.then(function (ab) {
      return new Promise(function (res) { audio().decodeAudioData(ab, function (d) { decoded[key] = d; res(d); }, function () { res(null); }); });
    }).catch(function (e) { log('ERR', 'sound (' + s.kind + '): ' + errText(e)); return null; });
  }
  function playOnce(s) { bufferFor(s).then(function (b) { if (!b) return; var n = audio().createBufferSource(); n.buffer = b; n.connect(speaker); n.start(); }); }

  // ---------- playback ----------
  var playing = false, playT = 0, t0 = 0, raf = 0, nodes = [], activeVid = null, onEnd = null;
  var clockMode = 'audio', wall0 = 0, stall = { t: 0, at: 0 };
  function setTimeUI(t) {
    var tot = totalDur();
    $('timeLbl').textContent = fmt(t) + ' / ' + fmt(tot);
    if (!scrubbing) $('scrub').value = tot ? Math.round(1000 * t / tot) : 0;
    var h = $('sfxAt'); if (h) h.textContent = 'Tap to hear, + to add at ' + fmt1(t);
    var m = $('musAt'); if (m) m.textContent = 'Tap to hear, + to add starting at ' + fmt1(t);
  }
  // Get every sound ready, but never let one bad sound stop the movie from playing.
  function prepAudio() {
    var list = (P.sfx || []).concat(P.songs || []).map(function (s) { return bufferFor(s); });
    return withTimeout(Promise.all(list), 6000);
  }
  function scheduleAudio(from) {
    var a = audio(), now = a.currentTime, tot = totalDur();
    (P.sfx || []).forEach(function (s) {
      var b = syncBuf(s);
      if (!b || s.at + b.duration <= from || s.at >= tot) return;
      var n = a.createBufferSource(), g = a.createGain();
      n.buffer = b; g.gain.value = s.vol == null ? 1 : s.vol; n.connect(g); g.connect(master);
      if (s.at >= from) n.start(now + (s.at - from)); else n.start(now, from - s.at);
      nodes.push(n);
    });
    // Each song plays only on its own part of the movie, with its own fades.
    (P.songs || []).forEach(function (s) {
      var b = syncBuf(s); if (!b) return;
      var a0 = Math.max(0, s.from || 0), a1 = Math.min(tot, s.to == null ? tot : s.to), len = a1 - a0;
      if (len < 0.2 || a1 <= from + 0.02) return;
      var vol = s.vol == null ? 0.5 : s.vol, FI = s.fadeIn ? Math.min(3, len / 3) : 0, FO = s.fadeOut === false ? 0.05 : Math.min(3, len / 3);
      var level = function (t) {
        var k = 1;
        if (FI && t < a0 + FI) k = Math.min(k, (t - a0) / FI);
        if (t > a1 - FO) k = Math.min(k, (a1 - t) / FO);
        return Math.max(0.0001, vol * Math.max(0, k));
      };
      var st = Math.max(from, a0), at = function (t) { return now + (t - from); };
      var m = a.createBufferSource(), mg = a.createGain();
      m.buffer = b; m.loop = true; m.connect(mg); mg.connect(master);
      mg.gain.setValueAtTime(level(st), at(st));
      if (FI && st < a0 + FI) mg.gain.linearRampToValueAtTime(level(a0 + FI), at(a0 + FI));
      var fo = Math.max(st, a1 - FO);
      mg.gain.setValueAtTime(level(fo), at(fo));
      mg.gain.linearRampToValueAtTime(0.0001, at(a1));
      m.start(at(st), (st - a0) % b.duration);
      m.stop(at(a1) + 0.05);
      nodes.push(m);
    });
  }
  function stopAudioNodes() { nodes.forEach(function (n) { try { n.stop(); } catch (e) {} }); nodes = []; }
  var playTok = 0, curSegId = null, lastSeek = 0, stats = null;
  // Get a video clip standing ready at the right spot, so it starts at once when its turn comes.
  function cue(it, local) {
    var v = hookVideo(it), want = it.trimIn + local * (it.speed || 1);
    return withTimeout(new Promise(function (res) {
      var ready = function () { if (v.readyState >= 3) res(true); else v.addEventListener('canplay', function () { res(true); }, { once: true }); };
      var go = function () {
        if (Math.abs(v.currentTime - want) < 0.03) { ready(); return; }
        v.addEventListener('seeked', ready, { once: true });
        try { v.currentTime = want; } catch (e) { res(false); }
      };
      if (v.readyState >= 1) go(); else { v.addEventListener('loadedmetadata', go, { once: true }); v.addEventListener('error', function () { res(false); }, { once: true }); }
    }), 4000);
  }
  // Start the first clip's video and wait until its picture really moves; only then does the movie's clock start.
  function rollFirst(from) {
    var seg = segAt(from), it = seg && seg.it;
    if (!it || it.type !== 'video') return Promise.resolve(from);
    var local = Math.max(0, from - seg.start), v = hookVideo(it), sp = it.speed || 1, tok = playTok;
    return cue(it, local).then(function () {
      if (tok !== playTok) return from;
      setClipGain(it, local, seg.dur);
      v.playbackRate = sp;
      var c0 = v.currentTime, pr = v.play(); if (pr && pr.catch) pr.catch(function () {});
      return withTimeout(new Promise(function (res) { (function look() { if (tok !== playTok || v.currentTime > c0 + 0.001) res(true); else setTimeout(look, 15); })(); }), 2000);
    }).then(function () {
      if (tok !== playTok) { try { v.pause(); } catch (e) {} return from; }
      activeVid = it.id;
      return clamp(seg.start + (v.currentTime - it.trimIn) / sp, from, from + 0.5);
    });
  }
  function setClipGain(it, local, dur) {
    var n = vidNodes[it.id]; if (n) n.gain.value = (it.mute ? 0 : (it.vol == null ? 1 : it.vol)) * fadeK(it, local, dur);
  }
  // Keep a video in step with the movie: small slips are caught up by playing a touch faster or slower, and only big ones by jumping
  // (jumping again and again is what makes a slow tablet stutter and drift).
  function keepInStep(v, want, sp) {
    if (v.seeking || v.readyState < 2) return;
    var lag = (want - v.currentTime) / sp, np = performance.now(), rate = sp;
    if (stats && Math.abs(lag) > stats.slip) stats.slip = Math.abs(lag);
    if (Math.abs(lag) > 1 && np - lastSeek > 2000) { lastSeek = np; try { v.currentTime = want + 0.1 * sp; } catch (e) {} if (stats) stats.jumps++; }
    else if (Math.abs(lag) > 0.08 || (v.playbackRate !== sp && Math.abs(lag) > 0.03)) rate = sp * (lag > 0 ? 1.1 : 0.9);
    if (Math.abs(v.playbackRate - rate) > 0.001) v.playbackRate = rate;
    if (v.paused && !v.ended) { var p = v.play(); if (p && p.catch) p.catch(function () {}); }
  }
  function play(from, done) {
    if (!P.items.length) { toast('Add a clip first!'); return Promise.resolve(); }
    var tot = totalDur();
    if (from >= tot - 0.05) from = 0;
    audio(); stopMusicPreview();
    var tok = ++playTok;
    pauseAllVideos(); activeVid = null;
    return prepAudio().then(function () { return tok === playTok && P ? rollFirst(from) : from; }).then(function (f2) {
      if (tok !== playTok || !P) return;
      from = f2; stats = { n: 0, t: performance.now(), slip: 0, jumps: 0, slow: 0, last: performance.now() };
      playing = true; onEnd = done || null; $('playBtn').textContent = '⏸';
      clockMode = 'audio'; t0 = audio().currentTime - from; stall = { t: from, at: performance.now() };
      try { scheduleAudio(from); } catch (e) { log('ERR', 'sound plan: ' + errText(e), true); }
      curSegId = null; lastSeek = 0;
      tick();
    });
  }
  // The movie follows the sound clock. If the tablet's sound gets stuck (it can after sleeping), follow the ordinary clock instead of freezing.
  function clockNow() {
    var np = performance.now();
    if (clockMode === 'wall') {
      var w = (np - wall0) / 1000;
      // The sound is moving again: put every sound back in its right place and follow the sound clock once more.
      if (actx.currentTime > stall.wall + 0.05) {
        log('info', 'the sound clock is back');
        stopAudioNodes(); clockMode = 'audio'; t0 = actx.currentTime - w; stall = { t: w, at: np };
        try { scheduleAudio(w); } catch (e) {}
      }
      return w;
    }
    var t = actx.currentTime - t0;
    if (t > stall.t + 0.005) { stall.t = t; stall.at = np; }
    else if (np - stall.at > 800) {
      log('WARN', 'the sound clock is stuck (' + actx.state + '); playing by the ordinary clock', true);
      try { actx.resume(); } catch (e) {}
      clockMode = 'wall'; wall0 = np - t * 1000; stall.wall = actx.currentTime;
    }
    return t;
  }
  function tick() {
    if (!playing) return;
    var t = clockNow(), L = layout(), tot = totalDur();
    if (t >= tot) { stopPlay(true); return; }
    playT = t;
    var seg = segAt(t, L), local = t - seg.start;
    if (curSegId !== seg.it.id) {
      // A new clip is starting: get the next video ready and let go of the ones that are not needed.
      curSegId = seg.it.id;
      var nxt = L[L.indexOf(seg) + 1], keep = [seg.it.id];
      if (nxt && nxt.it.type === 'video') { cue(nxt.it, 0); keep.push(nxt.it.id); }
      trimVideos(keep);
    }
    if (seg.it.type === 'video') {
      var v = hookVideo(seg.it), sp = seg.it.speed || 1, want = seg.it.trimIn + local * sp;
      setClipGain(seg.it, local, seg.dur);
      if (activeVid !== seg.it.id) {
        pauseAllVideos(); activeVid = seg.it.id;
        v.playbackRate = sp;
        if (Math.abs(v.currentTime - want) > 0.12 * sp) { try { v.currentTime = want; } catch (e) {} }
        lastSeek = performance.now();
        var pr = v.play(); if (pr && pr.catch) pr.catch(function () {});
      } else keepInStep(v, want, sp);
    } else if (activeVid) { pauseAllVideos(); activeVid = null; }
    try { drawItem(seg, local, t); } catch (e) { log('ERR', 'draw: ' + errText(e)); }
    setTimeUI(t);
    if (stats) { var nw = performance.now(); stats.n++; if (nw - stats.last > 100) stats.slow++; stats.last = nw; }
    raf = requestAnimationFrame(tick);
  }
  function stopPlay(finished) {
    if (!playing) return;
    playing = false; cancelAnimationFrame(raf); stopAudioNodes(); pauseAllVideos(); activeVid = null;
    if (stats) {
      var secs = (performance.now() - stats.t) / 1000;
      if (secs > 2) log('info', 'played ' + fmt1(secs) + ': ' + Math.round(stats.n / secs) + ' pictures a second, ' + stats.slow + ' slow ones, video slipped ' + stats.slip.toFixed(2) + 's at most, ' + stats.jumps + ' jumps');
      stats = null;
    }
    $('playBtn').textContent = '▶';
    if (finished) playT = totalDur();
    var f = onEnd; onEnd = null;
    if (f) f(finished);
    else if (finished) { playT = 0; showAt(0); }
  }
  // Show one moment while paused.
  var showTok = 0;
  function showAt(t) {
    if (!P) return;
    var tok = ++showTok, L = layout();
    playT = clamp(t, 0, totalDur()); setTimeUI(playT);
    if (!L.length) { blank('Add your first clip below'); return; }
    var seg = segAt(Math.min(playT, totalDur() - 0.001), L), local = clamp(playT - seg.start, 0, seg.dur - 0.001);
    var paint = function () { if (tok === showTok && !playing) { try { drawItem(seg, local, playT); } catch (e) { log('ERR', 'draw: ' + errText(e)); } } };
    if (seg.it.type === 'video') {
      var v = ensureVideo(seg.it), want = seg.it.trimIn + local * (seg.it.speed || 1);
      trimVideos([seg.it.id]);
      if (v.readyState >= 1) {
        if (Math.abs(v.currentTime - want) < 0.03 && v.readyState >= 2) paint();
        else { v.addEventListener('seeked', paint, { once: true }); try { v.currentTime = want; } catch (e) {} }
      } else { paint(); v.addEventListener('loadeddata', function () { if (tok === showTok) showAt(playT); }, { once: true }); }
    } else if (seg.it.type === 'stop') {
      var idx = clamp(Math.floor(local * seg.it.fps), 0, seg.it.frames.length - 1), im = imgFor(seg.it.frames[idx]);
      if (im.complete && im.naturalWidth) paint();
      else { paint(); im.addEventListener('load', paint, { once: true }); }
    } else paint();
  }
  var scrubbing = false;
  $('scrub').addEventListener('input', function () { scrubbing = true; if (playing) stopPlay(false); showAt(totalDur() * this.value / 1000); });
  $('scrub').addEventListener('change', function () { scrubbing = false; });
  $('playBtn').addEventListener('click', function () { if (playing) { stopPlay(false); showAt(playT); } else play(playT).catch(oops('play', 'The movie would not play. Try once more.')); });

  // Full screen: the picture and the play bar fill the whole tablet.
  function fullScreen(on) { document.body.classList.toggle('full', on); $('fullBtn').textContent = on ? '✕' : '⛶'; }
  $('fullBtn').addEventListener('click', function () {
    var on = !document.body.classList.contains('full');
    fullScreen(on);
    if (on && P && P.items.length && !playing) play(playT).catch(oops('play', 'The movie would not play. Try once more.'));
  });
  stage.addEventListener('click', function () { if (document.body.classList.contains('full')) $('playBtn').click(); });

  // Two fingers on something: tells how much they spread (scale), turned (radians) and moved (screen pixels) since they landed.
  function onPinch(node, start, move, end) {
    var pts = {}, base = null;
    var read = function () {
      var k = Object.keys(pts), a = pts[k[0]], b = pts[k[1]];
      return { d: Math.max(10, Math.hypot(a.x - b.x, a.y - b.y)), a: Math.atan2(b.y - a.y, b.x - a.x), x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    };
    node.addEventListener('pointerdown', function (e) {
      if (e.pointerType === 'mouse') return;
      if (e.isPrimary) { pts = {}; base = null; }
      pts[e.pointerId] = { x: e.clientX, y: e.clientY };
      if (Object.keys(pts).length === 2) { base = read(); if (start(base) === false) base = null; }
    });
    node.addEventListener('pointermove', function (e) {
      if (!pts[e.pointerId]) return;
      pts[e.pointerId] = { x: e.clientX, y: e.clientY };
      if (!base || Object.keys(pts).length !== 2) return;
      var n = read(); move(n.d / base.d, n.a - base.a, n.x - base.x, n.y - base.y);
    });
    var up = function (e) { if (!pts[e.pointerId]) return; delete pts[e.pointerId]; if (base) { base = null; if (end) end(); } };
    node.addEventListener('pointerup', up); node.addEventListener('pointercancel', up);
  }
  // Which sticker of the clip on screen is under this spot (a point on the 960x540 picture)?
  function stickerAt(pt, wide) {
    var seg = segAt(Math.min(playT, totalDur() - 0.001)), list = (seg && seg.it.stickers) || [];
    for (var i = list.length - 1; i >= 0; i--) {
      var st = list[i], reach = Math.max(50, (st.size || 140) * 0.7) * (wide || 1);
      if (st.kind === 'banner' || !stOn(st, clamp(playT - seg.start, 0, seg.dur - 0.001))) continue;
      if (Math.abs(pt.x - st.x * W) < reach && Math.abs(pt.y - st.y * H) < reach) return st;
    }
    return null;
  }
  function stageScale() { var r = stage.getBoundingClientRect(); return Math.min(r.width / W, r.height / H) || 1; }
  function panBy(it, x0, y0, dx, dy) {
    var room = (it.zoom || 1) - 1; if (room < 0.01) { it.panX = 0; it.panY = 0; return; }
    it.panX = clamp(x0 - dx / stageScale() / (room * W / 2), -1, 1); it.panY = clamp(y0 - dy / stageScale() / (room * H / 2), -1, 1);
  }
  var pin = null, pan1 = null;
  onPinch(stage, function (at) {
    dragSt = null; pan1 = null;
    if (!P || playing || !P.items.length || document.body.classList.contains('full')) return false;
    var st = stickerAt(stagePoint({ clientX: at.x, clientY: at.y }), 1.5), seg = segAt(Math.min(playT, totalDur() - 0.001));
    pin = st ? { st: st, size: st.size || 160, rot: st.rot || 0 } : { it: seg.it, zoom: seg.it.zoom || 1, x: seg.it.panX || 0, y: seg.it.panY || 0 };
  }, function (k, turn, dx, dy) {
    if (!pin) return;
    if (pin.st) { pin.st.size = Math.round(clamp(pin.size * k, 40, 520)); pin.st.rot = pin.rot + turn; }
    else { pin.it.zoom = r1(clamp(pin.zoom * k, 1, 4) * 10) / 10; panBy(pin.it, pin.x, pin.y, dx, dy); }
    showAt(playT);
  }, function () { if (pin) { pin = null; save(); renderTab(); } });

  // Drag a sticker around on the picture (only while paused). On a zoomed clip, dragging anywhere else moves the picture.
  var dragSt = null;
  function stagePoint(e) {
    var r = stage.getBoundingClientRect(), k = Math.min(r.width / W, r.height / H);
    return { x: (e.clientX - r.left - (r.width - W * k) / 2) / k, y: (e.clientY - r.top - (r.height - H * k) / 2) / k };
  }
  stage.addEventListener('pointerdown', function (e) {
    if (!P || playing || !P.items.length || document.body.classList.contains('full')) return;
    var seg = segAt(Math.min(playT, totalDur() - 0.001)), list = (seg && seg.it.stickers) || [], pt = stagePoint(e), local = seg ? playT - seg.start : 0;
    for (var i = list.length - 1; i >= 0; i--) {
      var st = list[i], reach = Math.max(50, (st.size || 140) * 0.7);
      if (st.kind === 'banner' || !stOn(st, clamp(local, 0, seg.dur - 0.001))) continue;
      if (Math.abs(pt.x - st.x * W) < reach && Math.abs(pt.y - st.y * H) < reach) {
        dragSt = { st: st, dx: st.x * W - pt.x, dy: st.y * H - pt.y };
        try { stage.setPointerCapture(e.pointerId); } catch (err) {}
        e.preventDefault(); return;
      }
    }
    if (seg && (seg.it.zoom || 1) > 1 && !document.body.classList.contains('full')) pan1 = { it: seg.it, x: seg.it.panX || 0, y: seg.it.panY || 0, cx: e.clientX, cy: e.clientY, moved: false };
  });
  stage.addEventListener('pointermove', function (e) {
    if (pan1 && !pin && (pan1.moved || Math.hypot(e.clientX - pan1.cx, e.clientY - pan1.cy) > 8)) { pan1.moved = true; panBy(pan1.it, pan1.x, pan1.y, e.clientX - pan1.cx, e.clientY - pan1.cy); showAt(playT); return; }
    if (!dragSt) return;
    var pt = stagePoint(e);
    dragSt.st.x = clamp((pt.x + dragSt.dx) / W, 0, 1); dragSt.st.y = clamp((pt.y + dragSt.dy) / H, 0, 1);
    showAt(playT);
  });
  var endDrag = function () { if (pan1) { var m = pan1.moved; pan1 = null; if (m) { save(); renderTab(); } } if (dragSt) { dragSt = null; save(); } };
  stage.addEventListener('pointerup', endDrag);
  stage.addEventListener('pointercancel', endDrag);

  // ---------- home ----------
  function when(at) {
    var d = new Date(at);
    try { return d.toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }); }
    catch (e) { return (d.getMonth() + 1) + '/' + d.getDate() + ' ' + d.getHours() + ':' + (d.getMinutes() < 10 ? '0' : '') + d.getMinutes(); }
  }
  function firstThumb(p) {
    for (var i = 0; i < p.items.length; i++) { var it = p.items[i]; if (it.type === 'stop' && it.frames.length) return it.frames[0]; if (it.thumbId) return it.thumbId; }
    return null;
  }
  function renderHome() {
    allProjects().then(function (list) {
      var box = $('movieList'); box.innerHTML = '';
      list.sort(function (a, b) { return b.updated - a.updated; });
      if (!list.length) { box.appendChild(el('div', { className: 'empty', textContent: 'No movies yet. Tap New movie to start!' })); return; }
      var groups = {}, names = [];
      list.forEach(function (p) { var g = p.group || ''; if (!groups[g]) { groups[g] = []; if (g) names.push(g); } groups[g].push(p); });
      names.sort(function (a, b) { return a.toLowerCase() < b.toLowerCase() ? -1 : 1; });
      var section = function (title, movies, series) {
        box.appendChild(el('h2', { className: 'sec series', textContent: title }));
        if (series) box.appendChild(btn('+ New episode', function () {
          var n = 1; movies.forEach(function (m) { var q = /episode (\d+)/i.exec(m.name); if (q) n = Math.max(n, +q[1] + 1); });
          if (n === 1) n = movies.length + 1;
          var np = migrate({ id: uid(), name: (series + ' episode ' + n).slice(-40), group: series, items: [], sfx: [] });
          putProject(np).then(function () { openProject(np); }).catch(saveFail);
        }));
        var grid = el('div', { className: 'grid' });
        movies.forEach(function (p) {
          var thumbId = firstThumb(p);
          var pic = thumbId ? el('img', { alt: '' }) : el('div', { className: 'ph', textContent: '🎬' });
          thumbInto(pic, thumbId);
          var card = el('div', { className: 'movieCard' }, [pic, el('div', { className: 'nm', textContent: p.name }),
            btn('📁 Series', function (e) { e.stopPropagation(); seriesDialog(p, names); }, 'grp'),
            btn('🗑', function (e) { e.stopPropagation(); confirmBox('Delete "' + p.name + '" forever?', 'Delete', function () { deleteProject(p).catch(oops('delete movie')).then(renderHome); }); }, 'del')]);
          card.addEventListener('click', function () { openProject(p); });
          grid.appendChild(card);
        });
        box.appendChild(grid);
      };
      names.forEach(function (g) { section('📁 ' + g, groups[g], g); });
      if (groups['']) section(names.length ? 'Not in a series yet' : 'My movies', groups['']);
    }).catch(oops('home', 'The movie list would not open. Close the app and open it again.'));
  }
  // Put a movie into a named series (like "Trailers" or "Season 1"), so short movies stay together.
  function seriesDialog(p, names) {
    var inp = el('input', { type: 'text', maxLength: 30, placeholder: 'Type a new series name', value: p.group || '' });
    var chips = el('div', { className: 'chips' });
    names.forEach(function (n) { var c = btn('📁 ' + n, function () { inp.value = n; }, n === p.group ? 'on' : ''); c.setAttribute('data-log', 'a series'); chips.appendChild(c); });
    var set = function (name) { closeModal(); if (name) p.group = name; else delete p.group; putProject(p).catch(saveFail).then(renderHome); };
    modal([el('h2', { textContent: '📁 Which series is "' + p.name + '" in?' }),
      hint('A series keeps short movies together, like episodes or trailers. Each movie still opens one at a time.'),
      names.length ? chips : null, inp,
      el('div', { className: 'row' }, [btn('Cancel', closeModal), btn('No series', function () { set(''); }), btn('Save', function () { set(inp.value.trim()); }, 'primary')])]);
  }
  // Delete picture/video/sound data only when no movie, no library scene and no restore point still uses it.
  function gcBlobs(ids) {
    if (!ids || !ids.length) return Promise.resolve();
    return Promise.all([allProjects(), allScenes(), allSnaps()]).then(function (r) {
      var u = {}, mark = function (b) { u[b] = 1; };
      r[0].forEach(function (p) { if (!P || p.id !== P.id) blobIdsOfProject(p).forEach(mark); });
      if (P) blobIdsOfProject(P).forEach(mark);
      if (S) S.frames.forEach(mark);
      undoIds().forEach(mark);
      r[1].forEach(function (sc) { blobIdsOf(sc).forEach(mark); });
      r[2].forEach(function (s) { try { blobIdsOfProject(JSON.parse(s.data)).forEach(mark); } catch (e) {} });
      return Promise.all(ids.filter(function (b) { return !u[b]; }).map(delBlob));
    }).catch(oops('tidy up'));
  }
  var freeUnused = gcBlobs;
  // Many small deletes in a row (like tapping Undo a lot) are tidied up together a moment later.
  var gcQueue = [], gcT = 0;
  function gcSoon(ids) { gcQueue = gcQueue.concat(ids); clearTimeout(gcT); gcT = setTimeout(function () { var list = gcQueue; gcQueue = []; gcBlobs(list); }, 800); }
  function deleteProject(p) {
    var ids = blobIdsOfProject(p);
    return delProject(p.id).then(function () { return snapsFor(p.id); }).then(function (l) {
      l.forEach(function (s) { try { ids = ids.concat(blobIdsOfProject(JSON.parse(s.data))); } catch (e) {} });
      return Promise.all(l.map(function (s) { return delSnap(s.id); }));
    }).then(function () { return gcBlobs(ids); });
  }

  // ---------- scene library: every clip she shoots is kept here to use in any movie ----------
  function addToLibrary(it) {
    var sc = { id: uid(), type: it.type, created: Date.now(), dur: itemDur(it) };
    if (it.type === 'stop') { sc.frames = it.frames.slice(); sc.fps = it.fps; }
    else { sc.blobId = it.blobId; sc.thumbId = it.thumbId; sc.dur = it.dur; }
    return putScene(sc).catch(oops('library', '⚠ The scene could not be put in the library. The tablet may be full.'));
  }
  function sceneToItem(sc) {
    return sc.type === 'stop' ? { id: uid(), type: 'stop', frames: sc.frames.slice(), fps: sc.fps, filters: [] }
      : { id: uid(), type: 'video', blobId: sc.blobId, thumbId: sc.thumbId, dur: sc.dur, trimIn: 0, trimOut: sc.dur, vol: 1, filters: [] };
  }
  function openLibrary() {
    if (playing) stopPlay(false);
    var fromHome = !P;
    allScenes().then(function (list) {
      list.sort(function (a, b) { return b.created - a.created; });
      var picked = [], cards = {}, grid = el('div', { className: 'grid' });
      var addBtn = btn('', function () {
        var items = picked.map(sceneToItem);
        closeModal();
        if (fromHome) {
          var np = migrate({ id: uid(), name: 'My movie', items: items, sfx: [], updated: Date.now() });
          putProject(np).then(function () { openProject(np); }).catch(saveFail);
        } else { items.forEach(insertItem); changed(); toast('Added!'); }
      }, 'primary');
      var delBtn = btn('', function () {
        var gone = picked.slice(), n = gone.length;
        confirmBox('Take ' + (n === 1 ? 'this scene' : 'these ' + n + ' scenes') + ' out of the library? Movies that already use them keep them.', 'Take out ' + n, function () {
          var ids = [], chain = Promise.resolve();
          gone.forEach(function (sc) { ids = ids.concat(blobIdsOf(sc)); chain = chain.then(function () { return delScene(sc.id); }); });
          chain.then(function () { return gcBlobs(ids); }).catch(oops('library delete', 'Some scenes could not be taken out.')).then(openLibrary);
        }, openLibrary);
      }, 'danger');
      var allBtn = btn('', function () { picked = picked.length === list.length ? [] : list.slice(); relabel(); });
      var relabel = function () {
        var n = picked.length;
        addBtn.disabled = !n; delBtn.disabled = !n; allBtn.hidden = !list.length;
        addBtn.textContent = !n ? 'Tap scenes to pick them' : (fromHome ? 'Make a movie with ' : 'Add ') + n + (n === 1 ? ' scene' : ' scenes');
        delBtn.textContent = '🗑 Take out' + (n ? ' ' + n : '');
        allBtn.textContent = n === list.length && n ? 'Pick none' : 'Pick all';
        list.forEach(function (sc) { var i = picked.indexOf(sc), c = cards[sc.id]; c.card.classList.toggle('sel', i >= 0); c.badge.hidden = i < 0; c.badge.textContent = String(i + 1); });
      };
      list.forEach(function (sc) {
        var pic = el('img', { alt: '' });
        thumbInto(pic, sc.type === 'stop' ? sc.frames[0] : sc.thumbId);
        var d = new Date(sc.created), badge = el('span', { className: 'pick', hidden: true });
        var card = el('div', { className: 'movieCard' }, [pic,
          el('div', { className: 'nm', textContent: (sc.type === 'stop' ? '📸 ' : '🎥 ') + fmt1(sc.dur) + '  ·  ' + (d.getMonth() + 1) + '/' + d.getDate() }), badge]);
        card.addEventListener('click', function () { var i = picked.indexOf(sc); if (i >= 0) picked.splice(i, 1); else picked.push(sc); relabel(); });
        cards[sc.id] = { card: card, badge: badge };
        grid.appendChild(card);
      });
      modal([el('h2', { textContent: '📚 Scene library' }),
        hint(list.length ? 'Everything you film or snap is kept here. Tap scenes to pick them (they get an outline and a number). Then add them to a movie in that order, or take them all out at once.' : 'Nothing here yet. Every video you film and every stop motion scene you make will show up here.'),
        grid, el('div', { className: 'row' }, [btn('Close', closeModal), allBtn, delBtn, addBtn])], null, true);
      relabel();
    }).catch(oops('library', 'The scene library would not open.'));
  }
  $('homeLibrary').addEventListener('click', openLibrary);
  $('addLibrary').addEventListener('click', openLibrary);

  // ---------- Fix-it: storage, lost scenes, saved movies and the bug report ----------
  function openTools() {
    var info = el('p', { className: 'hint', style: 'text-align:left', textContent: 'Checking...' });
    Promise.all([spaceLeft(), allProjects(), allScenes(), allSnaps()]).then(function (r) {
      var inf = bridgeInfo(), u = updInfo(), lines = ['App ' + VERSION + (u && u.build ? ', build ' + u.build : inf && inf.version ? ' (' + inf.version + ')' : '') + '.'];
      if (r[0]) lines.push('The app is using ' + mb(r[0].used) + ' of the ' + mb(r[0].quota) + ' it is allowed.');
      if (inf && inf.freeMB != null) lines.push('The tablet has ' + inf.freeMB + ' MB free.');
      lines.push(r[1].length + ' movies, ' + r[2].length + ' library scenes, ' + r[3].length + ' restore points.');
      info.textContent = lines.join(' ');
    }).catch(function (e) { info.textContent = 'The storage could not be checked: ' + errText(e); });
    modal([el('h2', { textContent: '🛠 Fix-it (for grown-ups)' }), info,
      el('div', { className: 'row' }, [btn('🔎 Find lost scenes', lostDialog), btn('🎞 Saved movies', savedDialog)]),
      el('div', { className: 'row' }, [btn('🐞 Bug report', logDialog), btn('🧹 Clear restore points', function () {
        confirmBox('Clear every restore point of every movie? The movies themselves stay. This frees space.', 'Clear', function () {
          allSnaps().then(function (l) {
            var ids = [];
            l.forEach(function (s) { try { ids = ids.concat(blobIdsOfProject(JSON.parse(s.data))); } catch (e) {} });
            return Promise.all(l.map(function (s) { return delSnap(s.id); })).then(function () { return gcBlobs(ids); });
          }).then(function () { toast('Restore points cleared.'); }).catch(oops('clear restore points', 'That did not work.'));
        }, openTools);
      })]),
      el('div', { className: 'row' }, [btn('🔄 Updates', updateDialog), btn('Close', closeModal, 'primary')])]);
  }
  $('homeTools').addEventListener('click', openTools);

  // ---------- what's new: notes for each update, and things we would like tried on the tablet ----------
  var NOTES = window.LCANotes || [], SEEN = 'lca_seen', answers = {};
  function notesDialog() {
    if (!NOTES.length) return;
    try { localStorage.setItem(SEEN, NOTES[0].id); } catch (e) {}
    var u = updInfo(), kids = [el('h2', { textContent: "✨ What's new" })], n0 = NOTES[0], canSend = !!(B && B.sendReport) || !!(!B && webRep());
    var list = function (head, arr) { if (arr && arr.length) { kids.push(el('h3', { textContent: head })); kids.push(el('ul', { className: 'notes' }, arr.map(function (t) { return el('li', { textContent: t }); }))); } };
    kids.push(hint(n0.title + (u && u.build ? '  ·  build ' + u.build : '')));
    list('New things to try', n0.added); list('Fixed', n0.fixed); list('Still working on', n0.soon);
    if (n0.test && n0.test.length) {
      kids.push(el('h3', { textContent: '🧪 Can you test these for us?' }));
      n0.test.forEach(function (q) {
        var row = el('div', { className: 'sfxItem' }, [el('span', { textContent: q.ask })]);
        ['👍 Yes', '👎 No'].forEach(function (a) {
          var b = btn(a, function () { answers[q.id] = a.slice(-3).trim(); Array.prototype.forEach.call(row.querySelectorAll('button'), function (x) { x.classList.toggle('on', x === b); }); }, answers[q.id] && a.indexOf(answers[q.id]) > 0 ? 'on' : '');
          b.setAttribute('data-log', 'test ' + q.id + ' ' + a.slice(-3).trim()); row.appendChild(b);
        });
        kids.push(row);
      });
      kids.push(hint(canSend ? 'Answer the ones you tried, then tap the button. It opens the report page, and nothing is sent until you tap Send there.' : 'Tell a grown-up how it went!'));
    }
    if (NOTES.length > 1) { kids.push(el('h3', { textContent: 'Before that' })); NOTES.slice(1, 6).forEach(function (n) { kids.push(el('p', { className: 'hint', style: 'text-align:left', textContent: n.title + ': ' + (n.added || []).concat(n.fixed || []).join(' ') })); }); }
    kids.push(el('div', { className: 'row' }, [n0.test && n0.test.length && canSend ? btn('🧪 Report my answers', function () {
      var got = n0.test.filter(function (q) { return answers[q.id]; });
      if (!got.length) { toast('Tap Yes or No on the ones you tried first.'); return; }
      bugNote = 'Test answers (' + n0.id + ')\n' + got.map(function (q) { return '- ' + q.id + ': ' + answers[q.id]; }).join('\n') + '\n';
      closeModal(); logDialog();
    }) : null, btn('Got it!', closeModal, 'primary')]));
    modal(kids, null, true);
  }
  function notesOnce() {
    var seen = ''; try { seen = localStorage.getItem(SEEN) || ''; } catch (e) {}
    if (NOTES.length && NOTES[0].id !== seen && current === 'home' && $('modal').hidden) notesDialog();
  }
  $('whatsNew').addEventListener('click', notesDialog);
  $('homeSaved').addEventListener('click', function () { savedDialog(true); });

  // ---------- updates: the tablet side looks on GitHub for a newer build and fetches the pages by itself ----------
  var updShow = null, updNeedsApk = false;
  function updInfo() { try { return B && B.updateInfo ? JSON.parse(B.updateInfo()) : null; } catch (e) { return null; } }
  function updText(what, rest) {
    if (what === 'ready') return 'Build ' + rest + ' is downloaded. It is used the next time the app opens.';
    if (what === 'none') return 'This tablet already has the newest build (' + rest + ').';
    if (what === 'key') return 'GitHub would not show the updates (answer ' + rest + '). The update key is missing, mistyped or run out.';
    if (what === 'installer') return 'Build ' + rest + ' needs a new installer. Tap "Get the installer" and it goes into the Downloads folder.';
    if (what === 'apk') return 'The installer is in the tablet\'s Downloads folder as ' + rest + '. Open the Files (or Docs) app, tap it and choose Install.';
    return 'The update check did not work (' + (rest || 'no reason given') + '). Is the tablet on Wi-Fi?';
  }
  // Called by the tablet side when a check or download ends: "manual ready 9", "auto none 8", "manual key 404", ...
  function onUpdate(msg) {
    var p = msg.split(' '), manual = p[0] === 'manual', what = p[1] || 'fail', rest = p.slice(2).join(' '), text = updText(what, rest);
    if (what === 'installer') updNeedsApk = true;
    if (what === 'apk') updNeedsApk = false;
    if (updShow) updShow(text, what);
    else if (what === 'ready' && current === 'home') toast('✨ An update is ready. It is used the next time the app opens.');
    else if (what === 'installer' && current === 'home') toast('An update needs a grown-up: open Fix-it, then Updates.');
    else if (manual) toast(text);
  }
  function updateDialog() {
    var u = updInfo();
    if (!u || !u.build) {
      modal([el('h2', { textContent: '🔄 Updates' }), el('p', { textContent: 'This copy of the app cannot fetch updates by itself. Put the newest installer on once, and after that it can.' }),
        el('div', { className: 'row' }, [btn('Back', openTools, 'primary')])]);
      return;
    }
    var status = el('p', { textContent: 'This tablet has build ' + u.build + (u.fromUpdate ? ' (fetched as an update)' : ' (from the installer)') + '. ' + (u.msg ? 'Last check: ' + u.msg + '.' : 'It has not checked yet.') });
    var keyIn = el('input', { type: 'password', autocomplete: 'off', placeholder: u.hasKey ? 'A key is saved. Type a new one only to replace it.' : 'Type or paste the update key here' });
    var useNow = btn('Use it now', function () { location.reload(); }, 'primary'); useNow.hidden = true;
    var getApk = btn('⬇ Get the installer', function () { status.textContent = 'Getting the installer...'; if (!B.fetchInstaller()) status.textContent = 'Busy with another download. Try again in a moment.'; }); getApk.hidden = !updNeedsApk;
    updShow = function (text, what) { status.textContent = text; useNow.hidden = what !== 'ready'; getApk.hidden = !updNeedsApk; };
    modal([el('h2', { textContent: '🔄 Updates' }),
      hint('When the app opens it looks on GitHub for a newer build (at most every 6 hours) and fetches it by itself. Movies, scenes and settings stay as they are.'),
      status,
      el('label', { textContent: 'Update key (needed while the GitHub project is private; it stays on this tablet)' }), keyIn,
      el('div', { className: 'row' }, [btn('Back', openTools), btn('Save key', function () { var kv = keyIn.value.trim(); if (!kv) { toast('Type the key in the box first.'); return; } B.setUpdateKey(kv); keyIn.value = ''; toast('Key saved.'); updateDialog(); }),
        btn('Check now', function () { status.textContent = 'Checking...'; if (!B.checkUpdate(true)) status.textContent = 'Already checking. One moment.'; }, 'primary')]),
      el('div', { className: 'row' }, [getApk, useNow])], function () { updShow = null; }, true);
  }
  var bugNote = '', repShow = null;
  function logText() {
    var note = bugNote.trim();
    return ['Lights, Camera, Action ' + VERSION + ' bug report, made ' + stamp(), navigator.userAgent, '',
      'WHAT HAPPENED (in her words):', note || '(nothing was typed)', '',
      'THE APP\'S DIARY (newest lines are at the bottom; it lists button taps and problems, no names, pictures or sound):', ''].concat(logBuf).join('\n');
  }
  // ---- sending from a plain web browser (no tablet app around the pages) ----
  // A grown-up types where reports go and a key, once. Both stay in this browser on this device; neither is in the app's code.
  function webRep() { try { var o = JSON.parse(window.localStorage.getItem('lca_rep') || 'null'); return o && o.repo && o.key ? o : null; } catch (e) { return null; } }
  // Files one report as an issue through GitHub's own web API and answers like the tablet side does: "sent 12", "key 403", "fail ...".
  function postReportWeb(repo, key, title, body, fetchFn) {
    if (body.length > 60000) body = body.slice(0, 6000) + '\n\n[... the middle was left out to fit ...]\n\n' + body.slice(-52000);
    // Give up after 30 seconds so the screen never sits on "Sending..." for good.
    var stop = window.AbortController ? new window.AbortController() : null, timer = stop ? setTimeout(function () { stop.abort(); }, 30000) : 0;
    return fetchFn('https://api.github.com/repos/' + repo + '/issues', {
      method: 'POST', cache: 'no-store', referrerPolicy: 'no-referrer', signal: stop ? stop.signal : undefined,
      headers: { 'Accept': 'application/vnd.github+json', 'Authorization': 'Bearer ' + key, 'Content-Type': 'application/json', 'X-GitHub-Api-Version': '2022-11-28' },
      body: JSON.stringify({ title: title.slice(0, 200), body: body })
    }).then(function (r) {
      if (r.status === 201) return r.json().then(function (j) { return 'sent ' + (j && j.number ? j.number : '?'); });
      if (r.status === 401 || r.status === 403 || r.status === 404 || r.status === 410) return 'key ' + r.status;
      return 'fail GitHub answered ' + r.status;
    }, function () { return 'fail GitHub could not be reached'; }).then(function (res) { clearTimeout(timer); return res; });
  }
  function webRepDialog() {
    var cur = webRep();
    var repo = el('input', { type: 'text', autocomplete: 'off', placeholder: 'owner/project-name', value: cur ? cur.repo : '' });
    var key = el('input', { type: 'password', autocomplete: 'off', placeholder: cur ? 'A key is saved. Type a new one only to replace it.' : 'Type or paste the key here' });
    modal([el('h2', { textContent: '🔑 Where reports go (grown-ups)' }),
      hint('Type the private GitHub project that collects bug reports and a key that may write issues there. Both stay in this browser on this tablet.'),
      el('label', { textContent: 'GitHub project' }), repo, el('label', { textContent: 'Key' }), key,
      el('div', { className: 'row' }, [btn('Back', logDialog), btn('Forget them', function () { try { window.localStorage.removeItem('lca_rep'); } catch (e) {} toast('Forgotten.'); logDialog(); }),
        btn('Save', function () {
          var r = repo.value.trim().replace(/^https:\/\/github\.com\//, '').replace(/\/+$/, ''), k = key.value.trim() || (cur ? cur.key : '');
          if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(r)) { toast('The project should look like owner/project-name.'); return; }
          if (!k) { toast('Type the key too.'); return; }
          try { window.localStorage.setItem('lca_rep', JSON.stringify({ repo: r, key: k })); } catch (e) { toast('This browser would not keep it.'); return; }
          toast('Saved.'); logDialog();
        }, 'primary')])], null, true);
  }
  // Called when a report sent to GitHub ends, by the tablet side or by the web sender: "sent 12", "key 403", "fail ...".
  function onReport(msg) {
    var p = msg.split(' '), what = p[0], rest = p.slice(1).join(' '), text;
    if (what === 'sent') { text = '✅ Sent! It is report number ' + rest + '.'; log('info', 'bug report sent, number ' + rest); bugNote = ''; }
    else if (what === 'key') text = rest === '0' ? 'There is no key on this tablet yet. A grown-up can add one ' + (B ? 'under Fix-it, Updates.' : 'with the key button here.')
      : 'The key on this tablet is not allowed to send reports there (answer ' + rest + '). A grown-up can check the key and where reports go.';
    else text = 'The report could not be sent (' + (rest || 'no reason given') + '). Is the tablet on Wi-Fi?';
    if (repShow) repShow(text, what); else toast(text);
  }
  function logDialog() {
    flushLog();
    var web = !B, wr = web ? webRep() : null, canSend = web ? !!wr : !!(B && B.sendReport);
    var note = el('textarea', { rows: 3, placeholder: 'What went wrong? What were you doing right before? (You can leave this empty.)', value: bugNote });
    var ta = el('textarea', { rows: 8, readOnly: true, value: logText() });
    var status = el('p', { className: 'hint', style: 'text-align:left;margin:6px 0 0', textContent: '' });
    note.addEventListener('input', function () { bugNote = note.value.slice(0, 2000); ta.value = logText(); });
    var share = function () {
      var text = logText(), ok = false;
      try { ok = !!(B && B.shareText && B.shareText('Lights, Camera, Action bug report', text)); } catch (e) {}
      if (!ok && navigator.share) { navigator.share({ title: 'Lights, Camera, Action bug report', text: text }).catch(function () {}); ok = true; }
      if (!ok) { ta.focus(); ta.select(); toast('Press and hold the words to copy them, then paste them in a message.'); }
    };
    var sendBtn = btn('📮 Send to the fixer', function () {
      var first = bugNote.trim().split('\n')[0].slice(0, 80);
      status.textContent = 'Sending...'; sendBtn.disabled = true;
      var ok = false;
      var title = 'Bug report' + (first ? ': ' + first : '') + ' (' + stamp() + ')';
      if (web) { ok = true; postReportWeb(wr.repo, wr.key, title, logText(), window.fetch.bind(window)).then(onReport); }
      else try { ok = B.sendReport(title, logText()); } catch (e) {}
      if (!ok) { status.textContent = 'A report is already on its way. One moment.'; sendBtn.disabled = false; }
    }, 'primary');
    repShow = function (text, what) { status.textContent = text; sendBtn.disabled = false; if (what === 'sent') { note.value = ''; ta.value = logText(); } };
    modal([el('h2', { textContent: '🐞 Bug report' }),
      hint(canSend ? 'Tell what went wrong, then tap Send to the fixer. Your words and the app\'s diary of taps and problems go to the family\'s private fix-it list. Nothing is sent until you tap.'
        : 'Tell what went wrong. Your words and the app\'s diary of taps and problems stay on this tablet unless you tap Share and pick where they go.'),
      el('label', { textContent: 'What happened?' }), note,
      el('label', { textContent: 'The app\'s diary' }), ta, status,
      el('div', { className: 'row' }, [btn('Back', openTools), btn('Empty the diary', function () { logBuf = []; flushLog(); logDialog(); }),
        btn('📤 Share another way', share, canSend ? '' : 'primary')].concat(web && window.fetch ? [btn('🔑', webRepDialog)] : []).concat(canSend ? [sendBtn] : []))], function () { repShow = null; }, true);
    ta.scrollTop = ta.scrollHeight;
  }
  function savedDialog(fromHome) {
    fromHome = fromHome === true;
    var list = [];
    try { list = B && B.listSaved ? JSON.parse(B.listSaved()) : []; } catch (e) { list = []; }
    var kids = [el('h2', { textContent: '🎞 Movies saved on this tablet' }), hint('These are the movies you saved. They are in the tablet\'s Movies folder, and the photo or video app shows them too.')];
    if (!list.length) kids.push(el('div', { className: 'empty', textContent: B ? 'No finished movies found there yet. Open a movie and tap Save to gallery.' : 'This only works inside the tablet app.' }));
    list.slice(0, 40).forEach(function (m) {
      kids.push(el('div', { className: 'sfxItem' }, [el('span', { textContent: m.name + '  ·  ' + mb(m.size || 0) }), btn('📤 Send', function () { shareMovie(m.ref); })]));
    });
    kids.push(el('div', { className: 'row' }, [btn(fromHome ? 'Close' : 'Back', fromHome ? closeModal : openTools, 'primary')]));
    modal(kids, null, true);
  }
  function shareMovie(ref) {
    var ok = false;
    try { ok = !!(B && B.share && B.share(ref || '')); } catch (e) { log('ERR', 'share: ' + errText(e), true); }
    if (!ok) toast('The tablet could not send that movie.');
    return ok;
  }
  // Look for pictures and videos that are still stored but that no movie, scene or restore point points to, and put them back in the library.
  function findLost() {
    return Promise.all([allProjects(), allScenes(), allSnaps(), tx('blobs', 'readonly', function (s) { return s.getAllKeys(); })]).then(function (r) {
      var used = {}, mark = function (b) { used[b] = 1; };
      r[0].forEach(function (p) { blobIdsOfProject(p).forEach(mark); });
      if (P) blobIdsOfProject(P).forEach(mark);
      r[1].forEach(function (sc) { blobIdsOf(sc).forEach(mark); });
      r[2].forEach(function (s) { try { blobIdsOfProject(JSON.parse(s.data)).forEach(mark); } catch (e) {} });
      var lost = (r[3] || []).filter(function (k) { return !used[k]; });
      var timeOf = function (k) { var n = parseInt(String(k).slice(0, -6), 36); return isFinite(n) && n > 1e12 ? n : Date.now(); };
      var vidsFound = [], pics = [], chain = Promise.resolve(), made = 0;
      lost.forEach(function (k) {
        chain = chain.then(function () { return getBlob(k); }).then(function (b) {
          if (!b || !b.type) return;
          if (/^video\//.test(b.type)) vidsFound.push({ id: k, blob: b });
          else if (/^image\//.test(b.type) && b.size > 30000) pics.push(k);     // small pictures are only thumbnails
        }).catch(function () {});
      });
      return chain.then(function () {
        var c2 = Promise.resolve();
        vidsFound.forEach(function (v) {
          c2 = c2.then(function () { return probeVideo(v.blob); }).then(function (info) {
            return (info.thumb ? putBlob(info.thumb) : Promise.resolve(null)).then(function (tid) { made++; return putScene({ id: uid(), type: 'video', created: timeOf(v.id), blobId: v.id, thumbId: tid, dur: info.dur }); });
          }).catch(function (e) { log('WARN', 'a lost video would not open: ' + errText(e)); });
        });
        // Photos taken close together belonged to one stop motion scene.
        pics.sort(function (a, b) { return timeOf(a) - timeOf(b); });
        var groups = [], cur = null, last = 0;
        pics.forEach(function (k) { var t = timeOf(k); if (!cur || t - last > 120000) { cur = []; groups.push(cur); } cur.push(k); last = t; });
        groups.forEach(function (g) {
          c2 = c2.then(function () { made++; return putScene({ id: uid(), type: 'stop', created: timeOf(g[0]), frames: g, fps: 8, dur: g.length / 8 }); });
        });
        return c2.then(function () { log('info', 'find lost scenes: ' + lost.length + ' loose pieces, ' + made + ' scenes put back', true); return made; });
      });
    });
  }
  function lostDialog() {
    modal([el('h2', { textContent: '🔎 Looking for lost scenes...' }), el('p', { textContent: 'This can take a moment.' })]);
    findLost().then(function (n) {
      modal([el('h2', { textContent: n ? '🎉 Found ' + n + (n === 1 ? ' lost scene!' : ' lost scenes!') : 'Nothing was lost' }),
        el('p', { textContent: n ? 'They are back in the scene library.' : 'Every stored picture and video already belongs to a movie, the library or a restore point. If something is missing, it is no longer stored on this tablet profile.' }),
        el('div', { className: 'row' }, [btn('OK', openTools, 'primary')])]);
    }).catch(function (e) { log('ERR', 'find lost: ' + errText(e), true); closeModal(); toast('The search did not work.'); });
  }

  // ---------- restore points ----------
  function restoreDialog() {
    if (playing) stopPlay(false);
    var cur = P;
    saveNow().then(function () { return snapsFor(cur.id); }).then(function (list) {
      if (P !== cur) return;
      var kids = [el('h2', { textContent: '⟲ Go back to an earlier save' }),
        hint('The app saves as you go and keeps the last ' + SNAP_KEEP + ' restore points of this movie. Going back swaps the whole movie for how it was then. (It makes a new restore point first, so you can undo it.)')];
      if (!list.length) kids.push(el('div', { className: 'empty', textContent: 'No restore points yet. One is made when you open the movie and every couple of minutes while you work.' }));
      list.forEach(function (s) {
        kids.push(el('div', { className: 'sfxItem' }, [el('span', { textContent: when(s.at) + '  ·  ' + s.n + (s.n === 1 ? ' clip' : ' clips') + (s.why ? '  ·  ' + s.why : '') }),
          btn('Go back to this', function () { restoreSnap(s); })]));
      });
      kids.push(el('div', { className: 'row' }, [btn('Close', closeModal), btn('+ Make a restore point now', function () { lastSnapData = ''; takeSnap(P, 'made by hand').then(restoreDialog); }, 'primary')]));
      modal(kids, null, true);
    }).catch(oops('restore points', 'The restore points would not open.'));
  }
  $('restoreBtn').addEventListener('click', restoreDialog);
  function restoreSnap(s) {
    var cur = P, p;
    try { p = migrate(JSON.parse(s.data)); } catch (e) { toast('That restore point could not be opened.'); return; }
    // Switch to the old plan first and only then tidy up, so nothing the old plan needs can be cleared away.
    var before = { id: uid(), pid: cur.id, at: Date.now(), n: cur.items.length, why: 'before going back', data: planOf(cur) };
    p.id = cur.id; if (cur.group) p.group = cur.group;
    closeModal(); if (playing) stopPlay(false); playTok++;
    Object.keys(vids).forEach(dropVideo);
    P = p; lastSnapData = planOf(p); lastSnapAt = Date.now(); sel = P.items.length ? P.items[0].id : null; cutMark = null; playT = 0;
    undoStack.push(before.data); undoBase = lastSnapData; undoUI();
    $('movieName').value = P.name;
    putProject(P).then(function () { return tx('snaps', 'readwrite', function (st) { return st.put(before); }); })
      .then(function () { return pruneSnaps(p.id, SNAP_KEEP + 1); })
      .then(function () { if (P !== p) return; renderEditor(); showAt(0); toast('Back to how it was on ' + when(s.at)); }).catch(saveFail);
  }

  $('newMovie').addEventListener('click', function () {
    var p = migrate({ id: uid(), name: 'My movie', items: [], sfx: [], updated: Date.now() });
    putProject(p).then(function () { openProject(p); }).catch(saveFail);
  });
  function openProject(p) {
    resetCaches();
    P = migrate(p); sel = P.items.length ? P.items[0].id : null; playT = 0; cutMark = null;
    $('movieName').value = P.name;
    resetUndo();
    show('editor'); renderEditor(); showAt(0);
    lastSnapData = ''; lastSnapAt = Date.now();
    var mine = P;
    snapsFor(mine.id).then(function (l) {
      if (P !== mine) return;
      if (l[0]) lastSnapData = l[0].data;
      if (mine.items.length) return takeSnap(mine, 'when opened');
    }).catch(oops('restore points'));
  }
  $('movieName').addEventListener('input', function () { P.name = this.value || 'My movie'; save(true); });
  $('edBack').addEventListener('click', goHome);
  function goHome() {
    if (playing) stopPlay(false);
    playTok++;                                // anything still getting ready to play is called off
    Object.keys(vids).forEach(dropVideo);
    var p = P, left = undoIds(); P = null; clearTimeout(saveT); fullScreen(false); resetUndo();
    (p ? putProject(p).then(function () { if (p.items.length) return takeSnap(p, 'when closed'); }) : Promise.resolve()).catch(saveFail).then(function () { resetCaches(); show('home'); renderHome(); gcSoon(left); });
  }

  // ---------- editor ----------
  var TABS = ['clipTab', 'fxTab', 'stTab', 'soundTab', 'musicTab'], activeTab = 'clipTab';
  // Only the tab that is showing is rebuilt, which keeps a slow tablet quick.
  function renderTab() {
    if (activeTab === 'clipTab') renderClipTab();
    else if (activeTab === 'fxTab') renderFxTab();
    else if (activeTab === 'stTab') renderStTab();
    else if (activeTab === 'soundTab') renderSoundTab();
    else renderMusicTab();
  }
  function renderEditor() { renderTimeline(); renderTab(); setTimeUI(playT); }
  function changed() { cutMark = null; save(); renderEditor(); showAt(Math.min(playT, totalDur())); }
  Array.prototype.forEach.call(document.querySelectorAll('.tab'), function (b) {
    b.addEventListener('click', function () {
      activeTab = b.dataset.tab;
      Array.prototype.forEach.call(document.querySelectorAll('.tab'), function (x) { x.classList.toggle('on', x === b); });
      TABS.forEach(function (id) { $(id).hidden = id !== activeTab; });
      renderTab();
    });
  });
  function renderTimeline() {
    var box = $('timeline'); box.innerHTML = '';
    if (!P.items.length) box.appendChild(el('div', { className: 'empty', textContent: 'Your clips will line up here. Use the buttons above to add one.' }));
    layout().forEach(function (seg) {
      var it = seg.it, pic;
      var tid = it.type === 'stop' ? it.frames[0] : it.thumbId;
      if (tid) { pic = el('img', { alt: '' }); thumbInto(pic, tid); }
      else pic = el('div', { className: 'ph', textContent: it.page ? '📜 Credits' : it.count ? '🎞 3-2-1' : it.type === 'title' ? (it.head ? it.head + ': ' : '') + it.text : 'Video', style: it.type === 'title' && it.bg ? 'background:' + it.bg + ';color:' + it.color + ';font-family:' + fam(it.font).replace(/"/g, "'") : '' });
      var bar = el('div', { className: 'fxbar' });
      (it.filters || []).forEach(function (f) { bar.appendChild(el('i', { style: 'left:' + (100 * f.from / seg.dur) + '%;width:' + (100 * (Math.min(f.to, seg.dur) - f.from) / seg.dur) + '%' })); });
      var card = el('div', { className: 'clip' + (it.id === sel ? ' sel' : '') }, [pic,
        el('span', { className: 'tag', textContent: it.slide ? '🖼' : it.type === 'stop' ? '📸' : it.type === 'video' ? '🎥' : '🔤' }),
        el('span', { className: 'dur', textContent: fmt1(seg.dur) }), (it.filters || []).length ? bar : null]);
      card.addEventListener('click', function () { sel = it.id; if (playing) stopPlay(false); renderEditor(); showAt(seg.start + 0.001); });
      box.appendChild(card);
    });
  }
  function slider(label, min, max, step, val, oninput, onchange) {
    var b = el('b', { textContent: '' });
    var inp = el('input', { type: 'range', min: min, max: Math.ceil(max / step - 1e-6) * step, step: step, value: val });
    var lab = el('label', null, [label + ' ', b, inp]);
    var upd = function () { b.textContent = oninput(parseFloat(inp.value)) || ''; };
    inp.addEventListener('input', upd);
    inp.addEventListener('change', function () { if (onchange) onchange(parseFloat(inp.value)); });
    b.textContent = oninput(parseFloat(val), true) || '';
    return lab;
  }
  function layoutStart(it) { var L = layout(); for (var i = 0; i < L.length; i++) if (L[i].it === it) return L[i].start; return 0; }
  function tooClose() { toast('Move the slider under the movie to the spot inside this clip first.'); }

  // Filters and timed stickers both cover a part of a clip (from..to, in seconds of that clip). These keep them right when the clip changes.
  function timed(it) { return (it.filters || []).concat((it.stickers || []).filter(function (s) { return s.from != null; })); }
  function eachList(it, keep) { it.filters = (it.filters || []).filter(keep); if (it.stickers) it.stickers = it.stickers.filter(keep); }
  function shiftRanges(it, by) { eachList(it, function (f) { if (f.from == null) return true; f.from = Math.max(0, f.from - by); f.to = f.to - by; return f.to - f.from >= 0.1; }); }
  function fixRanges(it) { var d = itemDur(it); eachList(it, function (f) { if (f.from == null) return true; f.to = Math.min(f.to, d); return f.to - f.from >= 0.1; }); }
  function scaleRanges(it, k) { timed(it).forEach(function (f) { f.from *= k; f.to *= k; }); }
  function flipRanges(it, D) { timed(it).forEach(function (f) { var a = D - f.to, b = D - f.from; f.from = Math.max(0, a); f.to = b; }); }
  function splitRanges(list, local, second) {
    var out = [];
    (list || []).forEach(function (f) {
      var c = JSON.parse(JSON.stringify(f)); c.id = uid();
      if (f.from == null) out.push(c);
      else if (!second) { if (f.from < local) { c.to = Math.min(f.to, local); out.push(c); } }
      else if (f.to > local) { c.from = Math.max(0, f.from - local); c.to = f.to - local; out.push(c); }
    });
    return out;
  }
  // Cut the selected clip in two where the movie slider is.
  function cutHere(it) {
    if (playing) stopPlay(false);
    var local = playT - layoutStart(it), d = itemDur(it), n = 0;
    if (it.type === 'stop') { n = Math.round(local * it.fps); if (n < 1 || n > it.frames.length - 1) return tooClose(); local = n / it.fps; }
    else if (local < 0.2 || local > d - 0.2) return tooClose();
    var c = JSON.parse(JSON.stringify(it)), f0 = it.filters, s0 = it.stickers; c.id = uid();
    if (it.type === 'video') { c.trimIn = it.trimIn + local * (it.speed || 1); it.trimOut = c.trimIn; }
    else if (it.type === 'stop') { c.frames = it.frames.slice(n); it.frames = it.frames.slice(0, n); }
    else { c.dur = d - local; it.dur = local; }
    it.filters = splitRanges(f0, local, false); c.filters = splitRanges(f0, local, true);
    it.stickers = splitRanges(s0, local, false); c.stickers = splitRanges(s0, local, true);
    delete it.fadeOut; delete c.fadeIn;     // a fade belongs to the outer ends, not to the new cut
    c.trans = 'None';                       // the second half just carries on, with no effect at the cut
    fixRanges(it); fixRanges(c);
    P.items.splice(P.items.indexOf(it) + 1, 0, c); changed(); toast('Cut! Now it is two clips.');
    return true;
  }
  // Cut a piece out: first tap marks where the bad part starts, second tap where it ends.
  var cutMark = null;
  function cutPiece(it) {
    if (playing) stopPlay(false);
    var start = layoutStart(it), local = playT - start, d = itemDur(it);
    if (local < 0 || local > d) return tooClose();
    if (!cutMark || cutMark.id !== it.id) { cutMark = { id: it.id, local: local }; renderClipTab(); toast('Now slide to where the bad part ends and tap the button again.'); return; }
    var a = Math.min(cutMark.local, local), b = Math.max(cutMark.local, local);
    cutMark = null;
    var tiny = function () { renderClipTab(); toast('That piece is too tiny. Try again.'); }, whole = function () { renderClipTab(); toast('That is the whole clip. Use Delete for that.'); };
    if (it.type === 'stop') {
      // Photos can only be cut between photos, so work in whole photos.
      var na = Math.round(a * it.fps), nb = Math.round(b * it.fps), nf = it.frames.length;
      if (nb - na < 1) return tiny();
      if (na < 1 && nb > nf - 1) return whole();
      a = na / it.fps; b = nb / it.fps;
      if (na < 1) { playT = start + b; trimHere(it, true); return; }
      if (nb > nf - 1) { playT = start + a; trimHere(it, false); return; }
    } else {
      if (b - a < 0.2) return tiny();
      if (a < 0.2 && b > d - 0.2) return whole();
      if (a < 0.2) { playT = start + b; trimHere(it, true); return; }
      if (b > d - 0.2) { playT = start + a; trimHere(it, false); return; }
    }
    playT = start + b; if (!cutHere(it)) { renderClipTab(); return; }
    playT = start + a; if (!cutHere(it)) { renderClipTab(); return; }
    var mid = P.items[P.items.indexOf(it) + 1];
    sel = it.id; removeItem(mid); sel = it.id; playT = start + a; changed(); toast('Piece cut out!');
  }
  // Chop off everything before (startSide) or after the movie slider.
  function trimHere(it, startSide) {
    if (playing) stopPlay(false);
    var start = layoutStart(it), local = playT - start, d = itemDur(it);
    if (local < 0.1 || local > d - 0.1) return tooClose();
    var apply = function () {
      if (it.type === 'video') { if (startSide) { it.trimIn += local * (it.speed || 1); shiftRanges(it, local); } else it.trimOut = it.trimIn + local * (it.speed || 1); }
      else if (it.type === 'title') { it.dur = Math.max(0.5, startSide ? d - local : local); if (startSide) shiftRanges(it, local); }
      else {
        var n = Math.round(local * it.fps), gone;
        if (n < 1 || n > it.frames.length - 1) return tooClose();
        if (startSide) { gone = it.frames.slice(0, n); it.frames = it.frames.slice(n); shiftRanges(it, n / it.fps); }
        else { gone = it.frames.slice(n); it.frames = it.frames.slice(0, n); }
        freeUnused(gone);
      }
      fixRanges(it); playT = startSide ? start : playT; changed();
    };
    if (it.type === 'stop') confirmBox(startSide ? 'Throw away the photos before this spot?' : 'Throw away the photos after this spot?', 'Chop', apply);
    else apply();
  }
  // A video cannot simply run backwards, so the clip is played once, copied as photos, and the photos are put in reverse order.
  function reverseVideo(it) {
    if (playing) stopPlay(false);
    var len = it.trimOut - it.trimIn, FPS = 12;
    if (len > 20) { toast('Backwards works on clips up to 20 seconds. Cut this one shorter first.'); return; }
    var bar = el('i'), cancelled = false, done = false, rafId = 0, shots = [], next = it.trimIn, watchdog = 0;
    var v = document.createElement('video'); v.muted = true; v.playsInline = true; v.preload = 'auto';
    var finish = function () {
      if (done) return; done = true;
      cancelAnimationFrame(rafId); clearTimeout(watchdog);
      try { v.pause(); v.removeAttribute('src'); v.load(); } catch (e) {}
      if (cancelled) return;
      Promise.all(shots).then(function (blobs) {
        blobs = blobs.filter(Boolean);
        if (blobs.length < 2) { closeModal(); toast('That clip would not flip. Try a longer one.'); return; }
        var ids = [], chain = Promise.resolve();
        blobs.forEach(function (b) { chain = chain.then(function () { return putBlob(b); }).then(function (id) { ids.push(id); }); });
        return chain.then(function () {
          ids.reverse();
          var n = { id: uid(), type: 'stop', frames: ids, fps: clamp(Math.round(FPS * (it.speed || 1)), 1, 24), filters: it.filters || [], stickers: it.stickers || [], zoom: it.zoom, panX: it.panX, panY: it.panY, trans: it.trans, fadeIn: it.fadeIn, fadeOut: it.fadeOut };
          if (cancelled || !P) { gcBlobs(ids); return; }
          flipRanges(n, itemDur(it));
          var kd = itemDur(n) / itemDur(it); if (Math.abs(kd - 1) > 0.01) scaleRanges(n, kd);
          var i = P.items.indexOf(it), old = blobIdsOf(it);
          if (i < 0) { gcBlobs(ids); closeModal(); return; }
          P.items.splice(i, 1, n); dropVideo(it.id); sel = n.id; fixRanges(n);
          freeUnused(old); closeModal(); playT = layoutStart(n); changed();
          toast('Now it plays backwards! (Backwards clips have no sound.)');
        });
      }).catch(function (e) { log('ERR', 'backwards: ' + errText(e), true); closeModal(); toast('That clip would not flip. The tablet may be full.'); });
    };
    modal([el('h2', { textContent: '⏪ Flipping it backwards' }), el('p', { textContent: 'The clip plays through once while it is copied. Keep the app open.' }),
      el('div', { className: 'progress' }, [bar]), el('div', { className: 'row' }, [btn('Cancel', closeModal)])],
      function () { cancelled = true; if (!done) finish(); });
    var loop = function () {
      if (done) return;
      if (v.readyState >= 2 && v.currentTime >= next) { shots.push(grabFrame(v, W, H, 0.8)); next += 1 / FPS; bar.style.width = clamp(100 * (v.currentTime - it.trimIn) / len, 0, 100) + '%'; }
      if (v.ended || v.currentTime >= it.trimOut - 0.02) { finish(); return; }
      rafId = requestAnimationFrame(loop);
    };
    watchdog = setTimeout(finish, len * 3000 + 10000);
    urlFor(it.blobId).then(function (u) {
      v.addEventListener('loadeddata', function () {
        var go = function () { var pr = v.play(); if (pr && pr.catch) pr.catch(function () {}); loop(); };
        if (it.trimIn > 0.05) { v.addEventListener('seeked', go, { once: true }); try { v.currentTime = it.trimIn; } catch (e) { go(); } }
        else go();
      }, { once: true });
      v.src = u;
    });
  }
  function removeItem(it) {
    var ids = blobIdsOf(it);
    P.items.splice(P.items.indexOf(it), 1); dropVideo(it.id);
    freeUnused(ids);
    sel = P.items.length ? P.items[Math.max(0, P.items.length - 1)].id : null; changed();
  }
  function insertItem(it) {
    var idx = sel && item(sel) ? P.items.indexOf(item(sel)) + 1 : P.items.length;
    P.items.splice(idx, 0, it); sel = it.id;
  }

  // ---------- clip tab ----------
  var TRANS = ['None', 'Fade', 'Flash', 'Slide', 'Drop', 'Zoom', 'Spin'];
  function renderClipTab() {
    var box = $('clipTab'); box.innerHTML = '';
    var it = sel && item(sel);
    if (!it) { box.appendChild(el('div', { className: 'empty', textContent: 'Tap a clip on the bottom to change it.' })); return; }
    var idx = P.items.indexOf(it);
    box.appendChild(el('h3', { textContent: '✂ Cut and trim' }));
    box.appendChild(hint('Slide the movie slider to a spot in this clip, then:'));
    box.appendChild(el('div', { className: 'row' }, [
      btn('✂ Cut in two here', function () { cutHere(it); }),
      btn('⇤ Start here', function () { trimHere(it, true); }),
      btn('End here ⇥', function () { trimHere(it, false); })
    ]));
    var marking = cutMark && cutMark.id === it.id;
    box.appendChild(el('div', { className: 'row' }, [
      btn(marking ? '✂ ...to here. Cut it out!' : '✂ Cut out a piece: from here...', function () { cutPiece(it); }, marking ? 'primary' : ''),
      marking ? btn('Never mind', function () { cutMark = null; renderClipTab(); }) : null
    ]));
    if (it.type === 'video') {
      var tin0 = it.trimIn;
      box.appendChild(slider('Start at', 0, it.dur, 0.1, it.trimIn, function (v, init) { if (!init) { it.trimIn = Math.min(v, it.trimOut - 0.2); } return fmt1(it.trimIn); }, function () { shiftRanges(it, (it.trimIn - tin0) / (it.speed || 1)); tin0 = it.trimIn; fixRanges(it); changed(); }));
      box.appendChild(slider('End at', 0, it.dur, 0.1, it.trimOut, function (v, init) { if (!init) { it.trimOut = Math.min(it.dur, Math.max(v, it.trimIn + 0.2)); } return fmt1(it.trimOut); }, function () { fixRanges(it); changed(); }));
      box.appendChild(slider('Clip sound', 0, 1, 0.05, it.mute ? 0 : (it.vol == null ? 1 : it.vol), function (v, init) { if (!init) { it.vol = v; it.mute = v === 0; } return Math.round(v * 100) + '%'; }, function () { save(); }));
      box.appendChild(el('h3', { textContent: '⏩ Speed' }));
      var sp = el('div', { className: 'chips' });
      [['🐌 Super slow', 0.25], ['🐢 Slow-mo', 0.5], ['Normal', 1], ['🐇 Fast', 2], ['⚡ Super fast', 4]].forEach(function (o) {
        sp.appendChild(btn(o[0], function () { if (playing) stopPlay(false); scaleRanges(it, (it.speed || 1) / o[1]); it.speed = o[1]; fixRanges(it); playT = layoutStart(it); changed(); }, (it.speed || 1) === o[1] ? 'on' : ''));
      });
      box.appendChild(sp);
      box.appendChild(el('div', { className: 'row', style: 'margin-top:8px' }, [btn('⏪ Play it backwards', function () { reverseVideo(it); })]));
    }
    if (it.type === 'stop') {
      box.appendChild(el('div', { className: 'row' }, [btn('⏪ Play it backwards', function () { if (playing) stopPlay(false); flipRanges(it, itemDur(it)); it.frames.reverse(); changed(); toast('Flipped! Tap again to flip it back.'); })]));
      if (it.slide) {
        box.appendChild(slider('Each photo shows for', 0.5, 10, 0.5, r1(1 / it.fps), function (v, init) { if (!init) { scaleRanges(it, (1 / v) > 0 ? it.fps * v : 1); it.fps = 1 / v; } return fmt1(v); }, function () { fixRanges(it); changed(); }));
      } else {
        box.appendChild(slider('Speed (slower makes it longer)', 1, 24, 1, it.fps, function (v, init) { if (!init) { scaleRanges(it, it.fps / v); it.fps = v; } return v + ' photos a second'; }, function () { fixRanges(it); changed(); }));
        box.appendChild(el('div', { className: 'row' }, [btn('📸 Add or fix photos', function () { openStop(it); })]));
      }
    }
    if (it.type === 'title') {
      box.appendChild(slider('Show for', it.count ? 1 : 0.5, it.page ? 40 : 10, it.count ? 1 : 0.5, it.dur, function (v, init) { if (!init) it.dur = v; return fmt1(v); }, function () { fixRanges(it); changed(); }));
      if (!it.count) box.appendChild(el('div', { className: 'row' }, [btn(it.page ? '✏ Fill in the credits' : '✏ Change words', function () { if (it.page) creditsDialog(it); else titleDialog(it); })]));
    }
    box.appendChild(el('h3', { textContent: '🌗 Fade this clip' }));
    box.appendChild(hint('The clip comes up from black at its start, or goes to black at its end. Its sound fades too.'));
    [['Fade in at the start', 'fadeIn'], ['Fade out at the end', 'fadeOut']].forEach(function (f) {
      box.appendChild(slider(f[0], 0, 4, 0.5, it[f[1]] || 0, function (v, init) { if (!init) { if (v) it[f[1]] = v; else delete it[f[1]]; } return v ? fmt1(v) : 'off'; }, function (v) { save(); if (v) toast('Press play to see the fade!'); }));
    });
    box.appendChild(el('h3', { textContent: '🔍 Crop (zoom in on a part)' }));
    box.appendChild(hint('Or pinch the picture with two fingers.'));
    box.appendChild(slider('Zoom', 1, 4, 0.1, it.zoom || 1, function (v, init) { if (!init) { it.zoom = v; showAt(playT); } return Math.round((it.zoom || 1) * 100) + '%'; }, function () { save(); }));
    box.appendChild(slider('Left / right', -1, 1, 0.1, it.panX || 0, function (v, init) { if (!init) { it.panX = v; showAt(playT); } return ''; }, function () { save(); }));
    box.appendChild(slider('Up / down', -1, 1, 0.1, it.panY || 0, function (v, init) { if (!init) { it.panY = v; showAt(playT); } return ''; }, function () { save(); }));
    box.appendChild(el('h3', { textContent: 'This clip' }));
    box.appendChild(el('div', { className: 'row' }, [
      btn('◀ Move', function () { if (idx > 0) { P.items.splice(idx, 1); P.items.splice(idx - 1, 0, it); changed(); } }),
      btn('Move ▶', function () { if (idx < P.items.length - 1) { P.items.splice(idx, 1); P.items.splice(idx + 1, 0, it); changed(); } }),
      btn('⧉ Copy', function () { var c = JSON.parse(JSON.stringify(it)); c.id = uid(); timed(c).concat(c.stickers || []).forEach(function (f) { f.id = uid(); }); P.items.splice(idx + 1, 0, c); sel = c.id; changed(); }),
      btn('🗑 Delete', function () { confirmBox('Delete this clip?', 'Delete', function () { removeItem(it); }); }, 'danger')
    ]));
  }

  // ---------- stickers tab ----------
  function addSticker(it, st) {
    it.stickers = it.stickers || [];
    st.id = uid(); st.x = 0.5; st.y = 0.4; st.size = st.size || 160;
    it.stickers.push(st);
    if (playing) stopPlay(false);
    var start = layoutStart(it); if (playT < start || playT >= start + itemDur(it)) playT = start + 0.001;
    changed(); toast(st.kind === 'banner' ? 'Banner added!' : 'Drag it on the picture to move it!');
  }
  function wordsDialog(title, kind, it, st) {
    var d = { font: st ? st.font : 'Plain' };
    var inp = el('input', { type: 'text', maxLength: 24, placeholder: kind === 'pow' ? 'POW!' : 'Hello!', value: st ? st.text : '' });
    modal([el('h2', { textContent: title }), inp, el('label', { textContent: 'Font' }), fontRow(d), el('div', { className: 'row' }, [btn('Cancel', closeModal), btn(st ? 'Done' : 'Add', function () {
      var text = inp.value.trim() || (kind === 'pow' ? 'POW!' : 'Hello!');
      closeModal();
      if (st) { st.text = text; st.font = d.font; changed(); } else addSticker(it, { kind: kind, text: text, font: d.font, size: 170 });
    }, 'primary')])]);
  }
  // A strip across the top or bottom of the picture, like on the TV news.
  // The ready-made labels stay folded away: when they sat between the typing boxes, putting the keyboard away moved them under the finger.
  function bannerDialog(it, st) {
    var d = st ? { pos: st.pos, color: st.color, font: st.font } : { pos: 'bottom', color: '#e63946', font: 'Plain' };
    var lab = el('input', { type: 'text', maxLength: 18, value: st ? st.label || '' : '', placeholder: 'NEWS FLASH' });
    var txt = el('input', { type: 'text', maxLength: 90, placeholder: 'What does the banner say?', value: st ? st.text || '' : '' });
    var noLab = !!st && !st.label;
    var presets = el('div', { className: 'chips', hidden: true });
    var fold = btn('Pick a ready-made label ▾', function () { presets.hidden = !presets.hidden; });
    ['NEWS FLASH', 'BREAKING NEWS', 'LIVE', 'WEATHER', 'SPORTS', 'COMING SOON', 'MEANWHILE...'].forEach(function (p) { presets.appendChild(btn(p, function () { lab.value = p; noLab = false; presets.hidden = true; })); });
    presets.appendChild(btn('No label', function () { lab.value = ''; noLab = true; lab.placeholder = '(no label)'; presets.hidden = true; }));
    var posRow = el('div', { className: 'chips' });
    var posBtn = function (name, v) { var b = btn(name, function () { d.pos = v; Array.prototype.forEach.call(posRow.children, function (x) { x.classList.toggle('on', x === b); }); }, d.pos === v ? 'on' : ''); posRow.appendChild(b); };
    posBtn('At the bottom', 'bottom'); posBtn('At the top', 'top');
    var cols = el('div', { className: 'swatches' });
    ['#e63946', '#1d4ed8', '#2a9d8f', '#cf2f72', '#7a4fc4', '#f59e0b', '#111111'].forEach(function (c) {
      var b = btn('', function () { d.color = c; Array.prototype.forEach.call(cols.children, function (x) { x.classList.toggle('on', x === b); }); }, d.color === c ? 'on' : '');
      b.style.background = c; cols.appendChild(b);
    });
    modal([el('h2', { textContent: '📰 Banner' }),
      el('label', { textContent: 'The words (long words slide along like a news ticker)' }), txt,
      el('label', { textContent: 'Your label on the left (type anything)' }), lab,
      el('label', { textContent: 'Label color' }), cols, posRow,
      el('label', { textContent: 'Font', style: 'margin-top:12px' }), fontRow(d),
      el('div', { style: 'margin:12px 0' }, [fold]), presets,
      el('div', { className: 'row' }, [btn('Cancel', closeModal), btn(st ? 'Done' : 'Add', function () {
        var v = { kind: 'banner', label: lab.value.trim() || (noLab ? '' : 'NEWS FLASH'), text: txt.value.trim() || 'Something amazing just happened!', pos: d.pos, color: d.color, font: d.font };
        closeModal();
        if (st) { Object.keys(v).forEach(function (k) { st[k] = v[k]; }); changed(); } else addSticker(it, v);
      }, 'primary')])]);
  }
  function renderStTab() {
    var box = $('stTab'); box.innerHTML = '';
    var it = sel && item(sel);
    box.appendChild(el('h3', { textContent: 'Stickers on this clip' }));
    if (!it) { box.appendChild(el('div', { className: 'empty', textContent: 'Tap a clip on the bottom, then pick a sticker here.' })); return; }
    var dur = itemDur(it), start = layoutStart(it);
    (it.stickers || []).forEach(function (st) {
      var kids = [el('div', { className: 'top' }, [el('span', { textContent: stickerLabel(st) }), el('span', null, [
        st.kind === 'banner' ? btn('✏ Change', function () { bannerDialog(it, st); }) : st.kind === 'bubble' || st.kind === 'pow' ? btn('✏ Change', function () { wordsDialog('✏ What does it say?', st.kind, it, st); }) : null,
        btn('✕', function () { it.stickers.splice(it.stickers.indexOf(st), 1); changed(); })])])];
      if (st.kind !== 'banner') {
        kids.push(slider('Size', 40, 520, 10, st.size || 160, function (v, init) { if (!init) { st.size = v; showAt(playT); } return ''; }, function () { save(); }));
        kids.push(slider('Tilt', -180, 180, 5, Math.round((st.rot || 0) * 180 / Math.PI / 5) * 5, function (v, init) { if (!init) { st.rot = v * Math.PI / 180; showAt(playT); } return ''; }, function () { save(); }));
      }
      if (st.from == null) {
        kids.push(el('div', { className: 'row' }, [el('span', { className: 'hint', textContent: 'Shows for the whole clip.' }), btn('⏱ Only on a part', function () {
          var local = clamp(playT - start, 0, Math.max(0, dur - 0.1));
          if (local > dur - 0.3) local = 0;
          st.from = r1(local); st.to = Math.min(dur, r1(local + 2)); changed();
        })]));
      } else {
        kids.push(el('div', { className: 'row' }, [btn('Whole clip', function () { delete st.from; delete st.to; changed(); })]));
        kids.push(slider('Shows from', 0, dur, 0.1, st.from, function (v, init) { if (!init) { st.from = Math.min(v, st.to - 0.1); showAt(start + st.from + 0.01); } return fmt1(st.from); }, function () { changed(); }));
        kids.push(slider('Goes away at', 0, dur, 0.1, Math.min(st.to, dur), function (v, init) { if (!init) { st.to = Math.min(dur, Math.max(v, st.from + 0.1)); showAt(start + Math.max(0, st.to - 0.05)); } return fmt1(Math.min(st.to, dur)); }, function () { changed(); }));
      }
      box.appendChild(el('div', { className: 'fx' }, kids));
    });
    box.appendChild(hint('Tap one to add it, then drag it on the picture. Pinch it with two fingers (or use Size and Tilt) to make it fit. "Only on a part" lets you pick the seconds of this clip when it shows.'));
    var chips = el('div', { className: 'chips' });
    chips.appendChild(el('h4', { textContent: 'Put it on someone' }));
    chips.appendChild(btn('👀 Googly eyes', function () { addSticker(it, { kind: 'eyes' }); }));
    Art.stickers.forEach(function (a) { chips.appendChild(btn(a.label, function () { addSticker(it, { kind: 'art', art: a.id, size: a.id === 'redNose' || a.id === 'blush' ? 80 : 200 }); })); });
    chips.appendChild(el('h4', { textContent: 'Words' }));
    chips.appendChild(btn('💬 Speech bubble', function () { wordsDialog('💬 What does it say?', 'bubble', it); }));
    chips.appendChild(btn('💥 Comic burst', function () { wordsDialog('💥 What does it say?', 'pow', it); }));
    chips.appendChild(btn('📰 Banner (like NEWS FLASH)', function () { bannerDialog(it); }));
    Object.keys(EMOJI).forEach(function (g) {
      chips.appendChild(el('h4', { textContent: g }));
      EMOJI[g].forEach(function (ch) { chips.appendChild(btn(ch, function () { addSticker(it, { kind: 'emoji', ch: ch }); })); });
    });
    box.appendChild(chips);
  }

  // ---------- filters tab ----------
  function renderFxTab() {
    var box = $('fxTab'); box.innerHTML = '';
    var it = sel && item(sel);
    box.appendChild(el('h3', { textContent: 'Filters and effects on this clip' }));
    if (!it) box.appendChild(el('div', { className: 'empty', textContent: 'Tap a clip on the bottom, then pick a filter here.' }));
    else {
      var dur = itemDur(it), start = layoutStart(it);
      (it.filters || []).forEach(function (f) {
        box.appendChild(el('div', { className: 'fx', style: 'margin-bottom:8px' }, [
          el('div', { className: 'top' }, [el('span', { textContent: '✨ ' + f.name }),
            el('span', null, [btn('Whole clip', function () { f.from = 0; f.to = dur; changed(); }), btn('✕', function () { it.filters.splice(it.filters.indexOf(f), 1); changed(); })])]),
          slider('From', 0, dur, 0.1, f.from, function (v, init) { if (!init) { f.from = Math.min(v, f.to - 0.1); showAt(start + f.from + 0.01); } return fmt1(f.from); }, function () { changed(); }),
          slider('To', 0, dur, 0.1, Math.min(f.to, dur), function (v, init) { if (!init) { f.to = Math.min(dur, Math.max(v, f.from + 0.1)); showAt(start + Math.max(0, f.to - 0.05)); } return fmt1(Math.min(f.to, dur)); }, function () { changed(); })
        ]));
      });
      box.appendChild(hint('Tap one to add it. Then slide From and To to pick just a part, or tap Whole clip.'));
      var chips = el('div', { className: 'chips' }), lastG = '';
      Object.keys(FILTERS).forEach(function (name) {
        var g = FILTERS[name].g;
        if (g !== lastG) { chips.appendChild(el('h4', { textContent: g === 'Flying effects' ? 'Flying effects (they go over the video)' : g })); lastG = g; }
        chips.appendChild(btn(g === 'Flying effects' ? name : '+ ' + name, function () {
          it.filters = it.filters || [];
          // A new filter starts where the movie slider is and covers the next 2 seconds (or to the end of the clip).
          var local = clamp(playT - start, 0, Math.max(0, dur - 0.1));
          if (local > dur - 0.2) local = 0;
          it.filters.push({ id: uid(), name: name, from: r1(local), to: Math.min(dur, r1(local + (g === 'Flying effects' ? 4 : 2))) });
          changed(); toast(name + ' added!');
        }));
      });
      box.appendChild(chips);
      box.appendChild(el('h3', { textContent: 'How this clip comes in' }));
      var mine = el('div', { className: 'chips' });
      mine.appendChild(btn('Same as the movie', function () { delete it.trans; save(); renderFxTab(); }, !it.trans ? 'on' : ''));
      TRANS.forEach(function (name) {
        mine.appendChild(btn(name, function () { it.trans = name; save(); renderFxTab(); if (name !== 'None') toast(name + ' will play when this clip starts. Press play to see it!'); }, it.trans === name ? 'on' : ''));
      });
      box.appendChild(mine);
    }
    box.appendChild(el('h3', { textContent: 'Between clips (the whole movie)' }));
    var tc = el('div', { className: 'chips' });
    TRANS.forEach(function (name) {
      tc.appendChild(btn(name, function () { P.trans = name; save(); renderFxTab(); if (name !== 'None') toast(name + ' will play between your clips. Press play to see it!'); }, (P.trans || 'None') === name ? 'on' : ''));
    });
    box.appendChild(tc);
  }

  // ---------- sounds tab ----------
  var PACK = { sfx: [], music: [] };
  var MIC_MSG = 'The microphone is not allowed yet. Close the app, open it again, and tap Allow when it asks.';
  function sfxChip(s) {
    return el('span', { style: 'display:inline-flex;gap:2px' }, [
      btn('🔈 ' + s.name, function () { audio(); playOnce(s); }),
      btn('+', function () { var c = JSON.parse(JSON.stringify(s)); c.id = uid(); c.at = r1(playT); c.vol = 1; addSfx(c); })
    ]);
  }
  function renderSoundTab() {
    var box = $('soundTab'); box.innerHTML = '';
    box.appendChild(el('h3', { textContent: 'Sounds in this movie' }));
    if (!P.sfx.length) box.appendChild(el('div', { className: 'empty', textContent: 'None yet. Slide the movie slider to the right moment, then tap + next to a sound.' }));
    P.sfx.slice().sort(function (a, b) { return a.at - b.at; }).forEach(function (s) {
      box.appendChild(el('div', { className: 'sfxItem' }, [
        el('span', { textContent: fmt1(s.at) + '  ' + s.name }),
        btn('◀', function () { s.at = Math.max(0, r1(s.at - 0.1)); save(); renderSoundTab(); }),
        btn('▶', function () { s.at = r1(s.at + 0.1); save(); renderSoundTab(); }),
        btn('🔈', function () { audio(); playOnce(s); }),
        btn('✕', function () { P.sfx.splice(P.sfx.indexOf(s), 1); if (s.blobId) freeUnused([s.blobId]); save(); renderSoundTab(); })
      ]));
    });
    var vo = btn('🎤 Hold to talk over the movie', function () {});
    vo.style.touchAction = 'none';
    vo.addEventListener('pointerdown', function (e) { e.preventDefault(); try { vo.setPointerCapture(e.pointerId); } catch (err) {} voiceStart(vo); });
    vo.addEventListener('pointerup', voiceStop);
    vo.addEventListener('pointercancel', voiceStop);
    vo.addEventListener('contextmenu', function (e) { e.preventDefault(); });
    box.appendChild(el('div', { className: 'row', style: 'margin-top:10px' }, [vo, btn('🎙 Record my own sound', recordSoundDialog)]));
    box.appendChild(el('h3', { id: 'sfxAt', textContent: 'Tap to hear, + to add at ' + fmt1(playT) }));
    var groups = {}, order = [];
    PACK.sfx.forEach(function (s) { if (!groups[s.group]) { groups[s.group] = []; order.push(s.group); } groups[s.group].push(s); });
    order.forEach(function (gname) {
      box.appendChild(el('h3', { textContent: gname }));
      var chips = el('div', { className: 'chips' });
      groups[gname].forEach(function (s) { chips.appendChild(sfxChip({ kind: 'pack', name: s.name, path: s.path })); });
      box.appendChild(chips);
    });
    if (order.length) box.appendChild(hint('Below are the cartoon and game sounds, made by the app.'));
    LCASounds.sfxGroups.forEach(function (g) {
      box.appendChild(el('h3', { textContent: g[0] }));
      var chips = el('div', { className: 'chips' });
      g[1].forEach(function (name) { chips.appendChild(sfxChip({ kind: 'builtin', name: name })); });
      box.appendChild(chips);
    });
  }
  // Voiceover: hold the button, the movie plays quietly from the slider, and the microphone records until you let go.
  var VO = null;
  window.addEventListener('pointerup', function () { voiceStop(); });
  window.addEventListener('pointercancel', function () { voiceStop(); });
  function voiceStart(button) {
    if (VO) return;
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { toast(MIC_MSG); return; }
    if (!P.items.length) { toast('Add a clip first!'); return; }
    if (playing) stopPlay(false);
    var st = VO = { held: true, rec: null, chunks: [], at: playT >= totalDur() - 0.05 ? 0 : playT, button: button };
    button.textContent = '🔴 Recording... let go to stop'; button.classList.add('primary');
    navigator.mediaDevices.getUserMedia({ audio: true }).then(function (stream) {
      st.stream = stream;
      if (!st.held) { voiceFinish(st, false); return; }
      var mime = pickMime(['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4']);
      st.rec = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream);
      st.rec.ondataavailable = function (e) { if (e.data && e.data.size) st.chunks.push(e.data); };
      st.rec.onstop = function () { voiceFinish(st, true); };
      st.rec.start();
      audio(); speaker.gain.value = 0.15;
      play(st.at, function (fin) { if (fin) voiceStop(); });
    }).catch(function (e) { log('ERR', 'voice: ' + errText(e), true); voiceFinish(st, false); toast(MIC_MSG); });
  }
  function voiceStop() {
    var st = VO; if (!st || !st.held) return;
    st.held = false;
    if (st.rec && st.rec.state === 'recording') st.rec.stop();
    else if (st.stream) voiceFinish(st, false);
  }
  function voiceFinish(st, keep) {
    if (VO === st) VO = null;
    if (st.stream) st.stream.getTracks().forEach(function (t) { t.stop(); });
    if (speaker) speaker.gain.value = 1;
    playTok++; if (playing) stopPlay(false);
    st.button.textContent = '🎤 Hold to talk over the movie'; st.button.classList.remove('primary');
    if (!P) return;
    if (!keep || !st.chunks.length) { showAt(st.at); return; }
    var blob = new Blob(st.chunks, { type: (st.rec && st.rec.mimeType) || 'audio/webm' });
    putBlob(blob).then(function (id) {
      if (!P) return;
      var n = P.sfx.filter(function (x) { return x.voice; }).length + 1;
      addSfx({ id: uid(), kind: 'rec', voice: true, name: 'My voice ' + n, blobId: id, at: r1(st.at), vol: 1 });
      showAt(st.at);
    }).catch(saveFail);
  }
  function addSfx(s) { P.sfx.push(s); save(); renderSoundTab(); toast(s.name + ' added at ' + fmt1(s.at)); }
  function pickMime(list) { for (var i = 0; i < list.length; i++) if (window.MediaRecorder && MediaRecorder.isTypeSupported(list[i])) return list[i]; return ''; }
  function recordSoundDialog() {
    if (playing) stopPlay(false);
    var stream = null, rec = null, chunks = [], state = el('p', { textContent: 'Tap Start, make your sound, then tap Stop.' });
    var go = btn('● Start', function () {
      if (rec && rec.state === 'recording') { rec.stop(); return; }
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { state.textContent = MIC_MSG; return; }
      navigator.mediaDevices.getUserMedia({ audio: true }).then(function (s) {
        stream = s; chunks = [];
        var mime = pickMime(['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4']);
        rec = mime ? new MediaRecorder(s, { mimeType: mime }) : new MediaRecorder(s);
        rec.ondataavailable = function (e) { if (e.data && e.data.size) chunks.push(e.data); };
        rec.onstop = function () {
          s.getTracks().forEach(function (t) { t.stop(); }); stream = null;
          var blob = new Blob(chunks, { type: rec.mimeType || 'audio/webm' });
          putBlob(blob).then(function (id) {
            var n = P.sfx.filter(function (x) { return x.kind === 'rec'; }).length + 1;
            closeModal(); addSfx({ id: uid(), kind: 'rec', name: 'My sound ' + n, blobId: id, at: r1(playT), vol: 1 });
          }).catch(function (e) { closeModal(); saveFail(e); });
        };
        rec.start(); go.textContent = '■ Stop'; state.textContent = 'Recording... tap Stop when you are done.';
      }).catch(function (e) { log('ERR', 'record sound: ' + errText(e), true); state.textContent = MIC_MSG; });
    }, 'primary');
    modal([el('h2', { textContent: '🎙 Record a sound' }), state, el('div', { className: 'row' }, [btn('Cancel', closeModal), go])],
      function () { if (rec && rec.state === 'recording') { rec.onstop = null; rec.stop(); } if (stream) stream.getTracks().forEach(function (t) { t.stop(); }); });
  }

  // ---------- music tab: each song plays on its own part of the movie ----------
  var musicPrev = null;
  function stopMusicPreview() { if (musicPrev) { try { musicPrev.stop(); } catch (e) {} musicPrev = null; } }
  function previewSong(m) {
    stopMusicPreview();
    if (playing) return;
    bufferFor(m).then(function (b) {
      if (!b || playing) return;
      stopMusicPreview();
      var a = audio(), n = a.createBufferSource(); n.buffer = b; n.connect(speaker); n.start(); n.stop(a.currentTime + 6); musicPrev = n;
    });
  }
  function songEnd(s) { return s.to == null ? totalDur() : s.to; }
  // A new song starts at the movie slider and plays until the next song (or the end). The song that was playing there stops where the new one starts.
  function addSong(m) {
    var tot = totalDur(), at = playT < 0.3 || playT >= tot - 0.3 ? 0 : r1(playT), gone = [];
    P.songs = P.songs.filter(function (s) { if (Math.abs((s.from || 0) - at) <= 0.05) { if (s.blobId && s.blobId !== m.blobId) gone.push(s.blobId); return false; } return true; });
    var later = P.songs.filter(function (s) { return (s.from || 0) > at; }).sort(function (a, b) { return a.from - b.from; })[0];
    P.songs.forEach(function (s) { if ((s.from || 0) < at && songEnd(s) > at) s.to = at; });
    m.id = uid(); m.music = true; m.vol = 0.5; m.fadeIn = false; m.fadeOut = true; m.from = at; m.to = later ? later.from : null;
    P.songs.push(m);
    if (gone.length) freeUnused(gone);
    save(); renderMusicTab(); previewSong(m);
    toast(at ? m.name + ' starts at ' + fmt1(at) : m.name + ' added!');
  }
  function songChip(m) {
    return el('span', { style: 'display:inline-flex;gap:2px' }, [
      btn('🎵 ' + m.name, function () { audio(); previewSong(JSON.parse(JSON.stringify(m))); }),
      btn('+', function () { audio(); addSong(JSON.parse(JSON.stringify(m))); })
    ]);
  }
  function renderMusicTab() {
    var box = $('musicTab'); box.innerHTML = '';
    var tot = totalDur();
    box.appendChild(el('h3', { textContent: 'Music in this movie' }));
    if (!P.songs.length) box.appendChild(el('div', { className: 'empty', textContent: 'No music yet. Tap a song below to hear it, and + to put it in.' }));
    P.songs.slice().sort(function (a, b) { return (a.from || 0) - (b.from || 0); }).forEach(function (s) {
      var redo = function () { save(); renderMusicTab(); };
      box.appendChild(el('div', { className: 'fx', style: 'margin-bottom:8px' }, [
        el('div', { className: 'top' }, [el('span', { textContent: '🎵 ' + s.name }),
          btn('✕', function () { stopMusicPreview(); P.songs.splice(P.songs.indexOf(s), 1); if (s.blobId) freeUnused([s.blobId]); redo(); })]),
        el('p', { className: 'hint', style: 'text-align:left;margin:4px 0', textContent: 'Plays from ' + fmt1(s.from || 0) + ' to ' + (s.to == null ? 'the end of the movie' : fmt1(s.to)) }),
        el('div', { className: 'row' }, [
          btn('⇤ Start at the slider', function () { var t = r1(playT); if (t > songEnd(s) - 0.5) return toast('Slide the movie slider to before this song ends.'); s.from = t; redo(); }),
          btn('End at the slider ⇥', function () { var t = r1(playT); if (t < (s.from || 0) + 0.5) return toast('Slide the movie slider to after this song starts.'); s.to = t >= tot - 0.1 ? null : t; redo(); }),
          btn('Whole movie', function () { s.from = 0; s.to = null; redo(); })
        ]),
        el('div', { className: 'row' }, [
          btn((s.fadeIn ? '✓ ' : '') + 'Fade in', function () { s.fadeIn = !s.fadeIn; redo(); }, s.fadeIn ? 'on' : ''),
          btn((s.fadeOut !== false ? '✓ ' : '') + 'Fade out', function () { s.fadeOut = s.fadeOut === false; redo(); }, s.fadeOut !== false ? 'on' : '')
        ]),
        slider('Loudness', 0, 1, 0.05, s.vol == null ? 0.5 : s.vol, function (v, init) { if (!init) s.vol = v; return Math.round(v * 100) + '%'; }, function () { save(); })
      ]));
    });
    box.appendChild(hint('To put music on just a part: slide the movie slider to where it should start and tap +. Then slide to where it should stop and tap "End at the slider".'));
    box.appendChild(el('h3', { id: 'musAt', textContent: 'Tap to hear, + to add starting at ' + fmt1(playT) }));
    var chips = el('div', { className: 'chips' });
    LCASounds.musicNames.forEach(function (name) { chips.appendChild(songChip({ kind: 'builtin', music: true, name: name })); });
    PACK.music.forEach(function (s) { chips.appendChild(songChip({ kind: 'pack', music: true, name: s.name, path: s.path })); });
    box.appendChild(chips);
    var fileIn = el('input', { type: 'file', accept: 'audio/*', hidden: true });
    fileIn.addEventListener('change', function () {
      var f = fileIn.files[0]; if (!f) return;
      putBlob(f).then(function (id) { audio(); addSong({ kind: 'file', music: true, name: (f.name || 'My music').replace(/\.[a-z0-9]+$/i, '').slice(0, 30), blobId: id }); }).catch(saveFail);
    });
    box.appendChild(el('div', { className: 'row', style: 'margin-top:10px' }, [btn('📁 Use a song file from the tablet', function () { fileIn.click(); }), fileIn]));
  }

  // ---------- title and credits cards ----------
  var COLORS = ['#ffffff', '#ffd23f', '#ff8fb8', '#4de1c1', '#6c4cf1', '#3b2240', '#000000', '#e63946', '#2a9d8f'];
  var CREDITS = [['Just a title', '', 'Type your title here'], ['Directed by', 'Directed by', 'Type the name'], ['Starring', 'Starring', 'Type the names, one on each line'],
    ['Cast', 'Cast', 'Type the names, one on each line'], ['Written by', 'Written by', 'Type the name'], ['Filmed by', 'Filmed by', 'Type the name'],
    ['Music by', 'Music by', 'Type the name'], ['A film by', 'A film by', 'Type the name'], ['Special thanks to', 'Special thanks to', 'Type the names'], ['The End', '', 'The End']];
  function titleDialog(it) {
    var isNew = !it;
    var d = it ? { color: it.color, bg: it.bg, font: it.font, move: it.move } : { color: '#ffffff', bg: '#6c4cf1', font: 'Plain', move: 'Still' };
    var moves = el('div', { className: 'chips' });
    MOVES.forEach(function (m) { var b = btn(m, function () { d.move = m; Array.prototype.forEach.call(moves.children, function (x) { x.classList.toggle('on', x === b); }); }, (d.move || 'Still') === m ? 'on' : ''); moves.appendChild(b); });
    var head = el('input', { type: 'text', maxLength: 30, placeholder: 'Small top line, like "Directed by" (or leave empty)', value: it ? it.head || '' : '' });
    var ta = el('textarea', { rows: 3, placeholder: 'Type your title here', value: it ? it.text : '', maxLength: 160 });
    var presets = el('div', { className: 'chips' });
    CREDITS.forEach(function (c) { presets.appendChild(btn(c[0], function () { head.value = c[1]; ta.placeholder = c[2]; if (c[0] === 'The End' && !ta.value.trim()) ta.value = 'The End'; ta.focus(); })); });
    function sw(key) {
      var row = el('div', { className: 'swatches' });
      COLORS.forEach(function (c) {
        var b = btn('', function () { d[key] = c; Array.prototype.forEach.call(row.children, function (x) { x.classList.toggle('on', x === b); }); }, d[key] === c ? 'on' : '');
        b.style.background = c; row.appendChild(b);
      });
      return row;
    }
    modal([el('h2', { textContent: '🔤 Title or credits card' }), isNew ? el('div', { className: 'row', style: 'justify-content:flex-start;margin-bottom:12px' }, [btn('📜 Whole credits page', function () { closeModal(); creditsDialog(null); }), btn('🎞 3-2-1 countdown', function () { closeModal(); var c = { id: uid(), type: 'title', count: true, text: '', dur: 3, filters: [] }; P.items.unshift(c); sel = c.id; playT = 0; changed(); toast('Countdown added at the start!'); })]) : null,
      hint('Tap a ready-made card, then type the name:'), presets, head, ta,
      el('label', { textContent: 'Font' }), fontRow(d), el('label', { textContent: 'How the words move', style: 'margin-top:12px' }), moves,
      el('label', { textContent: 'Word color' }), sw('color'), el('label', { textContent: 'Background color' }), sw('bg'),
      el('div', { className: 'row' }, [btn('Cancel', closeModal), btn('Done', function () {
        var text = ta.value.trim() || (head.value.trim() ? 'Me' : 'My Movie');
        if (isNew) { it = { id: uid(), type: 'title', head: head.value.trim(), text: text, color: d.color, bg: d.bg, font: d.font, move: d.move, dur: head.value.trim() ? 3 : 2.5, filters: [] }; insertItem(it); }
        else { it.head = head.value.trim(); it.text = text; it.color = d.color; it.bg = d.bg; it.font = d.font; it.move = d.move; }
        closeModal(); changed();
      }, 'primary')])], null, true);
  }
  // The credits page is a form: fill in the names and the page is made. Empty places are left out.
  var ROWS = [['title', '', 'Movie name', 1], ['dir', 'Directed by', 'Name', 0], ['wri', 'Written by', 'Name', 0], ['star', 'Starring', 'Names, one on each line', 0], ['film', 'Filmed by', 'Name', 0],
    ['mus', 'Music and sounds by', 'Name', 0], ['thx', 'Special thanks to', 'Names, one on each line', 0], ['end', '', 'Last line', 1]];
  function creditsDialog(it) {
    var isNew = !it, old = {}, ins = {};
    if (it) it.page.rows.forEach(function (r) { old[r.k] = r.t; });
    else { old.title = P.name === 'My movie' ? '' : P.name; old.end = 'The End'; }
    var d = it ? { look: it.page.look, roll: it.page.roll, font: it.font } : { look: 'Movie theater', roll: true, font: '' };
    var cv = el('canvas', { className: 'preview' }); cv.width = 480; cv.height = 270;
    var make = function () { return { type: 'title', text: 'Credits', font: d.font, page: { look: d.look, roll: d.roll, rows: ROWS.map(function (r) { return { k: r[0], h: r[1], t: ins[r[0]].value, big: !!r[3] }; }) } }; };
    var draw = function () { var g = cv.getContext('2d'); g.save(); g.scale(0.5, 0.5); try { drawCredits(g, make(), 0, 1); } catch (e) {} g.restore(); };
    var form = el('div', { className: 'form' });
    ROWS.forEach(function (r) {
      var many = r[0] === 'star' || r[0] === 'thx', inp = el(many ? 'textarea' : 'input', { maxLength: many ? 300 : 60, placeholder: r[2], value: old[r[0]] || '' });
      if (many) inp.rows = 3; else inp.type = 'text';
      inp.addEventListener('input', draw); ins[r[0]] = inp;
      form.appendChild(el('label', null, [r[1] || r[2], inp]));
    });
    var pick = function (names, cur, fn) {
      var row = el('div', { className: 'chips', style: 'margin-bottom:10px' });
      names.forEach(function (n) { var b = btn(n, function () { fn(n); Array.prototype.forEach.call(row.children, function (x) { x.classList.toggle('on', x === b); }); draw(); }, n === cur ? 'on' : ''); row.appendChild(b); });
      return row;
    };
    modal([el('h2', { textContent: '📜 Credits page' }), hint('Fill in the names. Leave a place empty and it is left out.'), cv,
      pick(Object.keys(LOOKS), d.look, function (n) { d.look = n; d.font = ''; }),
      pick(['Roll up like a real movie', 'Stay still'], d.roll ? 'Roll up like a real movie' : 'Stay still', function (n) { d.roll = n !== 'Stay still'; }), form,
      el('div', { className: 'row' }, [btn('Cancel', closeModal), btn('Done', function () {
        var n = make(), lines = 0;
        n.page.rows.forEach(function (r) { String(r.t).split('\n').forEach(function (l) { if (l.trim()) lines++; }); });
        if (!lines) { toast('Fill in at least one place first.'); return; }
        var L = LOOKS[d.look]; n.bg = L.bg; n.color = L.color;
        var len = d.roll ? clamp(4 + lines, 6, 40) : clamp(2 + lines * 0.5, 3, 10);
        if (isNew) { n.id = uid(); n.dur = len; n.filters = []; P.items.push(n); sel = n.id; playT = layoutStart(n) + 0.01; }   // credits go at the end else { ['font', 'page', 'bg', 'color'].forEach(function (k) { it[k] = n[k]; }); it.dur = len; fixRanges(it); }
        closeModal(); changed(); if (d.roll) toast('Press play to see the credits roll!');
      }, 'primary')])], null, true);
    draw();
  }
  $('addCredits').addEventListener('click', function () { if (playing) stopPlay(false); creditsDialog(null); });

  // ---------- trailer maker: picks short bits from the movie and puts words and music around them ----------
  var TRAILERS = {
    '💥 Action': { music: 'Adventure', font: 'Chunky', bg: '#000000', color: '#ffd23f', words: ['Get ready...', 'For the biggest movie ever'], trans: 'Flash' },
    '😂 Funny': { music: 'Silly march', font: 'Fun', bg: '#cf2f72', color: '#ffffff', words: ['Uh-oh...', 'This is going to be silly'], trans: 'Slide' },
    '👻 Spooky': { music: 'Spooky night', font: 'Spooky', bg: '#12081c', color: '#c8ff9e', words: ['Do not watch alone...', 'If you dare'], trans: 'Fade' },
    '💖 Sweet': { music: 'Dreamy piano', font: 'Fancy', bg: '#fff0f6', color: '#a81d58', words: ['Once upon a time...', 'A story about friends'], trans: 'Fade' }
  };
  function makeTrailer(name, w1, w2) {
    var T = TRAILERS[name], src = P.items.filter(function (i) { return i.type !== 'title'; }), total = 0, bits = [], n, i;
    src.forEach(function (it) { total += itemDur(it); });
    n = clamp(Math.floor(total / 2), 1, 6);
    // Take a bit from the middle of each equal slice of the movie, so the whole story is hinted at.
    for (i = 0; i < n; i++) {
      var at = total * (i + 0.5) / n, k = 0;
      while (k < src.length - 1 && at >= itemDur(src[k])) { at -= itemDur(src[k]); k++; }
      var it = src[k], d = itemDur(it), len = Math.min(2, d), from = clamp(at - len / 2, 0, d - len), c = JSON.parse(JSON.stringify(it));
      c.id = uid(); c.stickers = (c.stickers || []).filter(function (s) { return s.from == null && s.kind !== 'banner'; });
      c.filters = (c.filters || []).filter(function (f) { return f.from <= from + 0.1 && f.to >= from + len - 0.1; }).map(function (f) { f.from = 0; f.to = len; return f; });
      delete c.fadeIn; delete c.fadeOut; delete c.trans; delete c.toLib; delete c.isNew;
      if (c.type === 'video') { c.trimIn = it.trimIn + from * (it.speed || 1); c.trimOut = Math.min(it.trimOut, c.trimIn + len * (it.speed || 1)); }
      else { var f0 = Math.floor(from * it.fps); c.frames = it.frames.slice(f0, f0 + Math.max(1, Math.round(len * it.fps))); }
      bits.push(c);
    }
    var card = function (text, head, dur, move) { return { id: uid(), type: 'title', head: head, text: text, color: T.color, bg: T.bg, font: T.font, move: move, dur: dur, filters: [] }; };
    var half = Math.ceil(bits.length / 2), items = [card(w1, '', 2, 'Zoom in')].concat(bits.slice(0, half), [card(w2, '', 2, 'Zoom in')], bits.slice(half), [card(P.name, 'Coming soon', 3.5, 'Bounce')]);
    items[items.length - 1].fadeOut = 1;
    return migrate({ id: uid(), name: (P.name.slice(0, 32) + ' trailer'), group: P.group || 'Trailers', items: items, sfx: [], trans: T.trans,
      songs: [{ id: uid(), kind: 'builtin', music: true, name: T.music, vol: 0.5, fadeIn: false, fadeOut: true, from: 0, to: null }] });
  }
  $('trailerBtn').addEventListener('click', function () {
    if (playing) stopPlay(false);
    if (!P.items.some(function (i) { return i.type !== 'title'; })) { toast('Film something or add some clips first. Then the app can make a trailer.'); return; }
    var pick = Object.keys(TRAILERS)[0];
    var a = el('input', { type: 'text', maxLength: 60, value: TRAILERS[pick].words[0] }), b = el('input', { type: 'text', maxLength: 60, value: TRAILERS[pick].words[1] });
    var chips = el('div', { className: 'chips', style: 'margin-bottom:12px' });
    Object.keys(TRAILERS).forEach(function (n) {
      var c = btn(n, function () { pick = n; a.value = TRAILERS[n].words[0]; b.value = TRAILERS[n].words[1]; Array.prototype.forEach.call(chips.children, function (x) { x.classList.toggle('on', x === c); }); }, n === pick ? 'on' : '');
      chips.appendChild(c);
    });
    modal([el('h2', { textContent: '🎞 Make a trailer' }), hint('The app picks short bits from this movie and adds words and music. It makes a new movie, so this one stays the same, and you can change anything afterwards.'),
      el('label', { textContent: 'What kind?' }), chips, el('label', { textContent: 'First words' }), a, el('label', { textContent: 'Words in the middle' }), b,
      el('div', { className: 'row' }, [btn('Cancel', closeModal), btn('Make it!', function () {
        var np = makeTrailer(pick, a.value.trim() || 'Coming soon...', b.value.trim() || 'Get ready'), left = undoIds();
        closeModal(); busy('🎞 Making the trailer...');
        saveNow().then(function () { return putProject(np); }).then(function () {
          closeModal(); playTok++; Object.keys(vids).forEach(dropVideo);
          openProject(np); gcSoon(left); toast('Your trailer is ready. Press play!');
        }).catch(function (e) { closeModal(); saveFail(e); });
      }, 'primary')])]);
  });
  $('addTitle').addEventListener('click', function () { if (playing) stopPlay(false); titleDialog(null); });

  // ---------- camera helpers ----------
  var camStream = null, facing = 'environment', camTok = 0, camWant = null;
  var camZoom = { native: false, min: 1, max: 4, val: 1, track: null, el: null };
  var CAM_HELP = 'The camera is not ready yet. Wait a second, or tap Flip camera.';
  // Always let go of the camera when it is not needed: a camera that stays held can leave the tablet stuck until it is restarted.
  function stopCam() {
    camTok++;
    if (camStream) { camStream.getTracks().forEach(function (t) { try { t.stop(); } catch (e) {} }); camStream = null; log('cam', 'off'); }
  }
  function camMsg(msgEl, text, retry) {
    msgEl.innerHTML = '';
    msgEl.appendChild(el('p', { textContent: text }));
    if (retry) msgEl.appendChild(btn('🔄 Try the camera again', retry, 'primary'));
    msgEl.hidden = false;
  }
  function startCam(videoEl, withMic, msgEl) {
    stopCam();
    var tok = camTok;
    msgEl.hidden = true; camWant = { v: videoEl, mic: withMic, msg: msgEl };
    var again = function () { startCam(videoEl, withMic, msgEl).catch(function () {}); };
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { camMsg(msgEl, 'This tablet will not let the app use the camera.'); return Promise.reject(new Error('no camera support')); }
    var want = { video: { facingMode: facing, width: { ideal: 1280 }, height: { ideal: 720 } }, audio: !!withMic };
    var timer = setTimeout(function () {
      if (tok !== camTok || camStream) return;
      log('ERR', 'the camera did not answer for 10 seconds', true);
      camMsg(msgEl, 'The camera is not answering. Tap the button to try again. If it still does not work, close the app and open it again.', again);
    }, 10000);
    log('cam', 'asking for the ' + facing + ' camera' + (withMic ? ' and microphone' : ''));
    return navigator.mediaDevices.getUserMedia(want).catch(function (e) {
      // Some tablets only have one camera or refuse the size; ask again with fewer wishes.
      log('cam', 'first try failed: ' + errText(e));
      return navigator.mediaDevices.getUserMedia({ video: true, audio: !!withMic });
    }).then(function (s) {
      clearTimeout(timer);
      if (tok !== camTok) { s.getTracks().forEach(function (t) { t.stop(); }); return; }      // a newer request replaced this one
      camStream = s; msgEl.hidden = true; videoEl.srcObject = s;
      var p = videoEl.play(); if (p && p.catch) p.catch(function () {});
      var vt = s.getVideoTracks()[0];
      if (vt) {
        vt.addEventListener('ended', function () {
          if (camStream !== s) return;
          log('WARN', 'the tablet turned the camera off', true);
          camStream = null;
          camMsg(msgEl, 'The camera stopped. Tap the button to turn it back on.', again);
        });
        setupZoom(vt, videoEl);
      }
      log('cam', 'ready');
    }).catch(function (e) {
      clearTimeout(timer);
      if (tok !== camTok) return;
      log('ERR', 'camera: ' + errText(e), true);
      camMsg(msgEl, 'The camera' + (withMic ? ' or microphone' : '') + ' is not allowed or not working. Tap the button to try again. If it asks, tap Allow. If it still does not work, get a grown-up to help.', again);
      throw e;
    });
  }
  // Zoom: use the camera's own zoom when the tablet has one; otherwise the app zooms the picture itself.
  function setupZoom(track, videoEl) {
    camZoom = { native: false, min: 1, max: 4, val: 1, track: track, el: videoEl };
    try {
      var c = track.getCapabilities && track.getCapabilities();
      if (c && c.zoom && c.zoom.max > c.zoom.min) { camZoom.native = true; camZoom.min = c.zoom.min; camZoom.max = c.zoom.max; camZoom.val = c.zoom.min; }
    } catch (e) {}
    videoEl.style.transform = '';
    log('cam', 'zoom is done by ' + (camZoom.native ? 'the camera (' + camZoom.min + ' to ' + camZoom.max + ')' : 'the app'));
    syncZoomUI();
  }
  function setZoom(v) {
    camZoom.val = v;
    if (camZoom.native) { try { camZoom.track.applyConstraints({ advanced: [{ zoom: v }] }).catch(function () {}); } catch (e) {} }
    else if (camZoom.el) camZoom.el.style.transform = v > 1 ? 'scale(' + v + ')' : '';
  }
  function digiZoom() { return camZoom.native ? 1 : camZoom.val; }
  function syncZoomUI() {
    ['stopZoom', 'filmZoom'].forEach(function (id) {
      var inp = $(id);
      inp.min = camZoom.min; inp.max = camZoom.max; inp.step = Math.max(0.01, (camZoom.max - camZoom.min) / 40); inp.value = camZoom.val;
    });
    $('filmZoomBtn').hidden = camZoom.native;
    $('filmZoomBtn').classList.toggle('on', zoomMode);
    $('filmZoomRow').hidden = !(camZoom.native || zoomMode);
  }
  // Pinch the camera picture to zoom. While filming without zoom mode the picture cannot be zoomed any more, so say so once.
  ['stopBox', 'filmBox'].forEach(function (id) {
    var v0 = 1;
    onPinch($(id), function () {
      if (!camStream) return false;
      if (id === 'filmBox' && !camZoom.native && !zoomMode) {
        if (rec) { toast('To zoom while filming, pinch once before you tap the red button.'); return false; }
        zoomMode = true; syncZoomUI(); log('info', 'pinch turned zoom mode on');
      }
      v0 = camZoom.val;
    }, function (k) { setZoom(clamp(v0 * k, camZoom.min, camZoom.max)); $('stopZoom').value = $('filmZoom').value = camZoom.val; });
  });
  function grabFrame(videoEl, w, h, q, zoom) {
    var c = document.createElement('canvas'); c.width = w; c.height = h;
    var g = c.getContext('2d'); g.fillStyle = '#000'; g.fillRect(0, 0, w, h);
    var vw = videoEl.videoWidth, vh = videoEl.videoHeight;
    if (vw && vh) { var k = Math.min(w / vw, h / vh) * (zoom || 1); g.drawImage(videoEl, (w - vw * k) / 2, (h - vh * k) / 2, vw * k, vh * k); }
    return new Promise(function (res) { c.toBlob(function (b) { res(b); }, 'image/jpeg', q || 0.85); });
  }

  // ---------- stop motion studio ----------
  var stopPrevT = 0, snapping = false, snapWd = 0, lapseT = 0, showAllFrames = false, KEEP_THUMBS = 24;
  function openStop(it) {
    if (playing) stopPlay(false);
    S = it || { id: uid(), type: 'stop', frames: [], fps: 8, filters: [], isNew: true, toLib: true };
    showAllFrames = false; snapping = false;
    $('fps').value = S.fps; $('fpsLbl').textContent = S.fps;
    show('stop'); renderFrames(); endStopPreview();
    startCam($('stopVideo'), false, $('stopMsg')).catch(function () {});
  }
  $('addStop').addEventListener('click', function () { openStop(null); });
  $('addLapse').addEventListener('click', function () { openStop(null); $('lapseBtn').click(); });
  function saveS() { if (S && !S.isNew) save(); }
  function countLabel() { $('frameCount').textContent = S.frames.length + (S.frames.length === 1 ? ' photo' : ' photos') + '  ·  ' + fmt1(S.frames.length / S.fps); }
  function frameThumb(fid, i) {
    var im = el('img', { alt: '' }); thumbInto(im, fid);
    return el('div', { className: 'frame' }, [im, el('b', { textContent: String(i + 1) }),
      btn('✕', function () { var k = S.frames.indexOf(fid); if (k < 0) return; S.frames.splice(k, 1); saveS(); freeFrame(fid); renderFrames(); })]);
  }
  // Only the newest photos are shown as small pictures, so hundreds of photos do not slow the tablet down.
  function renderFrames() {
    var box = $('frameStrip'), n = S.frames.length, first = showAllFrames ? 0 : Math.max(0, n - KEEP_THUMBS);
    box.innerHTML = ''; countLabel();
    if (!n) box.appendChild(el('div', { className: 'empty', textContent: 'Tap the white button to take your first photo. Move your stuff a tiny bit, then take the next one!' }));
    if (first > 0) box.appendChild(btn('Show all ' + n + ' photos', function () { showAllFrames = true; renderFrames(); }, 'more'));
    for (var i = first; i < n; i++) box.appendChild(frameThumb(S.frames[i], i));
    box.scrollLeft = box.scrollWidth;
    setOnion();
  }
  function appendFrame(id) {
    var box = $('frameStrip'), n = S.frames.length, more = box.querySelector('.more');
    if (n === 1 || (!showAllFrames && n > KEEP_THUMBS && !more)) { renderFrames(); return; }
    box.appendChild(frameThumb(id, n - 1));
    if (!showAllFrames) {
      var fr = box.querySelectorAll('.frame');
      if (fr.length > KEEP_THUMBS) box.removeChild(fr[0]);
      if (more) more.textContent = 'Show all ' + n + ' photos';
    }
    countLabel(); box.scrollLeft = box.scrollWidth; setOnion();
  }
  function freeFrame(fid) { gcSoon([fid]); }
  function setOnion() {
    var o = $('onion'), last = S && S.frames[S.frames.length - 1];
    if (!last) { o.removeAttribute('src'); return; }
    urlFor(last).then(function (u) { if (u) o.src = u; });
  }
  $('onionAmt').addEventListener('input', function () { $('onion').style.opacity = this.value / 100; });
  $('fps').addEventListener('input', function () { S.fps = parseInt(this.value, 10); $('fpsLbl').textContent = S.fps; countLabel(); saveS(); });
  $('gridBtn').addEventListener('click', function () { var g = $('gridOverlay'); g.hidden = !g.hidden; this.classList.toggle('on', !g.hidden); });
  $('stopFlip').addEventListener('click', function () { facing = facing === 'environment' ? 'user' : 'environment'; startCam($('stopVideo'), false, $('stopMsg')).catch(function () {}); });
  $('stopZoom').addEventListener('input', function () { setZoom(parseFloat(this.value)); });
  function doSnap(quiet) {
    var v = $('stopVideo'), mine = S;
    if (snapping || !S) return;
    if (!camStream || !v.videoWidth) {
      log('WARN', 'photo button, but the camera is not ready (camera ' + (camStream ? 'on, no picture yet' : 'off') + ')');
      if (!quiet) toast(CAM_HELP);
      return;
    }
    endStopPreview(); snapping = true;
    clearTimeout(snapWd);
    snapWd = setTimeout(function () { if (snapping) { snapping = false; log('ERR', 'taking a photo got stuck for 8 seconds', true); } }, 8000);
    grabFrame(v, W, H, 0.85, digiZoom()).then(function (b) {
      if (!b) throw new Error('no picture came out of the camera');
      return putBlob(b);
    }).then(function (id) {
      snapping = false; clearTimeout(snapWd);
      if (S !== mine) { gcBlobs([id]); return; }
      S.frames.push(id);
      // A new scene goes into the movie with its very first photo, so nothing is lost if the tablet dies before Done.
      if (S.isNew) { delete S.isNew; insertItem(S); }
      saveNow();
      audio(); playOnce({ kind: 'builtin', name: 'Pop' });
      appendFrame(id);
    }).catch(function (e) {
      snapping = false; clearTimeout(snapWd); endLapse();
      log('ERR', 'photo: ' + errText(e), true);
      toast('⚠ That photo did not save. The tablet may be full. Ask a grown-up to open Fix-it on the first screen.');
    });
  }
  $('snap').addEventListener('click', function () { doSnap(false); });
  $('undoSnap').addEventListener('click', function () { var f = S.frames.pop(); if (f) { freeFrame(f); saveS(); renderFrames(); } });
  // Time lapse: the app takes a photo by itself every few seconds until it is stopped.
  function endLapse() {
    if (lapseT) { clearInterval(lapseT); lapseT = 0; log('info', 'time lapse stopped'); }
    var b = $('lapseBtn'); b.textContent = '⏱ Time lapse'; b.classList.remove('primary');
  }
  function startLapse(sec) {
    endLapse();
    var b = $('lapseBtn'); b.textContent = '■ Stop time lapse'; b.classList.add('primary');
    log('info', 'time lapse every ' + sec + 's');
    doSnap(true);
    lapseT = setInterval(function () { doSnap(true); }, sec * 1000);
  }
  $('lapseBtn').addEventListener('click', function () {
    if (lapseT) { endLapse(); return; }
    var chips = el('div', { className: 'chips' });
    [1, 2, 3, 5, 10, 30, 60].forEach(function (s) { chips.appendChild(btn(s < 60 ? s + ' sec' : '1 min', function () { closeModal(); startLapse(s); })); });
    modal([el('h2', { textContent: '⏱ Time lapse' }),
      el('p', { textContent: 'The app takes a photo by itself, again and again, until you tap Stop. Prop the tablet up so it stays still. How long between photos?' }),
      chips, el('div', { className: 'row' }, [btn('Cancel', closeModal)])]);
  });
  $('stopPlay').addEventListener('click', function () {
    if (stopPrevT) { endStopPreview(); return; }
    if (!S.frames.length) return;
    var c = $('stopPreview'), g = c.getContext('2d'), i = 0, lastIm = null;
    c.hidden = false; this.textContent = '■ Stop';
    var step = function () {
      var n = S.frames.length, im = imgFor(S.frames[i % n]);
      imgFor(S.frames[(i + 1) % n]);                                        // get the next photo ready
      if (im.complete && im.naturalWidth) lastIm = im;
      g.fillStyle = '#000'; g.fillRect(0, 0, W, H);
      if (lastIm) g.drawImage(lastIm, 0, 0, W, H);
      i++;
      stopPrevT = setTimeout(step, 1000 / S.fps);
    };
    step();
  });
  function endStopPreview() { clearTimeout(stopPrevT); stopPrevT = 0; $('stopPreview').hidden = true; $('stopPlay').textContent = '▶ Play'; }
  $('stopDone').addEventListener('click', closeStop);
  function closeStop() {
    endStopPreview(); endLapse(); stopCam(); camWant = null;
    var it = S; S = null;
    if (!it || !P) { show(P ? 'editor' : 'home'); return; }
    if (it.toLib) { delete it.toLib; if (it.frames.length) addToLibrary(it); }
    if (it.isNew) { delete it.isNew; if (it.frames.length) insertItem(it); }
    else if (!it.frames.length) { var i = P.items.indexOf(it); if (i >= 0) P.items.splice(i, 1); sel = P.items.length ? P.items[0].id : null; }
    else fixRanges(it);
    show('editor'); changed();
  }

  // ---------- video camera ----------
  var rec = null, recChunks = [], recStart = 0, recTimer = 0, zoomMode = false, zstream = null, zraf = 0;
  $('addFilm').addEventListener('click', function () {
    if (playing) stopPlay(false);
    zoomMode = false;
    show('film'); $('recTime').textContent = '0:00'; $('recBtn').classList.remove('going');
    warnIfFull();
    startCam($('filmVideo'), true, $('filmMsg')).catch(function () {});
  });
  $('filmFlip').addEventListener('click', function () { if (rec) return; facing = facing === 'environment' ? 'user' : 'environment'; startCam($('filmVideo'), true, $('filmMsg')).catch(function () {}); });
  $('filmBack').addEventListener('click', closeFilm);
  $('filmZoomBtn').addEventListener('click', function () {
    if (rec) { toast('Stop filming first.'); return; }
    zoomMode = !zoomMode;
    if (!zoomMode) setZoom(camZoom.min);
    syncZoomUI();
    if (zoomMode) toast('Zoom mode is on. Slide Zoom any time, even while filming.');
  });
  $('filmZoom').addEventListener('input', function () { setZoom(parseFloat(this.value)); });
  // When the camera has no zoom of its own, the app films a zoomed copy of the camera picture.
  function zoomStream() {
    var c = document.createElement('canvas'), v = $('filmVideo'); c.width = W; c.height = H;
    var g = c.getContext('2d');
    var loop = function () {
      var vw = v.videoWidth, vh = v.videoHeight;
      g.fillStyle = '#000'; g.fillRect(0, 0, W, H);
      if (vw && vh) { var k = Math.min(W / vw, H / vh) * camZoom.val; g.drawImage(v, (W - vw * k) / 2, (H - vh * k) / 2, vw * k, vh * k); }
      zraf = requestAnimationFrame(loop);
    };
    loop();
    zstream = c.captureStream(30);
    camStream.getAudioTracks().forEach(function (t) { zstream.addTrack(t); });
    return zstream;
  }
  function endZoomStream() {
    cancelAnimationFrame(zraf); zraf = 0;
    if (zstream) { zstream.getVideoTracks().forEach(function (t) { try { t.stop(); } catch (e) {} }); zstream = null; }
  }
  function leaveFilm() { endZoomStream(); stopCam(); camWant = null; show(P ? 'editor' : 'home'); if (P) changed(); }
  function closeFilm() {
    if (rec) {
      // Leaving while filming keeps what was filmed: stopping the recorder saves the clip and then goes back.
      var r = rec;
      toast('Saving what you filmed...');
      try { r.stop(); } catch (e) { rec = null; }
      setTimeout(function () {
        if (rec !== r || current !== 'film') return;
        log('ERR', 'the recorder never finished', true);
        r.onstop = null; rec = null; clearInterval(recTimer); $('recBtn').classList.remove('going'); leaveFilm();
      }, 5000);
      if (rec) return;
    }
    leaveFilm();
  }
  function busy(text) { modal([el('h2', { textContent: text }), el('p', { textContent: 'One moment. Keep the app open.' })]); }
  // Put a filmed clip into storage. If that fails, the clip is kept in hand and can be tried again.
  function saveClip(blob, thumbP, dur, mine) {
    busy('💾 Saving your clip...');
    Promise.all([putBlob(blob), thumbP.then(putBlob).catch(function () { return null; })]).then(function (ids) {
      var it = { id: uid(), type: 'video', blobId: ids[0], thumbId: ids[1], dur: dur, trimIn: 0, trimOut: dur, vol: 1, filters: [] };
      closeModal(); endZoomStream(); stopCam(); camWant = null;
      if (!P || P !== mine) {            // the movie was closed meanwhile: the clip still goes in the library
        return addToLibrary(it).then(function () { if (current === 'film') show(P ? 'editor' : 'home'); toast('The clip is in your scene library.'); });
      }
      insertItem(it); addToLibrary(it); show('editor'); changed(); saveNow();
      toast('Clip added! It is in your scene library too.');
    }).catch(function (e) {
      log('ERR', 'saving the clip (' + mb(blob.size) + '): ' + errText(e), true);
      modal([el('h2', { textContent: '⚠ The clip did not save' }),
        el('p', { textContent: 'The tablet may be full or busy. A grown-up can free some space. The clip is kept until you choose.' }),
        el('div', { className: 'row' }, [btn('Throw the clip away', closeModal), btn('Try saving again', function () { saveClip(blob, thumbP, dur, mine); }, 'primary')])]);
    });
  }
  $('recBtn').addEventListener('click', function () {
    if (rec && rec.state === 'inactive') { rec = null; clearInterval(recTimer); $('recBtn').classList.remove('going'); endZoomStream(); }
    if (rec) { try { rec.stop(); } catch (e) { log('ERR', 'stop filming: ' + errText(e), true); rec = null; clearInterval(recTimer); $('recBtn').classList.remove('going'); endZoomStream(); } return; }
    if (!camStream) { log('WARN', 'record button, but the camera is off'); toast(CAM_HELP); return; }
    if (!window.MediaRecorder) { toast('This tablet cannot record video in the app.'); return; }
    var useCanvas = !camZoom.native && zoomMode, src = camStream;
    if (useCanvas) { try { src = zoomStream(); } catch (e) { log('ERR', 'zoom mode: ' + errText(e), true); endZoomStream(); useCanvas = false; src = camStream; } }
    var mime = pickMime(['video/webm;codecs=vp8,opus', 'video/webm;codecs=vp9,opus', 'video/webm', 'video/mp4']), mine, movie = P;
    recChunks = [];
    try { mine = rec = mime ? new MediaRecorder(src, { mimeType: mime, videoBitsPerSecond: 4000000 }) : new MediaRecorder(src); }
    catch (e) { log('ERR', 'recorder: ' + errText(e), true); toast('Recording would not start.'); rec = null; endZoomStream(); return; }
    var thumbP = grabFrame($('filmVideo'), 320, 180, 0.7, digiZoom());
    mine.onerror = function (e) { log('ERR', 'recorder problem: ' + errText(e && e.error), true); };
    mine.ondataavailable = function (e) { if (e.data && e.data.size) recChunks.push(e.data); };
    mine.onstop = function () {
      var dur = (performance.now() - recStart) / 1000, type = mine.mimeType || 'video/webm';
      rec = null; clearInterval(recTimer); $('recBtn').classList.remove('going'); endZoomStream();
      var blob = new Blob(recChunks, { type: type }); recChunks = [];
      log('info', 'filmed ' + fmt1(dur) + ', ' + mb(blob.size) + (useCanvas ? ' (zoom mode)' : ''));
      if (blob.size < 1000 || dur < 0.3) { toast('That clip was too short. Film a bit longer next time.'); return; }
      saveClip(blob, thumbP, dur, movie);
    };
    try { mine.start(1000); }
    catch (e) { log('ERR', 'recorder start: ' + errText(e), true); toast('Recording would not start.'); rec = null; endZoomStream(); return; }
    recStart = performance.now(); $('recBtn').classList.add('going');
    recTimer = setInterval(function () { $('recTime').textContent = '● ' + fmt((performance.now() - recStart) / 1000); }, 250);
  });

  // ---------- import from tablet, and slideshows ----------
  // What a picked file is. Some tablets hand over files without saying, so look at the name too.
  function kindOf(f) {
    if (/^(image|video)\//.test(f.type || '')) return f.type.split('/')[0];
    if (/\.(jpe?g|png|gif|webp|bmp|heic|avif)$/i.test(f.name || '')) return 'image';
    if (/\.(mp4|m4v|webm|mov|3gp|mkv)$/i.test(f.name || '')) return 'video';
    return '';
  }
  // Copy a picked file in, piece by piece, before opening it. A picked file can live in another app or in the cloud, and the
  // tablet's video player often cannot read it from there; once copied, it is an ordinary file of our own.
  function copyIn(file) {
    var STEP = 2 * 1048576, parts = [], off = 0, size = file.size || 0;
    log('info', 'copying in: ' + (file.type || 'no type given') + ', ' + (size / 1048576).toFixed(1) + ' MB');
    if (!size) return Promise.reject(new Error('the file is empty or could not be reached'));
    var next = function () {
      if (off >= size) return new Blob(parts, { type: file.type || (kindOf(file) === 'video' ? 'video/mp4' : 'image/jpeg') });
      return withTimeout(new Response(file.slice(off, off + STEP)).arrayBuffer(), 30000).then(function (ab) {
        if (!ab || !ab.byteLength) throw new Error('the tablet would not hand over the file (stopped at ' + mb(off) + ')');
        parts.push(new Blob([ab])); off += ab.byteLength;
        return next();
      });
    };
    return Promise.resolve().then(next);
  }
  function normalizeImage(file) {
    var shrink = function (im, w, h) {
      var c = document.createElement('canvas'); c.width = W; c.height = H;
      var g = c.getContext('2d'); g.fillStyle = '#000'; g.fillRect(0, 0, W, H);
      var k = Math.min(W / w, H / h); g.drawImage(im, (W - w * k) / 2, (H - h * k) / 2, w * k, h * k);
      return new Promise(function (res, rej) { c.toBlob(function (b) { b ? res(b) : rej(new Error('picture would not shrink')); }, 'image/jpeg', 0.88); });
    };
    return copyIn(file).then(function (blob) {
      return new Promise(function (res, rej) {
        var u = URL.createObjectURL(blob), im = new Image();
        im.onload = function () { shrink(im, im.naturalWidth, im.naturalHeight).then(function (b) { URL.revokeObjectURL(u); im.src = ''; res(b); }, rej); };
        im.onerror = function () {
          URL.revokeObjectURL(u);
          var no = function () { rej(new Error('picture would not open (' + (blob.type || 'unknown kind') + ')')); };
          if (!window.createImageBitmap) return no();
          window.createImageBitmap(blob).then(function (bm) { return shrink(bm, bm.width, bm.height).then(res); }).catch(no);
        };
        im.src = u;
      });
    });
  }
  // Big photos are opened one at a time; opening many at once can freeze a small tablet.
  // One photo that will not open is skipped; the rest still come in.
  function loadPics(pics) {
    var ids = [], bad = 0, last = null, chain = Promise.resolve();
    pics.forEach(function (f, i) {
      chain = chain.then(function () { if (pics.length > 3) toast('Getting photo ' + (i + 1) + ' of ' + pics.length + '...'); return normalizeImage(f); })
        .then(putBlob).then(function (id) { ids.push(id); }, function (e) { bad++; last = e; log('ERR', 'photo ' + (i + 1) + ': ' + errText(e), true); });
    });
    return chain.then(function () { if (!ids.length) throw last || new Error('no photos'); if (bad) toast(bad + (bad === 1 ? ' photo' : ' photos') + ' would not open. The others are in.'); return ids; });
  }
  function probeVideo(file) {
    return new Promise(function (res, rej) {
      var u = URL.createObjectURL(file), v = document.createElement('video'), done = false, got = false, timers = [];
      var later = function (fn, ms) { timers.push(setTimeout(fn, ms)); };
      v.muted = true; v.playsInline = true; v.preload = 'auto';
      var end = function (err, val) {
        if (done) return; done = true; timers.forEach(clearTimeout); URL.revokeObjectURL(u);
        try { v.removeAttribute('src'); v.load(); } catch (e) {}
        if (err) rej(err); else res(val);
      };
      var known = function () { return isFinite(v.duration) && v.duration > 0; };
      var finish = function (dur) {
        if (got) return; got = true;
        var grab = function () { grabFrame(v, 320, 180, 0.7).then(function (tb) { end(null, { dur: dur, thumb: tb }); }, function () { end(null, { dur: dur, thumb: null }); }); };
        v.addEventListener('seeked', grab, { once: true });
        later(function () { log('WARN', 'the video would not jump to its first picture; using it anyway'); end(null, { dur: dur, thumb: null }); }, 6000);
        try { v.currentTime = Math.min(0.1, dur / 2); } catch (e) { grab(); }
      };
      v.onerror = function () { end(new Error('the video would not open (' + (file.type || 'unknown kind') + ', code ' + (v.error ? v.error.code : '?') + ')')); };
      v.onloadedmetadata = function () {
        if (known()) { finish(v.duration); return; }
        // Some recordings do not know their own length until you jump to the end.
        v.ondurationchange = function () { if (known()) { v.ondurationchange = null; finish(v.duration); } };
        v.addEventListener('seeked', function () { if (!got && v.currentTime > 0.1) finish(known() ? v.duration : v.currentTime); }, { once: true });
        try { v.currentTime = 1e7; } catch (e) { end(e); }
      };
      later(function () { if (v.readyState < 1) { log('WARN', 'the video is slow to open; trying again'); try { v.load(); } catch (e) {} } }, 10000);
      later(function () { end(new Error('the video took too long to open (' + (file.type || 'unknown kind') + ', ' + mb(file.size) + ', ready ' + v.readyState + ', network ' + v.networkState + ')')); }, 30000);
      v.src = u;
    });
  }
  function importVideo(file, mine) {
    return copyIn(file).then(function (own) { return probeVideo(own).then(function (info) {
      return Promise.all([putBlob(own), info.thumb ? putBlob(info.thumb).catch(function () { return null; }) : null]).then(function (ids) {
        var nv = { id: uid(), type: 'video', blobId: ids[0], thumbId: ids[1], dur: info.dur, trimIn: 0, trimOut: info.dur, vol: 1, filters: [] };
        if (P === mine) insertItem(nv);        // if the movie was closed meanwhile, the clip still goes in the library
        return addToLibrary(nv);
      });
    }); });
  }
  $('addImport').addEventListener('click', function () { if (playing) stopPlay(false); $('importInput').value = ''; $('importInput').click(); });
  $('importInput').addEventListener('change', function () {
    var files = Array.prototype.slice.call(this.files || []);
    if (!files.length) return;
    var pics = files.filter(function (f) { return kindOf(f) === 'image'; });
    var movs = files.filter(function (f) { return kindOf(f) === 'video'; }), bad = 0, good = 0;
    var mine = P;
    log('info', 'from tablet: ' + pics.length + ' photos, ' + movs.length + ' videos' + (files.length > pics.length + movs.length ? ', ' + (files.length - pics.length - movs.length) + ' other' : ''));
    if (!pics.length && !movs.length) { toast('That is not a photo or a video the app knows.'); return; }
    busy('📁 Getting your files...');
    var chain = Promise.resolve();
    if (pics.length) chain = chain.then(function () { return loadPics(pics); }).then(function (ids) {
      if (!ids.length) return;
      if (P !== mine) { gcBlobs(ids); return; }
      insertItem({ id: uid(), type: 'stop', frames: ids, fps: pics.length === 1 ? 1 : 4, filters: [] }); good++;
    }).catch(function (e) { bad++; log('ERR', 'from tablet: ' + errText(e), true); });
    movs.forEach(function (f) { chain = chain.then(function () { return importVideo(f, mine); }).then(function () { good++; }, function (e) { bad++; log('ERR', 'from tablet: ' + errText(e), true); }); });
    chain.then(function () {
      closeModal();
      if (P === mine && good) { changed(); saveNow(); }
      if (bad) modal([el('h2', { textContent: good ? 'Some files would not open' : 'That would not open' }),
        el('p', { textContent: 'This tablet could not open ' + (bad === 1 ? 'one of the files' : bad + ' of the files') + '. If it is kept in the cloud, open it in the photo app first so it downloads, then try again. If it still does not work, send a bug report: the diary now says why.' }),
        el('div', { className: 'row' }, [btn('OK', closeModal, 'primary')])]);
      else if (P === mine) toast('Added!');
    }).catch(function (e) {
      log('ERR', 'from tablet: ' + errText(e), true); closeModal(); if (P === mine) changed();
      toast('One of those files would not open, or the tablet is full.');
    });
  });
  // Slideshow: pick photos, choose how long each one shows, and they blend from one to the next.
  $('addSlides').addEventListener('click', function () { if (playing) stopPlay(false); $('slideInput').value = ''; $('slideInput').click(); });
  $('slideInput').addEventListener('change', function () {
    var pics = Array.prototype.slice.call(this.files || []).filter(function (f) { return kindOf(f) === 'image'; });
    if (!pics.length) return;
    var mine = P;
    log('info', 'slideshow with ' + pics.length + ' photos');
    busy('🖼 Getting your photos...');
    loadPics(pics).then(function (ids) {
      closeModal();
      if (!ids.length) return;
      if (P !== mine) { gcBlobs(ids); return; }
      var it = { id: uid(), type: 'stop', slide: true, frames: ids, fps: 1 / 3, filters: [] };
      insertItem(it); changed(); saveNow();
      var chips = el('div', { className: 'chips' });
      [1, 2, 3, 4, 5, 8].forEach(function (s) { chips.appendChild(btn(s + (s === 1 ? ' second' : ' seconds'), function () { it.fps = 1 / s; closeModal(); changed(); toast('Slideshow added! Press play to watch it.'); }, s === 3 ? 'on' : '')); });
      modal([el('h2', { textContent: '🖼 Slideshow' }), el('p', { textContent: 'How long should each photo show? (You can change it later on the Clip tab.)' }), chips]);
    }).catch(function (e) { log('ERR', 'slideshow: ' + errText(e), true); closeModal(); toast('One of those photos would not open, or the tablet is full.'); });
  });

  // ---------- save the finished movie ----------
  var askedStorage = false;
  $('exportBtn').addEventListener('click', function () {
    if (playing) stopPlay(false);
    if (!P.items.length) { toast('Add a clip first!'); return; }
    if (!stage.captureStream || !window.MediaRecorder) { toast('This tablet cannot save movies from the app yet.'); return; }
    var inf = bridgeInfo();
    // Older tablets need a yes before the app may put movies in the shared Movies folder. Ask once; if the answer is no, the movie still saves, in the app's own folder.
    if (B && B.askStorage && inf && inf.publicSave === false && !askedStorage) {
      askedStorage = true; log('WARN', 'asking to use the Movies folder', true);
      B.askStorage(); toast('Tap Allow so finished movies can go in the tablet\'s Movies folder. Then tap Save to gallery again.');
      return;
    }
    fullScreen(false); warnIfFull();
    var bar = el('i'), note = el('p', { textContent: 'Making your movie. It plays all the way through once, so keep the app open.' });
    var cancelled = false, mr = null;
    modal([el('h2', { textContent: '🎬 Saving your movie' }), note, el('div', { className: 'progress' }, [bar]),
      el('div', { className: 'row' }, [btn('Cancel', function () { cancelled = true; closeModal(); })])],
      function () { if (mr && mr.state !== 'inactive') cancelled = true; if (playing) stopPlay(false); });
    var a = audio();
    recDest = a.createMediaStreamDestination(); master.connect(recDest);
    speaker.gain.value = 0;
    var stream = stage.captureStream(30);
    recDest.stream.getAudioTracks().forEach(function (t) { stream.addTrack(t); });
    var mime = pickMime(['video/mp4;codecs=avc1.42E01E,mp4a.40.2', 'video/webm;codecs=vp8,opus', 'video/webm;codecs=vp9,opus', 'video/webm']);
    var chunks = [];
    function cleanup() { speaker.gain.value = 1; try { master.disconnect(recDest); } catch (e) {} recDest = null; stream.getTracks().forEach(function (t) { t.stop(); }); }
    try { mr = mime ? new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 5000000 }) : new MediaRecorder(stream); }
    catch (e) { log('ERR', 'movie recorder: ' + errText(e), true); cleanup(); closeModal(); toast('Saving would not start on this tablet.'); return; }
    mr.onerror = function (e) { log('ERR', 'movie recorder problem: ' + errText(e && e.error), true); };
    mr.ondataavailable = function (e) { if (e.data && e.data.size) chunks.push(e.data); };
    mr.onstop = function () {
      cleanup();
      if (cancelled) { log('info', 'saving the movie was cancelled'); showAt(0); return; }
      var type = (mr.mimeType || mime || 'video/webm').split(';')[0], ext = type.indexOf('mp4') >= 0 ? 'mp4' : 'webm';
      var blob = new Blob(chunks, { type: type });
      var name = (P.name || 'My movie').replace(/[^\w \-]/g, '').trim().replace(/\s+/g, '_') || 'My_movie';
      var d = new Date(), stampN = d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate() + '_' + d.getHours() + '-' + d.getMinutes();
      note.textContent = 'Almost done, putting it in your videos...';
      saveFile(blob, name + '_' + stampN + '.' + ext, type, function (k) { bar.style.width = (100 * k) + '%'; }).then(function (where) {
        log('info', 'movie saved: ' + ext + ', ' + mb(blob.size) + (clockMode === 'wall' ? ' (sound clock was stuck, so it may have no music)' : ''), true);
        closeModal(); showAt(0);
        modal([el('h2', { textContent: '🎉 Movie saved!' }), el('p', { textContent: where }),
          el('div', { className: 'row' }, [btn('▶ Watch it', function () {
            var u = URL.createObjectURL(blob), v = el('video', { className: 'watch', controls: true, playsInline: true, src: u });
            modal([v, el('div', { className: 'row' }, [btn('Close', closeModal, 'primary')])], function () { try { v.pause(); v.removeAttribute('src'); v.load(); } catch (e) {} URL.revokeObjectURL(u); }, true);
            var pr = v.play(); if (pr && pr.catch) pr.catch(function () {});
          }), B && B.share ? btn('📤 Send it somewhere', function () { shareMovie(''); }) : null, btn('Yay!', closeModal, 'primary')])]);
      }).catch(function (e) { log('ERR', 'movie not saved (' + mb(blob.size) + '): ' + errText(e), true); closeModal(); showAt(0); toast('⚠ The movie could not be saved. Is the tablet full?'); });
    };
    var tot = totalDur();
    var prog = setInterval(function () { bar.style.width = clamp(100 * playT / tot, 0, 100) + '%'; }, 200);
    log('info', 'saving a movie of ' + fmt1(tot) + ' with ' + P.items.length + ' clips');
    // The recorder starts only once the movie really starts playing, so the file does not open on a frozen picture.
    var started = false, giveUp = function () { cleanup(); showAt(0); };
    play(0, function () { clearInterval(prog); setTimeout(function () { if (mr.state !== 'inactive') mr.stop(); else giveUp(); }, 250); }).then(function () {
      if (cancelled) return;
      if (!playing) { cancelled = true; return; }
      try { mr.start(1000); started = true; } catch (e) { log('ERR', 'movie recorder start: ' + errText(e), true); cancelled = true; toast('Saving would not start on this tablet.'); }
    }).catch(function (e) { log('ERR', 'movie playback: ' + errText(e), true); cancelled = true; });
    var chk = setInterval(function () {
      if (cancelled) {
        playTok++; clearInterval(chk); clearInterval(prog);
        if (playing) stopPlay(false);
        else if (mr.state !== 'inactive') mr.stop();
        else { giveUp(); if (!$('modal').hidden) closeModal(); }
      } else if (started && mr.state === 'inactive') clearInterval(chk);
    }, 200);
  });
  function saveFile(blob, name, type, progress) {
    if (B && B.beginSave) {
      return new Promise(function (res, rej) {
        if (!B.beginSave(name, type)) { rej(new Error('the tablet would not start the file')); return; }
        var CH = 384 * 1024, off = 0;
        var next = function () {
          if (off >= blob.size) {
            if (!B.finishSave()) { rej(new Error('the tablet would not finish the file')); return; }
            var inf = bridgeInfo(), priv = inf && inf.publicSave === false;
            res(priv ? 'It is saved, but inside the app\'s own folder, because the tablet has not allowed the Movies folder. A grown-up can find it under Fix-it, Saved movies. It is called ' + name
              : 'Look for it in the tablet\'s video or photo app, in its own folder inside Movies. It is called ' + name);
            return;
          }
          var fr = new FileReader();
          fr.onload = function () {
            var s = fr.result, b64 = s.slice(s.indexOf(',') + 1);
            if (!B.appendChunk(b64)) { B.cancelSave(); rej(new Error('the tablet stopped taking the file (full?)')); return; }
            off += CH; progress(Math.min(1, off / blob.size)); setTimeout(next, 0);
          };
          fr.onerror = function () { B.cancelSave(); rej(new Error('the movie could not be read back')); };
          fr.readAsDataURL(blob.slice(off, off + CH));
        };
        next();
      });
    }
    // Outside the tablet app (for example in a web browser), fall back to a normal download.
    var u = URL.createObjectURL(blob), a = el('a', { href: u, download: name });
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(u); }, 60000);
    return Promise.resolve('It was downloaded as ' + name);
  }

  // ---------- back button (called by the tablet app) ----------
  window.onAndroidBack = function () {
    if (!$('modal').hidden) { closeModal(); return 'handled'; }
    if (document.body.classList.contains('full')) { if (playing) stopPlay(false); fullScreen(false); return 'handled'; }
    if (current === 'stop') { closeStop(); return 'handled'; }
    if (current === 'film') { closeFilm(); return 'handled'; }
    if (current === 'editor') { goHome(); return 'handled'; }
    return 'exit';
  };
  // Leaving the app (or the tablet going to sleep): save, keep what was being filmed, and let go of the camera. Coming back: turn things on again.
  document.addEventListener('visibilitychange', function () {
    if (document.hidden) {
      log('info', 'the app went to the background on the ' + current + ' screen' + (recDest ? ' WHILE SAVING A MOVIE' : ''));
      if (playing && !recDest) stopPlay(false);
      endLapse();
      if (rec) { try { rec.stop(); } catch (e) {} }
      else if (current === 'stop' || current === 'film') stopCam();
      if (P) putProject(P).catch(function (e) { log('ERR', 'save on leaving: ' + errText(e), true); });
      wasHidden = true; beat(true); flushLog();
    } else {
      log('info', 'the app came back on the ' + current + ' screen');
      lastBeat = Date.now(); beat(false);
      if (actx && actx.state !== 'running') { try { var p = actx.resume(); if (p && p.catch) p.catch(function () {}); } catch (e) {} }
      if ((current === 'stop' || current === 'film') && !camStream && camWant) startCam(camWant.v, camWant.mic, camWant.msg).catch(function () {});
    }
  });
  window.addEventListener('pagehide', function () { beat(true); flushLog(); });

  // A tiny window for automatic tests (it only reads).
  window.__lca = { state: function () { return { screen: current, items: P ? P.items.length : -1, songs: P ? P.songs.length : -1, sfx: P ? P.sfx.length : -1, playT: playT, playing: playing, total: P ? totalDur() : 0, starts: P ? layout().map(function (s) { return [s.start, s.dur]; }) : [], cam: !!camStream, clock: clockMode, log: logBuf.slice(-80) }; }, plan: function () { return P ? JSON.parse(planOf(P)) : null; } };

  // ---------- start ----------
  log('info', '--- app opened, ' + VERSION + ' ---');
  openDB().then(function () {
    var inf = bridgeInfo();
    if (inf) {
      log('info', 'tablet: Android level ' + inf.sdk + ', ' + (inf.model || '?') + ', ' + inf.freeMB + ' MB free, Movies folder ' + (inf.publicSave ? 'allowed' : 'NOT allowed'));
      String(inf.notes || '').split('\n').forEach(function (n) { if (n) log('TABLET', n); });
    }
    if (navigator.storage && navigator.storage.persist) navigator.storage.persist().then(function (ok) { log('info', 'storage protected from the tablet\'s clean-ups: ' + (ok ? 'yes' : 'no')); }).catch(function () {});
    spaceLeft().then(function (s) { if (s) log('info', 'app storage: ' + mb(s.used) + ' used of ' + mb(s.quota), true); });
    show('home'); renderHome();
    // Tell the tablet side the pages started fine, then let it look for an update in the background.
    try { if (B && B.bootOk) B.bootOk(); } catch (e) {}
    if (NOTES.length) $('whatsNew').textContent = "✨ What's new: " + NOTES[0].title; else $('whatsNew').hidden = true;
    $('homeSaved').hidden = !B;
    loadFonts().then(function () { if (P && !playing) showAt(playT); });
    setTimeout(notesOnce, 600);
    if (B && B.checkUpdate) setTimeout(function () { try { B.checkUpdate(false); } catch (e) {} }, 8000);
    // Extra sound and music files packed into the app (see sounds/README.txt in the project).
    fetch('sounds/index.json').then(function (r) { return r.json(); }).then(function (j) { if (j && j.sfx && j.music) PACK = j; }).catch(function () {});
  }).catch(function (e) { log('ERR', 'storage would not open: ' + errText(e), true); document.body.textContent = 'The app could not open its storage on this tablet. Close the app and open it again.'; });
})();
