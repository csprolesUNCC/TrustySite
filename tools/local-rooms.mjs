// The online rooms for tools/dev-server.mjs: the same Trusty Fever rooms (realtime/room.js), Trusty Blackjack
// tables (realtime/table.js), Trusty Craps tables (realtime/craps-table.js) and Trusty Poker tables (realtime/poker-table.js) the Cloudflare Worker runs, behind a tiny WebSocket server, so online play works
// locally with no Cloudflare account. The clicks go through whatever bank the dev server hands over.
//   ws://localhost:<port>/fever-rooms/room/<CODE>?v=<PROTOCOL>&ticket=...[&make=1]
//   ws://localhost:<port>/fever-rooms/table/<CODE>?v=<TABLE_PROTOCOL>&ticket=...[&make=1]
//   ws://localhost:<port>/fever-rooms/craps/<CODE>?v=<CRAPS_PROTOCOL>&ticket=...[&make=1]
//   ws://localhost:<port>/fever-rooms/poker/<CODE>?v=<POKER_PROTOCOL>&ticket=...[&make=1]
//   ws://localhost:<port>/fever-rooms/lobby?v=<LOBBY_PROTOCOL>&at=<site|casino>   (realtime/lobby.js's local twin)
import crypto from 'node:crypto';
import { Room, ROOM_CODE, versionProblem as feverVersion } from '../realtime/room.js';
import { Table, versionProblem as tableVersion } from '../realtime/table.js';
import { CrapsTable, versionProblem as crapsVersion } from '../realtime/craps-table.js';
import { PokerTable, versionProblem as pokerVersion } from '../realtime/poker-table.js';
import { CLOSE } from '../realtime/common.js';
import { lobbyVersionProblem } from '../realtime/lobby.js';
import { addWins, counts, COUNT_EVERY } from '../scripts/casino/casino-feed.js';
import { verifyTicket } from '../utils/fever-ticket.js';

const KINDS = {
  room: { version: feverVersion, open: (code, bank) => new Room(code, { bank }) },
  table: { version: tableVersion, open: (code, bank) => new Table(code, { bank }) },
  craps: { version: crapsVersion, open: (code, bank) => new CrapsTable(code, { bank }) },
  poker: { version: pokerVersion, open: (code, bank) => new PokerTable(code, { bank }) },
};

export const LOCAL_ROOMS_PATH = '/fever-rooms';

