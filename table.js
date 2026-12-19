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
  var g, me = null, inRoom = false, members = [], seats = [], round = 0;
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
    } else if (ev.type === 'move') {
      var d = ev.data || {};
      if (d.rematch) {
        if (over() && (ev.seat === null || ev.seat < g.names.length)) { round++; g.reset(); }
      } else if (!over() && (ev.seat === null || ev.seat === g.turn()) && 'm' in d) {
        var ok = false;
        try { ok = g.play(g.turn(), d.m); } catch (e) { ok = false; }
        var r = ok && over();
        if (r) Syncd.say('end' + round, r.draw ? 'It\'s a draw!' : name(r.winner) + ' wins!');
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
      var s = el('div', 'seat' + (!r && t === i ? ' is-turn' : ''));
      s.appendChild(el('span', 'dot tone-' + g.tones[i]));
      var who = seats[i], w = el('span', 'who', n + ' · ');
      w.appendChild(el('b', '', !inRoom ? 'You' : who ? who.name + (who.id === me.id ? ' (you)' : here(who) ? '' : ' (away)') : 'Empty'));
      s.appendChild(w);
      if (inRoom && mine < 0 && (!who || !here(who))) {
        var b = el('button', 'primary small', 'Play ' + n);
        b.onclick = function () { Syncd.sit(g.names.length); };
        s.appendChild(b);
      }
      if (inRoom && mine === i) {
        var l = el('button', 'small', 'Leave');
        l.onclick = function () { Syncd.stand(); };
        s.appendChild(l);
      }
      bar.appendChild(s);
    });
    if (r && (!inRoom || mine >= 0)) {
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
      !full ? 'Waiting for ' + g.names.length + ' players. Everyone else can watch.' :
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
