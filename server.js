const express = require('express');
const { createServer } = require('http');
const { Server } = require('socket.io');
const path = require('path');

const app = express();
app.use(express.static(path.join(__dirname, 'public')));

const server = createServer(app);
const io = new Server(server, { cors: { origin: '*' } });

// ---------------- WORDS + FACTS ----------------
const WORDS = [
  { word: 'GAVEL',    fact: 'Despite Hollywood, gavels are not used in British courts at all — and most US judges rarely reach for one either. The mallet is more symbol than tool.' },
  { word: 'JURY',     fact: 'The 12-person jury tradition traces back to King Henry II of England in the 12th century. The number 12 carried religious symbolism — 12 apostles, 12 tribes.' },
  { word: 'SUBPOENA', fact: 'From the Latin "sub poena" — literally "under penalty." The name itself is the threat. Ignore one and you can be held in contempt of court.' },
  { word: 'VERDICT',  fact: 'From Medieval Latin "veredictum," literally "a true saying." Juries have been tasked with saying the truth since the Middle Ages.' },
  { word: 'WITNESS',  fact: 'The word comes from Old English "witnes," which originally just meant "knowledge." A witness is literally "one who knows."' },
  { word: 'CONTRACT', fact: 'A contract does not need fancy paper. Even an agreement scrawled on a napkin can be legally binding — all you need is offer, acceptance, and consideration.' },
  { word: 'AFFIDAVIT',fact: 'Latin for "he has declared upon oath." Knowingly lying in one is the crime of perjury — a felony in most jurisdictions.' },
  { word: 'PLAINTIFF',fact: 'From Old French "plaintif," meaning "complaining." Their entire job description is right there in the etymology.' },
  { word: 'DEFENDANT',fact: 'From Latin "defendere," meaning "to ward off." The defendant is, quite literally, the one warding off the accusation.' },
  { word: 'APPEAL',   fact: 'From Latin "appellare," meaning "to call upon." When you appeal, you are calling upon a higher court to review the decision.' },
  { word: 'BAIL',     fact: 'From Old French "baillier," meaning "to deliver." Bail literally "delivers" the accused from custody — temporarily, and for a price.' },
  { word: 'JUDGE',    fact: 'In ancient Rome, a "iudex" was often just a respected private citizen, not a state official. The professional judiciary is a relatively modern invention.' },
  { word: 'TESTIMONY',fact: 'From Latin "testimonium," meaning evidence or witness. The Roman concept of bearing witness under oath is the direct ancestor of every courtroom oath today.' },
  { word: 'LAWSUIT',  fact: 'The "suit" comes from Old French "suite," meaning "to follow." You are literally "following" the law to seek a remedy.' },
  { word: 'ATTORNEY', fact: 'From Old French "atorne," meaning "appointed." An attorney is, quite literally, someone "appointed" to act on your behalf.' }
];

// ---------------- CONFIG ----------------
const ROOM_CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const MAX_PLAYERS = 12;
const MIN_PLAYERS = 2;
const REVEAL_DURATION = 5;     // sec drawer sees word before drawing
const DEFAULT_ROUND_TIME = 60;
const DEFAULT_TOTAL_ROUNDS = 5;

// ---------------- STATE ----------------
const rooms = {}; // code -> room

// ---------------- HELPERS ----------------
function genRoomCode() {
  let code;
  do {
    code = '';
    for (let i = 0; i < 4; i++) code += ROOM_CODE_CHARS[Math.floor(Math.random() * ROOM_CODE_CHARS.length)];
  } while (rooms[code]);
  return code;
}

function publicRoom(room) {
  return {
    code: room.code,
    adminId: room.adminId,
    state: room.state,
    settings: room.settings,
    drawerId: room.players[room.drawerIdx]?.id || null,
    round: room.round,
    players: room.players.map(p => ({ id: p.id, name: p.name, score: p.score }))
  };
}

function broadcastRoom(room) {
  io.to(room.code).emit('room-update', publicRoom(room));
}

function broadcastChat(room, msg) {
  io.to(room.code).emit('chat-message', msg);
}

function emitToCorrectAndDrawer(room, msg) {
  const recipients = new Set([...room.guessedCorrect, room.players[room.drawerIdx].id]);
  recipients.forEach(id => io.to(id).emit('chat-message', msg));
}

