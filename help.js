// Help: a step-by-step "How to play" tutorial for a Syncd game. It opens by itself the first time someone opens
// the game (until they tap "Don't show again"), and a ? button next to the game's name opens and closes it.
// Load it after the game, with syncd-ui.css (the Syncd UI kit); the page needs a .topbar with a .brand in it.
// Built only from the kit's pieces (card, sheet, steps, status, buttons, answer options, letters); the only
// styles it sets itself are where the card sits.
//
//   Help.start({
//     id: 'chess',                // names the "don't show again" setting (one per game)
//     title: 'Chess',
//     steps: [ step, ... ],
//   })
//
// A step is { text } plus:
//   Board games (table.js): the steps play on the game's own board, in a practice game the room never sees.
//     setup: [moves]          start from a new game with these moves made (the same move data the game sends)
//     play: [moves]           then play these one by one, like a short video that loops (with pause)
//     try: true               or let the viewer make a move themselves
//     goal: [moves] or fn(m)  for try: the move(s) that count; any other is undone with "try again"
//     done: 'text'            for try: said after a move that counts
//   Vote games (no board): a small picture of the room's vote or the word, shown in the card.
//     vote: { question, options, counts, right, pick, try, points, say }
//           counts: the room's votes; right: the index (or list of indexes) that's right; pick: the answer
//           "you" pick in the video, or try: true to let the viewer tap; points: what a right answer gets;
//           say: optional [words when right, words when not]
//     word: { category, word, guesses }   letters guessed one by one ('PENGUIN', 'ENXPGU')
//
// The "don't show again" setting lives in the game's own storage (its frame is allowed that); nothing is sent anywhere.
(function () {
  var MOVE_MS = 1000, LOOP_MS = 2200;

  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function set(k) { try { localStorage.setItem(k, '1'); } catch (e) {} }
  function same(a, b) { return JSON.stringify(a) === JSON.stringify(b); }

  window.Help = {
    start: function (opts) {
      var key = 'syncd-help-hidden:' + opts.id, steps = opts.steps;
      var board = window.Table && Table.demo ? document.getElementById('board') : null;
      var chrome0 = board ? board.style.getPropertyValue('--chrome') : '';
      // ui: the card's parts; ui.resume restarts the step's animation after Pause.
      var card = null, sheet = null, at = 0, timers = [], paused = false, ui = {};

      function later(fn, ms) { timers.push(setTimeout(fn, ms)); }
      function stop() { timers.forEach(clearTimeout); timers = []; }
      // The line under the step: what to do (plain), well done (green) or try again (orange).
      function say(text, kind) {
        ui.say.textContent = text || '';
        ui.say.className = 'status' + (kind === 'good' ? ' is-done' : kind === 'bad' ? ' is-alert' : '');
        ui.say.hidden = !text;
      }

      // ---- board games: a practice game on the game's own board ----
      function runBoard(s) {
        Table.demo.begin(s.setup || []);
        if (s.play) {
          // Play the moves, hold the end for a moment, then start over.
          // A step can set its own pace, for games whose moves take a while to play out (Mancala's marbles).
          var pace = s.pace || MOVE_MS;
          var loop = function () {
            Table.demo.begin(s.setup || []);
            s.play.forEach(function (m, n) { later(function () { Table.demo.move(m); }, pace * (n + 1)); });
            later(loop, pace * s.play.length + LOOP_MS);
          };
          later(loop, 300);
          ui.resume = loop;
        }
        if (s.try) {
          say('Your turn! Make your move on the board.');
          Table.demo.practice(function (m) {
            Table.demo.practice(null);
            var ok = !s.goal || (typeof s.goal === 'function' ? s.goal(m) : s.goal.some(function (g) { return same(g, m); }));
            if (ok) { say(s.done || 'Nice move!', 'good'); ui.next.focus(); }
            else { say('Not quite. Try again!', 'bad'); later(function () { runBoard(s); }, 1200); }
          });
        }
      }

      // ---- vote games: the kit's answer options, as the room would see them ----
      function runVote(v) {
        var right = [].concat(v.right), items = [];
        var total = v.counts.reduce(function (a, b) { return a + b; }, 0);
        ui.scene.appendChild(el('p', null, v.question));
        var list = el('ul', 'options');
        v.options.forEach(function (o, i) {
          var it = el(v.try ? 'button' : 'li', 'option'), fill = el('span', 'fill'), count = el('span', 'count');
          it.appendChild(fill); it.appendChild(el('span', 'key', 'ABCDEF'[i])); it.appendChild(el('span', 'label', o)); it.appendChild(count);
          items.push({ it: it, fill: fill, count: count });
          list.appendChild(it);
        });
        ui.scene.appendChild(list);
        // The votes fill in (pick is one of them), then right and wrong show.
        function reveal(pick) {
          items.forEach(function (x) { x.it.onclick = null; });
          items.forEach(function (x, i) {
            var n = v.counts[i] + (i === pick ? 1 : 0);
            x.count.textContent = n;
            x.fill.style.setProperty('--pct', Math.round(100 * n / (total + 1)) + '%');
          });
          later(function () {
            items.forEach(function (x, i) { x.it.classList.add(right.indexOf(i) >= 0 ? 'is-right' : i === pick ? 'is-wrong' : 'is-faded'); });
            var good = right.indexOf(pick) >= 0;
            var words = v.say || ['Right! +' + v.points + ' points.', 'Not quite. The green one was right.'];
            say(good ? words[0] : words[1], good ? 'good' : 'bad');
          }, 1100);
        }
        if (v.try) {
          say('Your turn! Tap an answer.');
          items.forEach(function (x, i) { x.it.type = 'button'; x.it.onclick = function () { reveal(i); }; });
        } else {
          var loop = function () {
            items.forEach(function (x) { x.it.className = 'option'; x.count.textContent = ''; x.fill.style.setProperty('--pct', '0%'); });
            say('');
            later(function () { reveal(v.pick); }, 900);
            later(loop, 900 + 1100 + LOOP_MS);
          };
          loop();
          ui.resume = loop;
        }
      }
      // ---- word games: the kit's letters and chips, filling in as letters are guessed ----
      function runWord(w) {
        var letters = el('div', 'letters'), chips = el('div', 'chips'), cells = [];
        ui.scene.appendChild(el('p', 'muted', w.category + ' · ' + w.word.length + ' letters'));
        w.word.split('').forEach(function () { var c = el('span', 'letter'); cells.push(c); letters.appendChild(c); });
        ui.scene.appendChild(letters); ui.scene.appendChild(chips);
        var loop = function () {
          chips.innerHTML = '';
          cells.forEach(function (c) { c.className = 'letter'; c.textContent = ''; });
          w.guesses.split('').forEach(function (g, n) {
            later(function () {
              chips.appendChild(el('span', 'chip ' + (w.word.indexOf(g) >= 0 ? 'is-good' : 'is-bad'), g));
              w.word.split('').forEach(function (ch, i) { if (ch === g) { cells[i].textContent = ch; cells[i].className = 'letter is-shown'; } });
            }, 700 + n * 900);
          });
          later(loop, 700 + w.guesses.length * 900 + LOOP_MS);
        };
        loop();
        ui.resume = loop;
      }

      function show(i) {
        stop(); paused = false; ui.resume = null;
        at = Math.max(0, Math.min(steps.length - 1, i));
        var s = steps[at];
        ui.progress.innerHTML = '';
        steps.forEach(function (x, n) { ui.progress.appendChild(el('span', n < at ? 'is-done' : n === at ? 'is-now' : '')); });
        ui.text.textContent = s.text;
        ui.scene.innerHTML = ''; ui.scene.hidden = !(s.vote || s.word);
        say('');
        if (board) { Table.demo.practice(null); runBoard(s); }
        else if (s.vote) runVote(s.vote);
        else if (s.word) runWord(s.word);
        ui.pause.hidden = !ui.resume; ui.pause.textContent = 'Pause';
        ui.back.hidden = at === 0;
        ui.next.textContent = at === steps.length - 1 ? 'Done' : 'Next';
        place();
      }
      function togglePause() {
        paused = !paused;
        ui.pause.textContent = paused ? 'Play' : 'Pause';
        if (paused) stop(); else ui.resume();
      }

      // Where the card goes (layout only; the look is the kit's): in a landscape frame (a room's stage) it sits on
      // the left and the game moves over beside it; in a tall one it goes under the board, and the board shrinks to
      // fit. Games without a board get it as the kit's sheet.
      function place() {
        if (!card || !board) return;
        var app = board.parentNode, W = window.innerWidth, H = window.innerHeight;
        card.remove();
        app.style.marginLeft = '';
        if (chrome0) board.style.setProperty('--chrome', chrome0); else board.style.removeProperty('--chrome');
        card.style.cssText = '';
        if (W >= 560 && W >= H * 1.15) {
          var w = Math.round(Math.max(250, Math.min(360, W * 0.34)));
          card.style.cssText = 'position: fixed; z-index: 10; left: 12px; top: 50%; transform: translateY(-50%); width: ' + w + 'px; max-height: calc(100vh - 24px); overflow-y: auto;';
          app.style.marginLeft = (w + 24) + 'px';
          document.body.appendChild(card);
        } else {
          card.style.cssText = 'width: 100%; max-width: 480px;';
          app.insertBefore(card, board.nextSibling);
          board.style.setProperty('--chrome', 'calc(' + (chrome0 || '150px') + ' + ' + (card.offsetHeight + 12) + 'px)');
        }
      }

      function close(forever) {
        if (!card) return;
        stop();
        if (forever) set(key);
        (sheet || card).remove(); card = null; sheet = null;
        if (board) {
          board.parentNode.style.marginLeft = '';
          if (chrome0) board.style.setProperty('--chrome', chrome0); else board.style.removeProperty('--chrome');
          Table.demo.end();
        }
        document.removeEventListener('keydown', onKey);
        window.removeEventListener('resize', place);
      }
      function onKey(e) {
        if (e.key === 'Escape') close();
        else if (e.key === 'ArrowRight') show(at + 1);
        else if (e.key === 'ArrowLeft') show(at - 1);
      }
      function open() {
        card = el('section', board ? 'card is-wide' : 'card');
        card.setAttribute('role', 'dialog'); card.setAttribute('aria-label', 'How to play ' + opts.title);
        // Top: what this is, and Pause while a step is playing.
        var head = el('div', 'spread');
        var h = el('h2', null, 'How to play ' + opts.title); h.style.margin = '0'; head.appendChild(h);
        ui.pause = el('button', 'small'); ui.pause.onclick = togglePause;
        head.appendChild(ui.pause);
        card.appendChild(head);
        ui.progress = el('div', 'steps'); card.appendChild(ui.progress);
        ui.scene = el('div', 'card is-wide is-center'); card.appendChild(ui.scene);
        ui.text = el('p'); card.appendChild(ui.text);
        ui.say = el('div', 'status'); card.appendChild(ui.say);
        // Bottom: Don't show again on the left; Back and Next (the one thing to do) on the right.
        var foot = el('div', 'spread'), nav = el('div', 'row');
        var never = el('button', 'ghost small', 'Don’t show again'); never.onclick = function () { close(true); };
        ui.back = el('button', null, 'Back'); ui.back.onclick = function () { show(at - 1); };
        ui.next = el('button', 'primary', 'Next'); ui.next.onclick = function () { if (at === steps.length - 1) close(); else show(at + 1); };
        nav.appendChild(ui.back); nav.appendChild(ui.next);
        // In a narrow card Back and Next stay side by side; Don't show again wraps onto two lines instead.
        nav.style.flexWrap = 'nowrap'; nav.style.flexShrink = '0';
        never.style.whiteSpace = 'normal'; never.style.textAlign = 'left'; never.style.paddingLeft = '0';
        foot.appendChild(never); foot.appendChild(nav);
        card.appendChild(foot);
        if (!board) {
          sheet = el('div', 'sheet');
          sheet.appendChild(card);
          sheet.addEventListener('click', function (e) { if (e.target === sheet) close(); });
          document.body.appendChild(sheet);
        }
        document.addEventListener('keydown', onKey);
        window.addEventListener('resize', place);
        show(0);
        ui.next.focus();
      }

      // The ? button (one of the kit's seat pills) goes right after the game's name; it opens and closes the tutorial.
      var brand = document.querySelector('.topbar .brand');
      if (brand) {
        var q = el('button', 'seat', '?');
        q.title = 'How to play'; q.setAttribute('aria-label', 'How to play');
        q.onclick = function () { if (card) close(); else open(); };
        brand.insertBefore(q, brand.firstChild ? brand.firstChild.nextSibling : null);
      }
      if (get(key) !== '1') open();
    },
  };
})();
