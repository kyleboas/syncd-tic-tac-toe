// Table: the seats, turns and "Play again" part of a two-player Syncd board game, so a game only has to
// write its rules and its board. Load it after syncd-game.js, with syncd-ui.css (the Syncd UI kit).
// Docs: GAMES.md in the Syncd repo.
//
//   Table.start({
//     names: ['White', 'Black'],      // one per seat
//     tones: ['light', 'dark'],       // each seat's colour from the UI kit (.tone-light, .tone-dark, .tone-red, ...)
//     reset()                         // set up a new game
//     turn()                          // whose turn it is (seat index)
//     play(seat, data)                // try a move by that seat; return true if it was legal and was made
//     result()                        // null while playing, else { winner: seat } or { draw: true }
//     note()                          // optional: extra words for the status line ("Check", "Keep jumping")
//     draw(ctx)                       // draw the board. ctx: { mine, canMove, send(data), flip, inRoom }
//   })
//
// Every copy builds the game only from the room's seat and move events (the same order for everyone), so every
// screen shows the same game, and moves that break the rules are ignored by every copy the same way.
// Opened on its own (not in a Syncd room) one person plays both sides.
(function () {
  var g, me = null, inRoom = false, members = [], seats = [], round = 0, fixed = false;
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function over() { return g.result(); }
  function mySeat() {
    if (!inRoom) return g.turn();
    for (var i = 0; i < seats.length; i++) if (seats[i] && seats[i].id === me.id) return i;
    return -1;
  }
  function here(s) { return !inRoom || members.some(function (m) { return m.id === s.id; }); }
  function name(i) { return !inRoom ? g.names[i] : seats[i] ? seats[i].name + ' (' + g.names[i] + ')' : g.names[i] + ' (nobody yet)'; }
  function onEvent(ev) {
    if (ev.type === 'seat') {
      if (ev.seat >= 0 && ev.seat < g.names.length) seats[ev.seat] = ev.id ? { id: ev.id, name: ev.name } : null;
      // fixed: a tournament match or a side game, where the players are set and nobody can sit, leave or swap.
      fixed = !!ev.fixed;
    } else if (ev.type === 'move') {
      var d = ev.data || {};
      if (d.rematch) {
        if (over() && (ev.seat === null || ev.seat < g.names.length)) { round++; g.reset(); }
      } else if (!over() && (ev.seat === null || ev.seat === g.turn()) && 'm' in d) {
        var ok = false;
        try { ok = g.play(g.turn(), d.m); } catch (e) { ok = false; }
        var r = ok && over();
        // Syncd says the result in chat, counts it on the leaderboard and moves a tournament on.
        if (r) Syncd.win('end' + round, r.draw ? null : r.winner);
      }
    }
    draw();
  }
  function draw() {
    var mine = mySeat(), r = over(), t = g.turn(), full = seats.filter(Boolean).length === g.names.length;
    var canMove = !r && mine === t && (!inRoom || full);
    var bar = document.getElementById('seats');
    bar.innerHTML = '';
    g.names.forEach(function (n, i) {
      var who = seats[i];
      // An open seat is one small button; a taken one shows who sits there.
      if (inRoom && !fixed && mine < 0 && (!who || !here(who))) {
        var b = el('button', 'seat is-open');
        b.appendChild(el('span', 'dot tone-' + g.tones[i]));
        b.appendChild(document.createTextNode('Play ' + n));
        b.onclick = function () { Syncd.sit(g.names.length, { seat: i }); };
        bar.appendChild(b);
        return;
      }
      // A taken seat is just its colour and who sits there; your own has a small x to leave.
      var s = el('div', 'seat' + (!r && t === i && (who || !inRoom) ? ' is-turn' : ''));
      s.title = n;
      s.appendChild(el('span', 'dot tone-' + g.tones[i]));
      s.appendChild(el('span', 'who' + (inRoom && !who ? ' is-empty' : ''),
        !inRoom ? n : !who ? 'Open' : who.id === me.id ? 'You' : who.name + (here(who) ? '' : ' (away)')));
      if (inRoom && !fixed && mine === i) {
        var l = el('button', 'leave', '\u00d7');
        l.title = 'Leave seat'; l.setAttribute('aria-label', 'Leave seat');
        l.onclick = function () { Syncd.stand(); };
        s.appendChild(l);
      }
      bar.appendChild(s);
    });
    if (r && !fixed && (!inRoom || mine >= 0)) {
      var again = el('button', 'primary small', 'Play again');
      again.onclick = function () { Syncd.move({ rematch: true }); };
      bar.appendChild(again);
    }
    var note = (!r && g.note && g.note()) || '';
    var status = document.getElementById('status');
    status.className = 'status' + (r ? ' is-done' : '');
    status.textContent =
      r ? (r.draw ? 'It\'s a draw!' : name(r.winner) + ' wins!') :
      !inRoom ? g.names[t] + ' to move' + (note ? '. ' + note : '') :
      !full ? (mine >= 0 ? 'Waiting for someone to join' : 'Pick a side to play, or watch') :
      canMove ? 'Your move' + (note ? '. ' + note : '') :
      name(t) + ' to move' + (note ? '. ' + note : '') + (mine < 0 ? '. You’re watching.' : '');
    g.draw({ mine: mine, canMove: canMove, inRoom: inRoom, flip: inRoom && mine === 1,
      send: function (data) { Syncd.move({ m: data }); } });
  }
  window.Table = {
    start: function (game) {
      g = game;
      seats = g.names.map(function () { return null; });
      g.reset();
      Syncd.start({
        onInit: function (info) {
          me = info.you; inRoom = info.inRoom; members = info.members;
          info.events.forEach(onEvent);
          draw();
        },
        onEvent: onEvent,
        onMembers: function (list) { members = list; draw(); },
      });
    },
    redraw: function () { draw(); },
  };
})();
