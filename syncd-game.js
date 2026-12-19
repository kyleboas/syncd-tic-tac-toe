// Syncd games helper. Copy this file into your game. Docs: GAMES.md in the Syncd repo.
// Inside a Syncd room, poll() puts a vote in the room's chat and every copy of your game gets the
// same answer. Opened on its own (no Syncd around it), poll() shows simple buttons instead, so the
// same game code works both ways.
//
//   Syncd.start({ onInit, onEvent, onMembers })
//     onInit({ inRoom, you, members, seed, events })  once. Replay `events` to catch up, then carry on.
//     onEvent(event)   live: { type: 'poll', id, question, options } or { type: 'result', id, choice, option, counts }
//     onMembers(list)  who's in the room: [{ id, name }]
//   Syncd.poll(id, question, options, { seconds: 20, first: false })   id must be unique for the whole game
//   Syncd.say(id, text)   a line in the room's chat (score, "Game over", ...)
//   Syncd.award(id, pollId, choice, points)   points on the room's leaderboard for everyone who picked
//                                             `choice` in that vote (trivia: the right answer)
//   Syncd.score(points)   this player's best score, for games where everyone plays their own copy
//   Seats, for games where some people play and the rest watch (chess, checkers):
//   Syncd.sit(seats, { teams, seat })   take a seat (seats: how many the game has, e.g. 2; seat: a
//                      particular one; teams: 2 for 2v2, seat i is on team i % teams). Everyone gets
//                      { type: 'seat', seat, id, name, team, fixed } (id null: free again; fixed: a
//                      tournament match, nobody can leave or swap)
//   Syncd.stand()      give up your seat
//   Syncd.move(data)   only someone in a seat can move. Everyone gets { type: 'move', seat, data } in the
//                      same order; your game decides whose turn it is and ignores moves that aren't allowed.
//                      Alone (no Syncd around), moves come back with seat: null (one person plays every side).
//   Syncd.win(id, seat)  the game is over: seat (or its team) won, null for a draw. Every copy calls it with
//                      the same id; it goes in the chat, on the leaderboard, and moves a tournament on.
(function () {
  var h = {}, inRoom = false, started = false, solo = null;
  function send(m) { window.parent.postMessage(m, '*'); }
  function begin(info) { if (started) return; started = true; inRoom = info.inRoom; if (h.onInit) h.onInit(info); }
  window.addEventListener('message', function (e) {
    var d = e.data;
    if (e.source !== window.parent || window.parent === window || !d || typeof d.syncd !== 'string') return;
    if (d.syncd === 'init') begin({ inRoom: true, you: d.you, members: d.members || [], seed: d.seed >>> 0, events: d.events || [] });
    else if (d.syncd === 'event' && started && h.onEvent) h.onEvent(d.event);
    else if (d.syncd === 'members' && h.onMembers) h.onMembers(d.members || []);
  });
  function soloPoll(id, question, options) {
    if (solo) solo.remove();
    if (h.onEvent) h.onEvent({ type: 'poll', id: id, question: question, options: options });
    solo = document.createElement('div');
    solo.style.cssText = 'position:fixed;left:0;right:0;bottom:0;padding:12px;display:flex;gap:8px;flex-wrap:wrap;justify-content:center;background:rgba(0,0,0,.8);font:15px system-ui,sans-serif';
    options.forEach(function (o, i) {
      var b = document.createElement('button');
      b.textContent = o;
      b.style.cssText = 'padding:10px 16px;border-radius:10px;border:0;background:#0a84ff;color:#fff;font:inherit;cursor:pointer';
      b.onclick = function () { solo.remove(); solo = null; if (h.onEvent) h.onEvent({ type: 'result', id: id, choice: i, option: o, counts: [] }); };
      solo.appendChild(b);
    });
    document.body.appendChild(solo);
  }
  window.Syncd = {
    start: function (handlers) {
      h = handlers || {};
      if (window.parent !== window) send({ syncd: 'hello' });
      // Not in a Syncd room (or nothing answered): play alone.
      setTimeout(function () { begin({ inRoom: false, you: { id: 'me', name: 'You' }, members: [], seed: (Math.random() * 4294967296) >>> 0, events: [] }); },
        window.parent === window ? 0 : 1500);
    },
    poll: function (id, question, options, opt) {
      opt = opt || {};
      if (!inRoom) return setTimeout(function () { soloPoll(id, question, options); }, 0);
      send({ syncd: 'poll', id: id, question: question, options: options, seconds: opt.seconds, first: !!opt.first });
    },
    say: function (id, text) { if (inRoom) send({ syncd: 'say', id: id, text: text }); },
    award: function (id, pollId, choice, points) { if (inRoom) send({ syncd: 'award', id: id, poll: pollId, choice: choice, points: points }); },
    score: function (points) { if (inRoom) send({ syncd: 'score', points: points }); },
    sit: function (seats, opt) { opt = opt || {}; if (inRoom) send({ syncd: 'sit', seats: seats, teams: opt.teams, seat: opt.seat }); },
    win: function (id, seat) { if (inRoom) send({ syncd: 'win', id: id, seat: seat == null ? null : seat }); },
    stand: function () { if (inRoom) send({ syncd: 'stand' }); },
    move: function (data) {
      if (inRoom) send({ syncd: 'move', data: data });
      else setTimeout(function () { if (h.onEvent) h.onEvent({ type: 'move', seat: null, data: data }); }, 0);
    },
  };
})();