// Just enough of RFC 6455 for browsers: text messages, ping/pong and close. (Frames from browsers are masked.)
function accept(req, socket) {
  const key = req.headers['sec-websocket-key'];
  if (!key || String(req.headers.upgrade).toLowerCase() !== 'websocket') {
    socket.end('HTTP/1.1 400 Bad Request\r\n\r\n');
    return null;
  }
  const hash = crypto.createHash('sha1').update(`${key}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`).digest('base64');
  socket.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${hash}\r\n\r\n`);
  socket.setNoDelay(true);

  const on = { message() {}, close() {} };
  let closed = false;
  let buffer = Buffer.alloc(0);
  let parts = [];
  const frame = (opcode, payload) => {
    const n = payload.length;
    let head;
    if (n < 126) head = Buffer.from([0x80 | opcode, n]);
    else if (n < 65536) head = Buffer.from([0x80 | opcode, 126, n >> 8, n & 255]);
    else {
      head = Buffer.alloc(10);
      head[0] = 0x80 | opcode;
      head[1] = 127;
      head.writeBigUInt64BE(BigInt(n), 2);
    }
    if (!socket.destroyed) socket.write(Buffer.concat([head, payload]));
  };
  const finish = () => {
    if (closed) return;
    closed = true;
    on.close();
  };
  const conn = {
    send(text) {
      if (!closed) frame(1, Buffer.from(text));
    },
    close(code = 1000, reason = '') {
      if (closed) return;
      const payload = Buffer.alloc(2 + Buffer.byteLength(reason));
      payload.writeUInt16BE(code);
      payload.write(reason, 2);
      frame(8, payload);
      socket.end();
      finish();
    },
  };
  socket.on('data', (chunk) => {
    buffer = Buffer.concat([buffer, chunk]);
    while (buffer.length >= 2) {
      const fin = (buffer[0] & 0x80) !== 0;
      const opcode = buffer[0] & 0x0f;
      const masked = (buffer[1] & 0x80) !== 0;
      let length = buffer[1] & 0x7f;
      let at = 2;
      if (length === 126) {
        if (buffer.length < 4) return;
        length = buffer.readUInt16BE(2);
        at = 4;
      } else if (length === 127) {
        if (buffer.length < 10) return;
        length = Number(buffer.readBigUInt64BE(2));
        at = 10;
      }
      const maskAt = at;
      if (masked) at += 4;
      if (buffer.length < at + length) return;
      const payload = Buffer.from(buffer.subarray(at, at + length));
      if (masked) for (let i = 0; i < payload.length; i++) payload[i] ^= buffer[maskAt + (i & 3)];
      buffer = buffer.subarray(at + length);
      if (opcode === 8) { // the browser is closing: say goodbye back
        conn.close(1000);
        return;
      }
      if (opcode === 9) frame(10, payload);
      if (opcode >= 8) continue;
      parts.push(payload);
      if (!fin) continue;
      const text = Buffer.concat(parts).toString('utf8');
      parts = [];
      on.message(text);
    }
  });
  socket.on('close', finish);
  socket.on('error', () => socket.destroy());
  return { conn, on };
}

// The lobby (realtime/lobby.js does the same on Cloudflare): who's here and the casino's big wins. The pretend
// bank tells it about wins with win(list).
export function localLobby({ every = COUNT_EVERY } = {}) {
  const conns = new Map(); // conn -> area
  let wins = [];
  let timer = null;
  const now = () => counts([...conns.values()]);
  const sendAll = (msg) => { for (const conn of conns.keys()) conn.send(JSON.stringify(msg)); };
  const soon = () => {
    if (timer) return;
    timer = setTimeout(() => {
      timer = null;
      sendAll(now());
    }, every);
    timer.unref?.();
  };
  return {
    join(conn, area) {
      conns.set(conn, area === 'casino' ? 'casino' : 'site');
      const { here, casino } = now();
      conn.send(JSON.stringify({ t: 'lobby', here, casino, wins }));
      soon();
    },
    leave(conn) {
      if (conns.delete(conn)) soon();
    },
    receive(conn, text) {
      if (text === '{"t":"ping"}') conn.send('{"t":"pong"}');
      else conn.close(1008, 'The lobby only listens.');
    },
    win(list) {
      if (!list.length) return;
      wins = addWins(wins, list);
      sendAll({ t: 'win', wins: list.slice().sort((a, b) => a.at - b.at) });
    },
    get wins() { return wins; },
  };
}

// Sends room and table connections on `server` to local ones. Tickets are checked with `secret`; bets go to `bank`.
export function attachRooms(server, secret, bank, lobby = localLobby()) {
  const rooms = new Map(); // "<kind>/<code>" -> { room, timer, every }

  function run(entry, key, fn) {
    const result = fn();
    schedule(entry, key);
    if (result && typeof result.then === 'function') result.then(() => schedule(entry, key), (error) => console.error(error));
  }

  function schedule(entry, key) {
    const every = entry.room.tickEvery();
    if (every !== entry.every) {
      clearInterval(entry.timer);
      entry.every = every;
      entry.timer = every ? setInterval(() => run(entry, key, () => entry.room.tick()), every) : null;
    }
    if (!every && !entry.room.people.length && rooms.get(key) === entry) rooms.delete(key);
  }

  server.on('upgrade', async (req, socket) => {
    const url = new URL(req.url, 'http://localhost');
    if (url.pathname === `${LOCAL_ROOMS_PATH}/lobby`) {
      const ws = accept(req, socket);
      if (!ws) return;
      const outdated = lobbyVersionProblem(url.searchParams.get('v'));
      if (outdated) {
        ws.conn.send(JSON.stringify({ t: 'error', message: outdated }));
        ws.conn.close(CLOSE.version, 'Outdated');
        return;
      }
      ws.on.message = (text) => lobby.receive(ws.conn, text);
      ws.on.close = () => lobby.leave(ws.conn);
      lobby.join(ws.conn, url.searchParams.get('at'));
      return;
    }
    const [, kind, code] = url.pathname.match(new RegExp(`^${LOCAL_ROOMS_PATH}/(room|table|craps|poker)/([A-Z]{4})$`)) || [];
    if (!kind || !ROOM_CODE.test(code)) {
      socket.end('HTTP/1.1 404 Not Found\r\n\r\n');
      return;
    }
    const user = await verifyTicket(url.searchParams.get('ticket'), secret);
    const ws = accept(req, socket);
    if (!ws) return;
    const outdated = KINDS[kind].version(url.searchParams.get('v'));
    if (outdated) {
      ws.conn.send(JSON.stringify({ t: 'error', message: outdated }));
      ws.conn.close(CLOSE.version, 'Outdated');
      return;
    }
    if (!user) {
      ws.conn.send(JSON.stringify({ t: 'error', message: 'Couldn’t check who you are. Try again.' }));
      ws.conn.close(CLOSE.ticket, 'Bad ticket');
      return;
    }
    const key = `${kind}/${code}`;
    if (!rooms.has(key)) rooms.set(key, { room: KINDS[kind].open(code, bank), timer: null, every: 0 });
    const entry = rooms.get(key);
    ws.on.message = (text) => run(entry, key, () => entry.room.receive(ws.conn, text));
    ws.on.close = () => run(entry, key, () => entry.room.leave(ws.conn));
    run(entry, key, () => entry.room.join(ws.conn, user, { make: url.searchParams.get('make') === '1' }));
  });
}