// ---------------- ROUND LOGIC ----------------
function startRound(room) {
  room.state = 'reveal';
  room.guessedCorrect = new Set();
  room.roundStartScores = {};
  room.players.forEach(p => { room.roundStartScores[p.id] = p.score; });

  // Pick word
  let available = WORDS.filter(w => !room.usedWords.includes(w.word));
  if (available.length === 0) { room.usedWords = []; available = WORDS; }
  room.currentWord = available[Math.floor(Math.random() * available.length)];
  room.usedWords.push(room.currentWord.word);

  const drawer = room.players[room.drawerIdx];
  const pattern = room.currentWord.word.replace(/[A-Za-z]/g, '_').split('').join(' ');

  room.players.forEach(p => {
    const isDrawer = p.id === drawer.id;
    io.to(p.id).emit('round-reveal', {
      isDrawer,
      drawerId: drawer.id,
      drawerName: drawer.name,
      round: room.round + 1,
      totalRounds: room.settings.totalRounds,
      roundTime: room.settings.roundTime,
      revealDuration: REVEAL_DURATION,
      word: isDrawer ? room.currentWord.word : null,
      wordPattern: pattern,
      wordLength: room.currentWord.word.length
    });
  });

  if (room.revealTimer) clearTimeout(room.revealTimer);
  room.revealTimer = setTimeout(() => {
    if (!rooms[room.code] || room.state !== 'reveal') return;
    room.state = 'drawing';
    room.drawingEndsAt = Date.now() + room.settings.roundTime * 1000;
    io.to(room.code).emit('drawing-start', {
      drawerId: drawer.id,
      endsAt: room.drawingEndsAt
    });
    if (room.roundTimer) clearTimeout(room.roundTimer);
    room.roundTimer = setTimeout(() => endRound(room, 'timeout'), room.settings.roundTime * 1000);
  }, REVEAL_DURATION * 1000);
}

function endRound(room, reason) {
  if (room.state !== 'drawing' && room.state !== 'reveal') return;
  if (room.roundTimer)  { clearTimeout(room.roundTimer);  room.roundTimer  = null; }
  if (room.revealTimer) { clearTimeout(room.revealTimer); room.revealTimer = null; }

  room.state = 'fact';

  const deltas = room.players.map(p => ({
    id: p.id,
    name: p.name,
    delta: p.score - (room.roundStartScores[p.id] || 0),
    score: p.score
  }));

  const isFinalRound = (room.round + 1) >= room.settings.totalRounds;

  io.to(room.code).emit('round-end', {
    word: room.currentWord.word,
    fact: room.currentWord.fact,
    reason,
    deltas,
    isFinalRound
  });
}

function advanceFromFact(room) {
  if (room.state !== 'fact') return;
  room.round += 1;
  room.drawerIdx = (room.drawerIdx + 1) % room.players.length;

  if (room.round >= room.settings.totalRounds) {
    room.state = 'final';
    const finalScores = [...room.players].sort((a, b) => b.score - a.score)
      .map(p => ({ name: p.name, score: p.score, id: p.id }));
    io.to(room.code).emit('game-over', { finalScores });
  } else {
    startRound(room);
  }
}

