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
//     show: [moves]           for try: what the room's TV plays instead (default: the first goal)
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
  // What the line under a step says.
  var TRY_BOARD = 'Your turn! Make your move on the board.', TRY_AGAIN = 'Not quite. Try again!', TRY_VOTE = 'Your turn! Tap an answer.';
  var WRONG = 'Not quite. The green one was right.';
  function right(v) { return 'Right! +' + v.points + ' points.'; }

  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function set(k) { try { localStorage.setItem(k, '1'); } catch (e) {} }
  function same(a, b) { return JSON.stringify(a) === JSON.stringify(b); }

  window.Help = {
    start: function (opts) {
      var key = 'syncd-help-hidden:' + opts.id, steps = opts.steps;
      var board = window.Table && Table.demo ? document.getElementById('board') : null;
      var chrome0 = board ? board.style.getPropertyValue('--chrome') : '';
      var hints = board ? [].filter.call(board.parentNode.children, function (e) { return e.classList.contains('hint') && !e.hidden; }) : [];
      var status = board ? [].filter.call(board.parentNode.children, function (e) { return e.classList.contains('status') && !e.hidden; }) : [];
      // ui: the card's parts; ui.resume restarts the step's animation after Pause.
      var card = null, sheet = null, at = 0, timers = [], paused = false, ui = {};
      // tv: on the room's TV, where nobody can tap; played: the room's game has had a real move (or question).
      var tv = false, played = false;

      function later(fn, ms) { timers.push(setTimeout(fn, ms)); }
      function stop() { timers.forEach(clearTimeout); timers = []; }
      // The line under the step: what to do (plain), well done (green) or try again (orange).
      function say(text, kind) {
        // Its space stays (blank) on steps that use it, so the card doesn't grow when the words appear.
        ui.say.textContent = text || '\u00a0';
        ui.say.className = 'status' + (kind === 'good' ? ' is-done' : kind === 'bad' ? ' is-alert' : '');
        ui.say.style.visibility = text ? '' : 'hidden';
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
          say(TRY_BOARD);
          Table.demo.practice(function (m) {
            Table.demo.practice(null);
            var ok = !s.goal || (typeof s.goal === 'function' ? s.goal(m) : s.goal.some(function (g) { return same(g, m); }));
            if (ok) { say(s.done || 'Nice move!', 'good'); ui.next.focus({ preventScroll: true }); }
            else { say(TRY_AGAIN, 'bad'); later(function () { runBoard(s); }, 1200); }
          });
        }
      }

      // ---- vote games: the kit's answer options, as the room would see them ----
      function runVote(v) {
        var right = [].concat(v.right), items = [];
        var total = v.counts.reduce(function (a, b) { return a + b; }, 0);
        ui.scene.appendChild(el('p', null, v.question));
        var list = el('ul', 'options');
        // Short answers (letters, numbers) sit side by side even on a phone, so the picture stays small.
        if (v.options.every(function (o) { return o.length <= 8; })) {
          list.style.gridTemplateColumns = 'repeat(' + (v.options.length > 4 ? 3 : 2) + ', minmax(0, 1fr))';
          list.style.width = '100%';
        }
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
            var words = v.say || [right(v), WRONG];
            say(good ? words[0] : words[1], good ? 'good' : 'bad');
          }, 1100);
        }
        if (v.try) {
          say(TRY_VOTE);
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
        if (measuring) {
          w.guesses.split('').forEach(function (g) { chips.appendChild(el('span', 'chip', g)); });
          cells.forEach(function (c, i) { c.textContent = w.word[i]; });
          return;
        }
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

      // measuring: show() is only laying a step out to see how tall the card gets (no animation, no board).
      var measuring = false;
      // On the TV a step the viewer would try plays itself instead: the board makes the first move that counts,
      // and the vote picks the right answer.
      function tvStep(s) {
        if (!s.try) return s;
        var t = {}; for (var k in s) t[k] = s[k];
        t.try = false;
        if (board && !s.play) t.play = s.show || (Array.isArray(s.goal) ? s.goal.slice(0, 1) : null);
        t.text = s.text.replace(/^Now you try\. /, '');
        if (s.vote) { t.vote = {}; for (var v in s.vote) t.vote[v] = s.vote[v]; t.vote.try = false; t.vote.pick = [].concat(s.vote.right)[0]; }
        return t;
      }
      // How long the TV stays on a step: time to read it, and at least one run of its animation.
      function tvMs(s) {
        var run = board && s.play ? 300 + (s.pace || MOVE_MS) * s.play.length + LOOP_MS :
          s.vote ? 900 + 1100 + LOOP_MS : s.word ? 700 + s.word.guesses.length * 900 + LOOP_MS : 0;
        return Math.max(4000 + s.text.length * 45, run);
      }
      function show(i) {
        stop(); paused = false; ui.resume = null;
        at = Math.max(0, Math.min(steps.length - 1, i));
        var s = tv ? tvStep(steps[at]) : steps[at];
        ui.progress.innerHTML = '';
        steps.forEach(function (x, n) { ui.progress.appendChild(el('span', n < at ? 'is-done' : n === at ? 'is-now' : '')); });
        ui.text.textContent = s.text;
        ui.scene.innerHTML = ''; ui.scene.hidden = !(s.vote || s.word);
        say('');
        ui.say.hidden = !(s.try || s.vote);
        if (board) { if (!measuring) { Table.demo.practice(null); runBoard(s); } }
        else if (s.vote) runVote(s.vote);
        else if (s.word) runWord(s.word);
        // Pause keeps its place when a step has nothing to pause, so the heading doesn't shift.
        ui.pause.style.visibility = ui.resume || (board && s.play) ? '' : 'hidden'; ui.pause.textContent = 'Pause';
        ui.back.hidden = at === 0;
        ui.next.textContent = at === steps.length - 1 ? 'Done' : 'Next';
        if (measuring) stop();
        // The TV turns its own pages, and starts over after the last one.
        else if (tv) later(function () { show((at + 1) % steps.length); }, tvMs(s));
      }
      // The card is as tall as its tallest step the whole way through, with Back and Next pinned to its bottom,
      // so stepping through never moves the buttons, the card or the board beside it.
      function fit(squeeze) {
        var keep = at, tallest = 0, middle = [ui.scene, ui.text];
        card.style.minHeight = ''; card.style.height = '';
        middle.forEach(function (e) { e.style.flexShrink = '0'; e.style.minHeight = ''; e.style.overflowY = ''; });
        measuring = true;
        steps.forEach(function (x, n) {
          show(n);
          // Every line the step can say under it, since a longer one may take two lines.
          var lines = x.try && !x.vote ? [TRY_BOARD, x.done || 'Nice move!', TRY_AGAIN] :
            x.vote ? [TRY_VOTE].concat(x.vote.say || [right(x.vote), WRONG]) : [''];
          lines.forEach(function (t) {
            if (t) say(t, 'good');
            tallest = Math.max(tallest, card.scrollHeight + card.offsetHeight - card.clientHeight);
          });
        });
        measuring = false;
        // The most the card may take (its max-height, in pixels), to compare with: min-height would win over it.
        var most = Infinity, cap = getComputedStyle(card).maxHeight;
        if (cap !== 'none') { card.style.height = cap; most = card.offsetHeight; card.style.height = ''; }
        card.style.minHeight = tallest + 'px';
        if (squeeze || tallest > most + 1) {
          // Taller than the frame allows: the card takes all the height it may, and the words and picture scroll
          // inside it, so the heading and the buttons still stay put.
          // Squeezed onto a table that can grow, it takes no more than its tallest step needs.
          card.style.minHeight = ''; card.style.height = squeeze ? 'min(' + tallest + 'px, 100%)' : getComputedStyle(card).maxHeight;
          middle.forEach(function (e) { e.style.flexShrink = '1'; e.style.minHeight = '0'; e.style.overflowY = 'auto'; });
        }
        show(keep);
      }
      function togglePause() {
        paused = !paused;
        ui.pause.textContent = paused ? 'Play' : 'Pause';
        if (paused) stop(); else ui.resume();
      }

      // Where the card goes (layout only; the look is the kit's): in a landscape frame (a room's stage) it sits on
      // the left and the game moves over beside it; in a tall one it goes under the board, and the board shrinks to
      // fit. Games without a board get it as the kit's sheet.
      var placed = '';
      function place() {
        if (!card) return;
        var W = window.innerWidth, H = window.innerHeight;
        // A phone on its side (a short, wide frame) has no room under the board, so the card goes beside it there too.
        // Only a change of width (or of side-by-side vs under) moves the card: a frame that just gets shorter or
        // taller, as the room's bars and the phone's toolbar come and go, leaves everything where it is.
        var wide = (W >= 560 ? W >= H * 1.15 : W >= 480 && W >= H * 1.3), how = W + (wide ? 'w' : 't');
        if (how === placed) return;
        placed = how;
        // A phone-width frame under a game: no title row (the ? beside the game's name says what this is), and
        // Pause joins Back and Next, so the card is short and the game keeps more of the frame.
        var slim = W <= 520 && !wide;
        ui.head.hidden = slim;
        if (slim) ui.nav.insertBefore(ui.pause, ui.back); else ui.head.appendChild(ui.pause);
        if (!board) { fit(); return; }
        var app = board.parentNode;
        card.remove();
        app.style.marginLeft = ''; app.style.paddingBottom = '';
        hints.concat(status).forEach(function (h) { h.hidden = false; });
        if (chrome0) board.style.setProperty('--chrome', chrome0); else board.style.removeProperty('--chrome');
        card.style.cssText = ''; board.style.position = '';
        if (wide) {
          var w = Math.round(Math.max(250, Math.min(360, W * 0.34)));
          card.style.cssText = 'position: fixed; z-index: 10; left: 12px; top: 50%; transform: translateY(-50%); width: ' + w + 'px; max-height: calc(100vh - 24px); overflow-y: auto;';
          app.style.marginLeft = (w + 24) + 'px';
          document.body.appendChild(card);
          fit();
        } else {
          // Under the board. On a phone the card is tighter, and the rules line under the board (which says the
          // same as the tutorial) steps aside, so the board gives up less of the screen.
          var tight = W <= 520 ? ' padding: 12px 14px; gap: 8px; border-radius: 16px; font-size: 14px; line-height: 1.35;' : '';
          hints.forEach(function (h) { h.hidden = true; });
          if (getComputedStyle(document.body).overflowY === 'auto') {
            // A game that scrolls (its table grows, like Rummy's) would push the card around: pin it to the bottom
            // of the frame instead, and leave room under the game to scroll everything above it into view.
            card.style.cssText = 'position: fixed; z-index: 10; left: 8px; right: 8px; bottom: 8px; width: auto; margin: 0 auto; max-width: 480px;' +
              ' max-height: 60%; overflow-y: auto; box-shadow: var(--shadow);' + tight;
            document.body.appendChild(card);
            fit();
            app.style.paddingBottom = (card.offsetHeight + 16) + 'px';
          } else {
            // A table that stretches to fill a phone's frame (Rummy's felt) is too short to share: the card lies over
            // the table instead, so it can be read and the hand and its buttons under it stay in reach. The turn line
            // above the table (the card already says whose go it is) steps aside.
            var stretch = slim && parseFloat(getComputedStyle(board).flexGrow) > 0;
            if (stretch) {
              status.forEach(function (h) { h.hidden = true; });
              // Inside the table, as tall as the table whatever the deal does to it, the steps scrolling within.
              board.style.position = 'relative';
              card.style.cssText = 'position: absolute; z-index: 10; left: 0; right: 0; top: 0; width: auto; margin: 0; max-height: 100%;' +
                ' overflow-y: auto; box-shadow: var(--shadow);' + tight;
              board.appendChild(card);
              fit(true);
              return;
            }
            card.style.cssText = 'width: 100%; max-width: 480px;' + tight + (slim ? ' max-height: 42%; overflow-y: auto;' : '');
            app.insertBefore(card, board.nextSibling);
            fit();
            if (slim) {
              // Exactly what's left between the top bar and the card (the phone rule gives 40px of --chrome back).
              var room = board.getBoundingClientRect().top + card.offsetHeight + 12;
              board.style.setProperty('--chrome', (room + 40) + 'px');
            } else board.style.setProperty('--chrome', 'calc(' + (chrome0 || '150px') + ' + ' + (card.offsetHeight + 12) + 'px)');
          }
        }
      }

      function close(forever) {
        if (!card) return;
        stop();
        if (forever) set(key);
        (sheet || card).remove(); card = null; sheet = null; placed = '';
        if (board) {
          board.parentNode.style.marginLeft = ''; board.parentNode.style.paddingBottom = '';
          hints.concat(status).forEach(function (h) { h.hidden = false; });
          board.style.position = '';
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
        var head = ui.head = el('div', 'spread');
        var h = el('h2', null, 'How to play ' + opts.title); h.style.margin = '0'; head.appendChild(h);
        ui.pause = el('button', 'small'); ui.pause.onclick = togglePause;
        head.appendChild(ui.pause);
        card.appendChild(head);
        ui.progress = el('div', 'steps'); card.appendChild(ui.progress);
        ui.scene = el('div', 'card is-wide is-center'); card.appendChild(ui.scene);
        ui.text = el('p'); card.appendChild(ui.text);
        ui.say = el('div', 'status'); card.appendChild(ui.say);
        // Bottom: Don't show again on the left; Back and Next (the one thing to do) on the right.
        var foot = el('div', 'spread'), nav = ui.nav = el('div', 'row');
        var never = el('button', 'ghost small', 'Don’t show again'); never.onclick = function () { close(true); };
        ui.back = el('button', null, 'Back'); ui.back.onclick = function () { show(at - 1); };
        ui.next = el('button', 'primary', 'Next'); ui.next.onclick = function () { if (at === steps.length - 1) close(); else show(at + 1); };
        nav.appendChild(ui.back); nav.appendChild(ui.next);
        // In a narrow card Back and Next stay side by side; Don't show again wraps onto two lines instead.
        nav.style.flexWrap = 'nowrap'; nav.style.flexShrink = '0';
        never.style.whiteSpace = 'normal'; never.style.textAlign = 'left'; never.style.paddingLeft = '0';
        foot.appendChild(never); foot.appendChild(nav);
        foot.style.marginTop = 'auto'; foot.style.alignItems = 'flex-end';
        card.appendChild(foot);
        // Nothing to tap on the TV (hidden before the card is measured, so it's no taller than it needs).
        if (tv) { ui.pause.style.display = 'none'; foot.style.display = 'none'; }
        if (!board) {
          sheet = el('div', 'sheet');
          // A column, so the footer can sit at the bottom of the card's fixed height; it scrolls if the frame is short.
          card.style.cssText = 'display: flex; flex-direction: column; max-height: 100%; overflow-y: auto;';
          [].forEach.call(card.children, function (c) { c.style.flexShrink = '0'; });
          if (window.innerWidth <= 520) sheet.style.padding = '10px';
          sheet.appendChild(card);
          sheet.addEventListener('click', function (e) { if (e.target === sheet) close(); });
          document.body.appendChild(sheet);
        }
        document.addEventListener('keydown', onKey);
        window.addEventListener('resize', place);
        at = 0;
        place();
        ui.next.focus({ preventScroll: true });
      }

      // The ? button goes right after the game's name; it opens and closes the tutorial.
      var brand = document.querySelector('.topbar .brand'), q = null;
      if (brand) {
        q = el('button', 'help-q', '?');
        q.title = 'How to play'; q.setAttribute('aria-label', 'How to play');
        q.onclick = function () { if (card) close(); else open(); };
        brand.insertBefore(q, brand.firstChild ? brand.firstChild.nextSibling : null);
      }
      // On the room's TV nobody has a finger on the screen, so there's no ? and no buttons: the tutorial plays
      // through by itself until the game really starts (the first move or question), then gets out of the way.
      // The room says it's a TV a moment after the page loads, so a card already open switches over.
      var real = function (ev) { return !!ev && (ev.type === 'move' || ev.type === 'poll'); };
      window.addEventListener('message', function (e) {
        var d = e.data;
        if (e.source !== window.parent || window.parent === window || !d) return;
        if (d.syncd === 'init' && (d.events || []).some(real)) played = true;
        if (d.syncd === 'event' && real(d.event)) played = true;
        if (played && tv && card) close();
        if (d.syncd === 'init') onTv();
      });
      var tvNow = function () { return document.documentElement.classList.contains('on-tv'); };
      var onTv = function () {
        // After the room's message has been read, so a game already under way is known.
        setTimeout(function () {
          if (q) q.hidden = tvNow();
          if (tvNow() === tv) return;
          tv = tvNow();
          if (card) close();
          if (tv && !played) open();
        }, 0);
      };
      if (window.MutationObserver) new MutationObserver(onTv).observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
      // The room's message can beat this file here (a slow load). Then ask for it again: it says whether the game is
      // under way, and the game itself ignores the repeat.
      if (tvNow()) window.parent.postMessage({ syncd: 'hello' }, '*');
      else if (get(key) !== '1') open();
    },
  };
})();
