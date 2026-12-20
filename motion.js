// Motion: the shared animations for Syncd games (pieces sliding, cards flying and turning over, captures,
// wins). Load it with syncd-ui.css; table.js uses it on its own when it's there. Docs: GAMES.md in the Syncd repo.
//
// Games redraw their whole board from state (innerHTML = '' and build it again), so nothing here keeps state
// about the game: it looks at the page before and after a redraw and animates the difference. Only the drawing
// moves; the game has already moved on, so every screen stays in step. With reduced motion turned on everything
// lands at once (every call still returns a Promise that resolves).
//
//   var snap = Motion.snap(board);  // before redrawing: where each piece is
//   ...redraw...
//   snap.play();                    // slide moved pieces, fade out taken ones, pop in new ones, turn over changed ones
//
//   Motion.fly(from, to, { el, arc, duration })  // a copy of `from` (or `el`) flies to `to`; resolves when it lands
//   Motion.slide(el, fromRect)                     // el glides from where it was (a rect or an element) to where it is
//   Motion.vanish(el)                              // a fading copy of el (call before el is removed: a taken piece)
//   Motion.deal(cards, from, { stagger })          // cards fly in one after another from a deck
//   Motion.turn(card, faceUp)                      // turn a .pcard over
//   Motion.shake(el) · Motion.pop(el) · Motion.bump(el)   // "not that one", "here", "this changed"
//   Motion.count(el, to, { from, duration })       // a number that ticks up or down to `to`
//   Motion.burst(el, { count })                    // confetti from el's middle (a win)
//   Motion.once(token, fn)                         // run fn only when token differs from last time (redraws repeat)
//   Motion.wait(ms) · Motion.reduced · Motion.speed
//
// Everything is opt-in: nothing moves unless a game calls it (or turns it on in table.js with `motion`).
// Inside a snap, an element marked data-motion="off" (or inside one) is left alone.
(function () {
  var reduced = !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
  var EASE = 'cubic-bezier(.2, .8, .2, 1)';
  // Travel: starts gently, cruises, settles. timeFor() inverts it, to know when a moving piece reaches a spot.
  var MOVE = [.35, 0, .25, 1], MOVE_EASE = 'cubic-bezier(' + MOVE.join(', ') + ')';
  var canAdd = !!(window.KeyframeEffect && 'composite' in KeyframeEffect.prototype);
  var speed = { fast: 160, normal: 260, slow: 420 };
  // What counts as a piece in Motion.snap unless the game says otherwise: discs, glyphs and playing cards.
  var PIECES = '.piece, .glyph, .pcard, [data-key]';
  var lastToken = {};

  function done() { return Promise.resolve(); }
  function wait(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
  function rect(x) { return x && x.getBoundingClientRect ? x.getBoundingClientRect() : x; }
  function center(r) { return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }
  function can(el) { return !reduced && el && el.animate && el.isConnected !== false; }
  // How far into a MOVE-eased animation (0-1 of its time) the piece has covered `p` of the distance.
  function timeFor(p) {
    function bz(t, a, b) { var u = 1 - t; return 3 * u * u * t * a + 3 * u * t * t * b + t * t * t; }
    var lo = 0, hi = 1;
    for (var i = 0; i < 24; i++) { var m = (lo + hi) / 2; if (bz(m, MOVE[1], MOVE[3]) < p) lo = m; else hi = m; }
    return bz((lo + hi) / 2, MOVE[0], MOVE[2]);
  }
  function finished(a) { return a && a.finished ? a.finished.then(null, function () {}) : done(); }

  // A copy of el over the page at rect r (fixed, in a layer of our own), or inside `into` (a positioned board, so
  // pieces moving on the board pass over it). fill: stretch the copy over r; otherwise r is the copy's cell and it
  // keeps its own place in it (pieces sized with container units then look the same).
  function layer() {
    var l = document.getElementById('mo-layer');
    if (!l) {
      l = document.createElement('div'); l.id = 'mo-layer';
      l.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:50;overflow:visible';
      document.body.appendChild(l);
    }
    return l;
  }
  function ghost(el, r, fill, into) {
    var w = document.createElement('div'), c = el.cloneNode(true), x = r.left, y = r.top;
    if (into) { var b = into.getBoundingClientRect(); x -= b.left + into.clientLeft; y -= b.top + into.clientTop; }
    w.className = 'mo-ghost';
    w.style.cssText = 'position:' + (into ? 'absolute;z-index:1' : 'fixed') + ';margin:0;left:' + x + 'px;top:' + y + 'px;width:' + r.width +
      'px;height:' + r.height + 'px;container-type:size;pointer-events:none';
    c.classList.add('is-still'); c.removeAttribute('id'); c.style.transform = ''; c.style.visibility = '';
    if (fill) { c.style.position = 'absolute'; c.style.inset = '0'; c.style.margin = '0'; c.style.width = '100%'; c.style.height = '100%'; }
    w.appendChild(c);
    (into || layer()).appendChild(w);
    return w;
  }

  // el is now where it belongs; make it look like it comes from `from` (a rect or an element).
  function slide(el, from, o) {
    o = o || {};
    var a = rect(from), b = rect(el);
    if (!can(el) || !a) return done();
    var dx = center(a).x - center(b).x, dy = center(a).y - center(b).y;
    if (Math.abs(dx) < 1 && Math.abs(dy) < 1) return done();
    var s = o.scale ? a.width / (b.width || 1) : 1, z = el.style.zIndex, d = o.duration || travel(dx, dy), t = { duration: d, delay: o.delay || 0 };
    el.style.zIndex = 5;
    // The trip and a slight lift are two layers, so the lift rises and settles evenly whatever the trip's pace.
    var anim = el.animate([{ transform: 'translate(' + dx + 'px,' + dy + 'px) scale(' + s + ')' }, { transform: 'none' }],
      { duration: d, delay: t.delay, easing: MOVE_EASE, fill: 'backwards' });
    var lift = o.lift == null ? 1.04 : o.lift;
    if (canAdd && lift !== 1) el.animate([{ transform: 'scale(1)' }, { transform: 'scale(' + (1 + (lift - 1) * .6) + ')', offset: .25 },
      { transform: 'scale(' + lift + ')', offset: .5 }, { transform: 'scale(' + (1 + (lift - 1) * .6) + ')', offset: .75 }, { transform: 'scale(1)' }],
      { duration: d, delay: t.delay, composite: 'add' });
    return finished(anim).then(function () { el.style.zIndex = z; });
  }
  // Longer trips take a little longer, within reason.
  function travel(dx, dy) { return Math.round(Math.max(220, Math.min(380, 200 + Math.sqrt(dx * dx + dy * dy) * .3))); }

  // A copy of `from` (or o.el) flies over the page to `to`. o.arc: how high it bows (px, default a little);
  // o.hide: an element to keep hidden until the copy lands (the real card waiting in the hand).
  function fly(from, to, o) {
    o = o || {};
    var a = rect(from), b = rect(to), src = o.el || from;
    if (reduced || !a || !b || !src || !src.cloneNode) return done();
    var g = ghost(src, a, true), dx = center(b).x - center(a).x, dy = center(b).y - center(a).y;
    var arc = o.arc == null ? Math.min(80, Math.sqrt(dx * dx + dy * dy) * .2) : o.arc;
    var s = b.width / (a.width || 1), spin = o.spin || 0;
    if (o.hide) o.hide.style.visibility = 'hidden';
    // A smooth bow: the path sampled along a curve, not two straight legs.
    var frames = [];
    for (var i = 0; i <= 12; i++) {
      var t = i / 12, lift = 1 + .05 * Math.sin(Math.PI * t);
      frames.push({ offset: t, transform: 'translate(' + dx * t + 'px,' + (dy * t - 4 * arc * t * (1 - t)) + 'px) scale(' + (1 + (s - 1) * t) * lift + ') rotate(' + spin * t + 'deg)',
        opacity: t === 0 && o.fadeIn ? 0 : t === 1 && o.fadeOut ? 0 : 1 });
    }
    var anim = g.animate(frames, { duration: o.duration || Math.max(300, Math.min(420, travel(dx, dy) + 60)), easing: 'cubic-bezier(.32, 0, .25, 1)', delay: o.delay || 0, fill: 'both' });
    return finished(anim).then(function () { g.remove(); if (o.hide) o.hide.style.visibility = ''; });
  }

  // A copy of el that shrinks and fades where el was: a taken piece, a discarded card.
  function vanish(el, o) {
    o = o || {};
    if (reduced || !el || !el.getBoundingClientRect) return done();
    var g = o.box ? ghost(el, o.box, o.fill, o.into) : ghost(el, el.getBoundingClientRect(), true);
    var anim;
    if (o.knock) {
      // Taken: it stays put (under the piece coming for it) until that piece reaches it at o.delay, then it's knocked
      // out the way the piece was going, over the top of the board, shrinking and fading.
      // It stays below the moving piece the whole time (no jump in front of it) and leaves in one continuous motion.
      var k = o.knock;
      anim = g.animate([
        { opacity: 1, transform: 'none' },
        { opacity: .85, transform: 'translate(' + k.x * .35 + 'px,' + (k.y * .35 - 4) + 'px) scale(1.03) rotate(' + k.spin * .35 + 'deg)', offset: .35 },
        { opacity: 0, transform: 'translate(' + k.x + 'px,' + k.y + 'px) scale(.65) rotate(' + k.spin + 'deg)' },
      ], { duration: o.duration || 220, delay: o.delay || 0, easing: 'cubic-bezier(.22, .61, .36, 1)', fill: 'both' });
    } else {
      anim = g.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'scale(' + (o.scale || .4) + ')' }],
        { duration: o.duration || speed.normal, easing: 'ease-in', delay: o.delay || 0, fill: 'both' });
    }
    return finished(anim).then(function () { g.remove(); });
  }


  function pop(el, o) {
    if (!can(el)) return done();
    return finished(el.animate([{ transform: 'scale(.6)', opacity: 0 }, { transform: 'none', opacity: 1 }],
      { duration: (o && o.duration) || 250, easing: 'cubic-bezier(.3, 1.4, .5, 1)', delay: (o && o.delay) || 0, fill: 'backwards' }));
  }
  function shake(el) {
    if (!can(el)) return done();
    return finished(el.animate([{ transform: 'none' }, { transform: 'translateX(-6px)' }, { transform: 'translateX(5px)' },
      { transform: 'translateX(-3px)' }, { transform: 'translateX(2px)' }, { transform: 'none' }], { duration: 320, easing: 'ease-out' }));
  }
  function bump(el) {
    if (!can(el)) return done();
    return finished(el.animate([{ transform: 'none' }, { transform: 'scale(1.18)' }, { transform: 'none' }], { duration: 300, easing: EASE }));
  }
  // Turn a .pcard over (faceUp true/false, or toggle). The face swaps halfway, when the card is edge-on.
  function turn(card, faceUp, o) {
    var up = faceUp == null ? card.classList.contains('is-down') : faceUp;
    if (!can(card)) { card.classList.toggle('is-down', !up); return done(); }
    var d = (o && o.duration) || speed.normal;
    var a = card.animate([{ transform: 'none' }, { transform: 'rotateY(90deg) scale(1.06)' }], { duration: d / 2, easing: 'ease-in' });
    return finished(a).then(function () {
      card.classList.toggle('is-down', !up);
      return finished(card.animate([{ transform: 'rotateY(-90deg) scale(1.06)' }, { transform: 'none' }], { duration: d / 2, easing: 'ease-out' }));
    });
  }
  // Cards (already in their places) fly in one after another from `from` (a deck). o.down: they arrive face down,
  // o.flip: then turn face up.
  function deal(cards, from, o) {
    o = o || {};
    var step = o.stagger == null ? 90 : o.stagger;
    return Promise.all([].map.call(cards, function (c, i) {
      return fly(from, c, { el: o.el || c, hide: c, delay: i * step, duration: o.duration }).then(function () {
        if (o.flip) return turn(c, true);
      });
    }));
  }
  // A number that ticks to `to`. Reads where it starts from el unless o.from is given.
  function count(el, to, o) {
    o = o || {};
    var from = o.from != null ? o.from : parseFloat(el.textContent) || 0;
    if (reduced || from === to) { el.textContent = to; return done(); }
    var d = o.duration || 500, t0 = performance.now();
    return new Promise(function (res) {
      (function tick(t) {
        var k = Math.min(1, (t - t0) / d), e = 1 - Math.pow(1 - k, 3);
        el.textContent = Math.round(from + (to - from) * e);
        if (k < 1) requestAnimationFrame(tick); else res();
      })(t0);
    });
  }
  // Confetti in the kit's colours from el's middle.
  function burst(el, o) {
    o = o || {};
    if (reduced || !el) return done();
    var c = center(rect(el)), n = o.count || 28, colors = ['--blue', '--green', '--orange', '--red', '--purple', '--yellow'], l = layer(), all = [];
    for (var i = 0; i < n; i++) {
      var p = document.createElement('span'), ang = Math.random() * Math.PI * 2, dist = 60 + Math.random() * (o.spread || 140);
      var size = 5 + Math.random() * 5;
      p.style.cssText = 'position:fixed;left:' + c.x + 'px;top:' + c.y + 'px;width:' + size + 'px;height:' + size * .6 + 'px;border-radius:2px;' +
        'background:var(' + colors[i % colors.length] + ')';
      l.appendChild(p);
      var dx = Math.cos(ang) * dist, dy = Math.sin(ang) * dist - 40;
      all.push(finished(p.animate([
        { transform: 'translate(-50%,-50%) rotate(0)', opacity: 1 },
        { transform: 'translate(' + dx + 'px,' + dy + 'px) rotate(' + (Math.random() * 540 - 270) + 'deg)', opacity: 1, offset: .6 },
        { transform: 'translate(' + dx * 1.15 + 'px,' + (dy + 90) + 'px) rotate(' + (Math.random() * 720 - 360) + 'deg)', opacity: 0 },
      ], { duration: 900 + Math.random() * 500, easing: 'cubic-bezier(.15, .7, .3, 1)', fill: 'both' })).then(p.remove.bind(p)));
    }
    return Promise.all(all);
  }

  // ---------- snap: animate whatever changed between two drawings of a board ----------
  // A piece is the same piece if it has the same data-key, or else looks the same (class, text, picture).
  // Each piece's place is its cell: the child of the board it sits in.
  function sig(el) {
    if (el.dataset && el.dataset.key) return 'k:' + el.dataset.key;
    var img = el.querySelector && el.querySelector('img');
    var cls = String(el.getAttribute('class') || '').split(/\s+/).filter(function (c) { return c && c !== 'is-new' && c !== 'is-still' && c.indexOf('mo-') !== 0; }).sort().join('.');
    return cls + '|' + el.textContent + '|' + (img ? img.getAttribute('src') : '');
  }
  function placeOf(root, el) {
    var p = el;
    while (p.parentNode && p.parentNode !== root) p = p.parentNode;
    return p.parentNode === root ? [].indexOf.call(root.children, p) + ':' + (p.dataset && p.dataset.slot || '') : '?';
  }
  function collect(root, sel) {
    return [].filter.call(root.querySelectorAll(sel), function (el) {
      // the outermost match only (a card's face is part of the card), and never our own copies
      return !el.closest('.mo-ghost, [data-motion="off"]') && !(el.parentNode && el.parentNode.closest && el.parentNode.closest(sel) && root.contains(el.parentNode.closest(sel)));
    }).map(function (el) {
      // A piece placed absolutely in its cell (.piece, .glyph) fades out from its cell; anything else from its own box.
      var abs = getComputedStyle(el).position === 'absolute', r = el.getBoundingClientRect();
      return { el: el, sig: sig(el), at: placeOf(root, el), r: r, box: abs ? el.parentNode.getBoundingClientRect() : r, fill: !abs };
    });
  }
  function alike(a, b) { var x = a.split('|')[0].split('.'), y = b.split('|')[0].split('.'); return x.filter(function (c) { return c && y.indexOf(c) >= 0; }).length; }
  function dist(a, b) { var p = center(a), q = center(b); return Math.hypot(p.x - q.x, p.y - q.y); }

  function snap(root, o) {
    o = o || {};
    var sel = o.pieces || PIECES, before = root ? collect(root, sel) : [];
    return {
      // o.animate false: only keep unchanged pieces from popping in again (a redraw that isn't a move).
      play: function (p) {
        p = p || {};
        if (!root) return done();
        var after = collect(root, sel), jobs = [], animate = p.animate !== false && !reduced;
        var oldLeft = before.slice(), newLeft = [];
        // 1. Unchanged: same piece, same place. These must not pop again.
        after.forEach(function (n) {
          var i = oldLeft.findIndex(function (b) { return b.at === n.at && b.sig === n.sig; });
          if (i < 0) return newLeft.push(n);
          var b = oldLeft.splice(i, 1)[0];
          n.el.classList.add('is-still');
          // Redrawn while it was still moving: carry on from where it was instead of jumping.
          if (dist(b.r, n.r) > 2) jobs.push(slide(n.el, b.r, { duration: 160, lift: 1 }));
        });
        if (!animate) return done();
        var places = {}, moves = [];
        after.forEach(function (n) { places[n.at] = true; });
        // 2. Moved: the nearest piece that looks the same and left its old place empty (keyed ones match by key alone).
        // 3. Changed into something else on the way (a pawn becoming a queen): the nearest piece whose place is now empty.
        [function (b, n) { return b.sig === n.sig && (b.sig.indexOf('k:') === 0 || !places[b.at]); },
          function (b) { return !places[b.at] && b.sig.indexOf('k:') !== 0; }].forEach(function (ok) {
          newLeft = newLeft.filter(function (n) {
            var best = -1, bd = Infinity;
            // Nearest wins, but a piece that shares more of the look (its colour, say) wins first: a checker crowned
            // as it jumps is the jumper, not the piece it took.
            oldLeft.forEach(function (b, i) { var d = dist(b.r, n.r) - 1e5 * alike(b.sig, n.sig); if (ok(b, n) && d < bd) { bd = d; best = i; } });
            if (best < 0) return true;
            var b = oldLeft.splice(best, 1)[0];
            n.el.classList.add('is-still');
            var mdx = center(n.r).x - center(b.r).x, mdy = center(n.r).y - center(b.r).y, md = travel(mdx, mdy);
            moves.push({ a: b.r, b: n.r, d: md });
            jobs.push(slide(n.el, b.r, { scale: b.sig.indexOf('k:') === 0, duration: md }));
            return false;
          });
        });
        // 4. Same place, different piece and nothing else came there (a disc turned over in reversi): the old face
        // turns away and the new one turns in, in a wave out from the piece that was just placed.
        var into = getComputedStyle(root).position !== 'static' ? root : null;
        var turned = [], placed;
        newLeft = newLeft.filter(function (n) {
          var i = oldLeft.findIndex(function (b) { return b.at === n.at; });
          if (i < 0) return true;
          turned.push({ n: n, b: oldLeft.splice(i, 1)[0] });
          return false;
        });
        placed = newLeft.concat(moves.map(function (m) { return { r: m.b }; }));
        turned.forEach(function (x) {
          var n = x.n, b = x.b, w = n.r.width || 1, near = Infinity;
          placed.forEach(function (q) { near = Math.min(near, dist(q.r, n.r)); });
          var delay = isFinite(near) ? Math.round(near / w) * 35 + 60 : 60;
          n.el.classList.add('is-still');
          if (!can(n.el)) return;
          var g = ghost(b.el, b.box, b.fill, into);
          jobs.push(finished(g.animate([{ transform: 'none' }, { transform: 'rotateY(90deg)' }], { duration: 110, delay: delay, easing: 'ease-in', fill: 'both' }))
            .then(function () { g.remove(); }));
          jobs.push(finished(n.el.animate([{ transform: 'rotateY(-90deg)' }, { transform: 'none' }], { duration: 110, delay: delay + 110, easing: 'ease-out', fill: 'backwards' })));
        });
        // 5. Gone: fade a copy out where it was (it sits under whatever moved there). 6. New: pops in (the kit's CSS).
        oldLeft.forEach(function (b) {
          // Taken by a piece that moved: knocked out when that piece reaches it (on its square, or jumped over on the way).
          var v = center(b.r), hit = null, best = Infinity;
          moves.forEach(function (m) {
            var p = center(m.a), q = center(m.b), ux = q.x - p.x, uy = q.y - p.y, len = ux * ux + uy * uy || 1;
            var t = Math.max(0, Math.min(1, ((v.x - p.x) * ux + (v.y - p.y) * uy) / len));
            var off = Math.hypot(p.x + ux * t - v.x, p.y + uy * t - v.y);
            if (off < b.r.width && off < best) { best = off; hit = { t: t, m: m, ux: ux / Math.sqrt(len), uy: uy / Math.sqrt(len) }; }
          });
          if (!hit) return jobs.push(vanish(b.el, { box: b.box, fill: b.fill, into: into, delay: speed.fast }));
          // Contact: a piece jumped over goes as the mover's middle passes it; one on the landing square as the edges meet.
          var len = dist(hit.m.a, hit.m.b) || 1, at = hit.t < .95 ? hit.t : Math.max(0, 1 - .75 * b.r.width / len);
          var push = b.r.width * .8;
          jobs.push(vanish(b.el, { box: b.box, fill: b.fill, into: into, delay: Math.round(hit.m.d * timeFor(at)),
            knock: { x: hit.ux * push, y: hit.uy * push, spin: hit.ux >= 0 ? 12 : -12 } }));
        });
        return Promise.all(jobs);
      },
    };
  }

  window.Motion = {
    get reduced() { return reduced; },
    set reduced(v) { reduced = !!v; },
    speed: speed,
    snap: snap, slide: slide, fly: fly, vanish: vanish, deal: deal, turn: turn,
    pop: pop, shake: shake, bump: bump, count: count, burst: burst, wait: wait,
    once: function (token, fn, slot) {
      slot = slot || 'default';
      if (token == null || lastToken[slot] === token) return;
      lastToken[slot] = token;
      return fn();
    },
  };
})();