// ---------------- SOCKET HANDLERS ----------------
io.on('connection', (socket) => {
  socket.data = {};

  socket.on('create-room', ({ nickname }, cb) => {
    nickname = (nickname || '').trim().slice(0, 16);
    if (!nickname) return cb({ ok: false, error: 'Please enter a nickname' });

    const code = genRoomCode();
    const room = {
      code,
      adminId: socket.id,
      state: 'lobby',
      players: [{ id: socket.id, name: nickname, score: 0 }],
      settings: { roundTime: DEFAULT_ROUND_TIME, totalRounds: DEFAULT_TOTAL_ROUNDS },
      drawerIdx: 0,
      round: 0,
      currentWord: null,
      usedWords: [],
      guessedCorrect: new Set(),
      roundTimer: null,
      revealTimer: null
    };
    rooms[code] = room;
    socket.join(code);
    socket.data.roomCode = code;
    socket.data.nickname = nickname;
    cb({ ok: true, code, isAdmin: true, selfId: socket.id, room: publicRoom(room) });
  });

  socket.on('join-room', ({ code, nickname }, cb) => {
    code = (code || '').toUpperCase().trim();
    nickname = (nickname || '').trim().slice(0, 16);
    if (!nickname) return cb({ ok: false, error: 'Please enter a nickname' });

    const room = rooms[code];
    if (!room) return cb({ ok: false, error: 'Room not found — check the code' });
    if (room.state !== 'lobby') return cb({ ok: false, error: 'Game already in progress — wait for the next one' });
    if (room.players.length >= MAX_PLAYERS) return cb({ ok: false, error: 'Room is full' });
    if (room.players.some(p => p.name.toLowerCase() === nickname.toLowerCase())) {
      return cb({ ok: false, error: 'That nickname is taken' });
    }

    room.players.push({ id: socket.id, name: nickname, score: 0 });
    socket.join(code);
    socket.data.roomCode = code;
    socket.data.nickname = nickname;
    cb({ ok: true, code, isAdmin: false, selfId: socket.id, room: publicRoom(room) });
    broadcastRoom(room);
    broadcastChat(room, { system: true, text: `${nickname} joined the courtroom` });
  });

  socket.on('update-settings', (settings) => {
    const room = rooms[socket.data.roomCode];
    if (!room || room.adminId !== socket.id || room.state !== 'lobby') return;
    if (typeof settings.roundTime === 'number' && isFinite(settings.roundTime)) {
      room.settings.roundTime = Math.max(20, Math.min(300, Math.floor(settings.roundTime)));
    }
    if (typeof settings.totalRounds === 'number' && isFinite(settings.totalRounds)) {
      room.settings.totalRounds = Math.max(1, Math.min(20, Math.floor(settings.totalRounds)));
    }
    broadcastRoom(room);
  });

  socket.on('start-game', () => {
    const room = rooms[socket.data.roomCode];
    if (!room || room.adminId !== socket.id || room.state !== 'lobby') return;
    if (room.players.length < MIN_PLAYERS) return;

    room.players.forEach(p => p.score = 0);
    room.round = 0;
    room.drawerIdx = 0;
    room.usedWords = [];
    startRound(room);
  });

  socket.on('draw', (data) => {
    const room = rooms[socket.data.roomCode];
    if (!room || room.state !== 'drawing') return;
    if (room.players[room.drawerIdx]?.id !== socket.id) return;
    socket.to(room.code).emit('draw', data);
  });

  socket.on('clear-canvas', () => {
    const room = rooms[socket.data.roomCode];
    if (!room || room.state !== 'drawing') return;
    if (room.players[room.drawerIdx]?.id !== socket.id) return;
    socket.to(room.code).emit('clear-canvas');
  });

  socket.on('chat-message', ({ text }) => {
    const room = rooms[socket.data.roomCode];
    if (!room) return;
    text = (text || '').trim().slice(0, 100);
    if (!text) return;
    const player = room.players.find(p => p.id === socket.id);
    if (!player) return;

    if (room.state === 'drawing' && room.currentWord) {
      const isDrawer = room.players[room.drawerIdx]?.id === socket.id;
      const target = room.currentWord.word.toLowerCase().replace(/[^a-z0-9]/g, '');
      const guess  = text.toLowerCase().replace(/[^a-z0-9]/g, '');

      if (isDrawer) {
        if (guess.includes(target)) {
          io.to(socket.id).emit('chat-message', {
            system: true, text: '⚠ Blocked — your message contained the word'
          });
          return;
        }
        broadcastChat(room, { name: player.name, text, isDrawer: true });
        return;
      }

      if (room.guessedCorrect.has(socket.id)) {
        emitToCorrectAndDrawer(room, { name: player.name, text, fromCorrect: true });
        return;
      }

      if (guess === target) {
        room.guessedCorrect.add(socket.id);
        const drawer = room.players[room.drawerIdx];
        player.score += 2;
        drawer.score += 1;

        broadcastChat(room, {
          system: true,
          text: `✓ ${player.name} guessed the word!`,
          color: 'success'
        });
        broadcastRoom(room);

        if (room.guessedCorrect.size >= room.players.length - 1) {
          endRound(room, 'all-guessed');
        }
        return;
      }

      // Optional: hint when very close (1 letter off)
      if (target.length >= 4 && Math.abs(guess.length - target.length) <= 1) {
        let diff = 0;
        const minLen = Math.min(guess.length, target.length);
        for (let i = 0; i < minLen; i++) if (guess[i] !== target[i]) diff++;
        diff += Math.abs(guess.length - target.length);
        if (diff === 1) {
          io.to(socket.id).emit('chat-message', { system: true, text: `"${text}" — so close!`, color: 'warm' });
          // Still broadcast guess to room so it's visible
          broadcastChat(room, { name: player.name, text });
          return;
        }
      }

      broadcastChat(room, { name: player.name, text });
      return;
    }

    broadcastChat(room, { name: player.name, text });
  });

  socket.on('next-round', () => {
    const room = rooms[socket.data.roomCode];
    if (!room || room.adminId !== socket.id || room.state !== 'fact') return;
    advanceFromFact(room);
  });

  socket.on('return-to-lobby', () => {
    const room = rooms[socket.data.roomCode];
    if (!room || room.adminId !== socket.id) return;
    if (room.state !== 'final') return;
    room.state = 'lobby';
    room.players.forEach(p => p.score = 0);
    room.round = 0;
    room.drawerIdx = 0;
    room.usedWords = [];
    broadcastRoom(room);
  });

  socket.on('disconnect', () => {
    const code = socket.data.roomCode;
    if (!code) return;
    const room = rooms[code];
    if (!room) return;

    const wasDrawer = room.players[room.drawerIdx]?.id === socket.id;
    const leaverName = socket.data.nickname || 'Someone';
    room.players = room.players.filter(p => p.id !== socket.id);

    if (room.players.length === 0) {
      if (room.roundTimer)  clearTimeout(room.roundTimer);
      if (room.revealTimer) clearTimeout(room.revealTimer);
      delete rooms[code];
      return;
    }

    if (room.adminId === socket.id) room.adminId = room.players[0].id;
    if (room.drawerIdx >= room.players.length) room.drawerIdx = 0;

    broadcastChat(room, { system: true, text: `${leaverName} left the courtroom` });
    broadcastRoom(room);

    if (wasDrawer && (room.state === 'drawing' || room.state === 'reveal')) {
      endRound(room, 'drawer-left');
    }
  });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
  console.log(`Legal Scribble running on port ${PORT}`);
});
