// Table: the seats, turns and "Play again" part of a two-player Syncd board game, so a game only has to
// write its rules and its board. Load it after syncd-game.js, with syncd-ui.css (the Syncd UI kit).
// Docs: GAMES.md in the Syncd repo.
//
//   Table.start({
//     names: ['White', 'Black'],      // one per seat
//     tones: ['light', 'dark'],       // each seat's colour from the UI kit (.tone-light, .tone-dark, .tone-red, ...)
//     reset(round, demo)              // set up a new game (round: how many games before it; demo: a practice game)
//     turn()                          // whose turn it is (seat index)
//     play(seat, data)                // try a move by that seat; return true if it was legal and was made
//     result()                        // null while playing, else { winner: seat } or { draw: true }
//     note()                          // optional: extra words for the status line ("Check", "Keep jumping")
//     draw(ctx)                       // draw the board. ctx: { mine, canMove, send(data), flip, inRoom, moved }
//     motion                          // optional, needs motion.js: true for all of it, or pick: { moves, win, pieces }
//     seats(list)                     // optional: told who sits where ([{ id, name } or null]) whenever it changes
//     ready(list)                     // optional: can play start with these seats? (default: every seat taken)
//     inGame(i)                       // optional: false hides seat i (a seat that isn't playing this game)
//   })
//
// Every copy builds the game only from the room's seat and move events (the same order for everyone), so every
// screen shows the same game, and moves that break the rules are ignored by every copy the same way.
// Opened on its own (not in a Syncd room) one person plays both sides.
//
// Table.demo (for the tutorial in help.js): a practice game on the same board that never reaches the room.
//   Table.demo.begin(moves)   start a practice game: a new game with these moves already made
//   Table.demo.move(m)        make one move in it (true if it was legal)
//   Table.demo.practice(fn)   let the viewer make a move themselves; fn(m) after each legal one (null: stop)
//   Table.demo.end()          back to the real game, with everything the room did meanwhile
//
// Motion is opt-in, per thing. With motion.js loaded and `motion` set:
//   moves: true    pieces on #board move by themselves: a move slides the piece over, a taken one is knocked out,
//                  a new one pops in, and pieces that didn't change don't pop again on every redraw
//   win: true      confetti over the board when someone wins
//   pieces: '...'  what counts as a piece on #board (a CSS selector; default discs, glyphs, cards)
// Only live moves (and the tutorial's) animate, not the catch-up of someone joining late. A game can still call
// Motion itself for anything else, and mark an element data-motion="off" to keep it still.
(function () {
  var g, me = null, inRoom = false, members = [], seats = [], round = 0, fixed = false, live = false;
  // log: every room event, so the real game can be rebuilt after a demo. demo: null, or { practice: fn }.
  var log = [], demo = null;
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function over() { return g.result(); }
  // Is this kind of motion turned on? (`motion: true` turns on all of it.)
  function motion(kind) { return !!(window.Motion && g.motion && (g.motion === true || g.motion[kind])); }
  function mySeat() {
    if (!inRoom || demo) return g.turn();
    for (var i = 0; i < seats.length; i++) if (seats[i] && seats[i].id === me.id) return i;
    return -1;
  }
  function here(s) { return !inRoom || demo || members.some(function (m) { return m.id === s.id; }); }
  function name(i) { return !inRoom || demo ? g.names[i] : seats[i] ? seats[i].name + ' (' + g.names[i] + ')' : g.names[i] + ' (nobody yet)'; }
  function onEvent(ev) {
    log.push(ev);
    // During a demo the room's moves wait in the log; end() replays them.
    if (!demo) { apply(ev); draw(live && ev.type === 'move'); }
  }
  // quiet: rebuilding after a demo, when Syncd has already been told who won.
  function apply(ev, quiet) {
    if (ev.type === 'seat') {
      if (ev.seat >= 0 && ev.seat < g.names.length) seats[ev.seat] = ev.id ? { id: ev.id, name: ev.name } : null;
      // fixed: a tournament match or a side game, where the players are set and nobody can sit, leave or swap.
      fixed = !!ev.fixed;
      if (g.seats) g.seats(seats);
    } else if (ev.type === 'move') {
      var d = ev.data || {};
      if (d.rematch) {
        if (over() && (ev.seat === null || ev.seat < g.names.length)) { round++; g.reset(round); }
      } else if (!over() && (ev.seat === null || ev.seat === g.turn()) && 'm' in d) {
        var ok = false;
        try { ok = g.play(g.turn(), d.m); } catch (e) { ok = false; }
        var r = ok && over();
        // Syncd says the result in chat, counts it on the leaderboard and moves a tournament on.
        if (r && !quiet) Syncd.win('end' + round, r.draw ? null : r.winner);
        if (r && !r.draw && !quiet && live && motion('win')) setTimeout(function () { Motion.burst(document.getElementById('board')); }, 300);
      }
    }
  }
  function draw(moved) {
    // A demo looks like the game opened on its own: no seats to take, one person plays both sides.
    var room = inRoom && !demo;
    var mine = mySeat(), r = over(), t = g.turn(), full = g.ready ? g.ready(seats) : seats.filter(Boolean).length === g.names.length;
    var canMove = demo ? !r && !!demo.practice : !r && mine === t && (!inRoom || full);
    var bar = document.getElementById('seats');
    bar.innerHTML = '';
    g.names.forEach(function (n, i) {
      var who = seats[i];
      if (g.inGame && !g.inGame(i) && mine !== i) return;
      // An open seat is one small button; a taken one shows who sits there.
      // (Not on the room's TV: it shows the game to everyone and can't take a seat.)
      if (room && !fixed && mine < 0 && (!who || !here(who)) && Syncd.screen !== 'tv') {
        var b = el('button', 'seat is-open');
        b.appendChild(el('span', 'dot tone-' + g.tones[i]));
        b.appendChild(document.createTextNode('Play ' + n));
        b.onclick = function () { Syncd.sit(g.names.length, { seat: i }); };
        bar.appendChild(b);
        return;
      }
      // A taken seat is just its colour and who sits there; your own has a small x to leave.
      var s = el('div', 'seat' + (!r && t === i && (who || !room) ? ' is-turn' : ''));
      s.title = n;
      s.appendChild(el('span', 'dot tone-' + g.tones[i]));
      s.appendChild(el('span', 'who' + (room && !who ? ' is-empty' : ''),
        !room ? n : !who ? 'Open' : who.id === me.id ? 'You' : who.name + (here(who) ? '' : ' (away)')));
      if (room && !fixed && mine === i) {
        var l = el('button', 'leave', '\u00d7');
        l.title = 'Leave seat'; l.setAttribute('aria-label', 'Leave seat');
        l.onclick = function () { Syncd.stand(); };
        s.appendChild(l);
      }
      bar.appendChild(s);
    });
    if (r && !fixed && !demo && (!room || mine >= 0)) {
      var again = el('button', 'primary small', 'Play again');
      again.onclick = function () { Syncd.move({ rematch: true }); };
      bar.appendChild(again);
    }
    var note = (!r && g.note && g.note()) || '';
    var status = document.getElementById('status');
    status.className = 'status' + (r ? ' is-done' : '');
    status.textContent =
      r ? (r.draw ? 'It\'s a draw!' : name(r.winner) + ' wins!') :
      !room ? g.names[t] + ' to move' + (note ? '. ' + note : '') :
      !full ? (mine >= 0 ? 'Waiting for someone to join' : Syncd.screen === 'tv' ? 'Waiting for players' : 'Pick a side to play, or watch') :
      canMove ? 'Your move' + (note ? '. ' + note : '') :
      name(t) + ' to move' + (note ? '. ' + note : '') + (mine < 0 && Syncd.screen !== 'tv' ? '. You’re watching.' : '');
    var board = motion('moves') && document.getElementById('board'), snap = board && Motion.snap(board, { pieces: g.motion.pieces });
    g.draw({ mine: mine, canMove: canMove, inRoom: room, flip: room && mine === 1, moved: !!moved,
      send: function (data) {
        if (!demo) return Syncd.move({ m: data });
        if (demo.practice && Table.demo.move(data)) demo.practice(data);
        else draw();
      } });
    if (snap) snap.play({ animate: !!moved });
  }
  window.Table = {
    start: function (game) {
      g = game;
      seats = g.names.map(function () { return null; });
      g.reset(0);
      Syncd.start({
        onInit: function (info) {
          me = info.you; inRoom = info.inRoom; members = info.members;
          info.events.forEach(onEvent);
          live = true;
          draw();
        },
        onEvent: onEvent,
        onMembers: function (list) { members = list; draw(); },
      });
    },
    redraw: function () { draw(); },
    demo: {
      begin: function (moves) {
        demo = { practice: null };
        g.reset(round, true);
        (moves || []).forEach(function (m) { try { g.play(g.turn(), m); } catch (e) {} });
        draw();
      },
      move: function (m) {
        if (!demo || over()) return false;
        var ok = false;
        try { ok = g.play(g.turn(), m); } catch (e) { ok = false; }
        draw(ok);
        return ok;
      },
      practice: function (fn) { if (demo) { demo.practice = fn || null; draw(); } },
      end: function () {
        if (!demo) return;
        demo = null;
        seats = g.names.map(function () { return null; }); round = 0; fixed = false;
        if (g.seats) g.seats(seats);
        g.reset(0);
        log.forEach(function (ev) { apply(ev, true); });
        draw();
      },
    },
  };
})();
