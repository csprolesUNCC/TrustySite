// Trusty Poker's computer players. Pure JS, no DOM, so the site's API (utils/solo-poker-game.js), the online tables
// (realtime/poker-table.js) and the tests all run the same bots.
//
// How one decides: it works out what everyone still in could be holding from what they did this hand (rangesOf():
// a raise means a good hand, a call a middling one, a shove whatever this player usually shoves), and from how
// they've been playing (the counts in seat.read, kept by tally() in scripts/casino/poker.js as each hand ends: someone
// who shoves every hand soon gets called by any decent one, and someone who only bets the nuts gets folds). Then it
// deals the rest of the hand out a few hundred times against those hands and compares its chance of winning with
// the pot odds. Before the flop most of that is a ranking of the starting hands (ORDER) and how wide to play them.
// Its bets are the same sizes whether it has it or not, and a little randomness keeps it from being an open book.
//
// It never looks at anyone else's cards or the deck: only its own cards, the board and what was done
// (tests/poker.test.js checks). They're no solver: a good player can still beat them, but no simple trick should
// (always shoving, always betting; the tests play those against them).
import { RANKS, cardInt, scoreInts, legal, potOf, replay } from './poker.js';

// loose: how many hands it plays, next to a sensible amount; aggro: how often it bets and raises a good one; bluff:
// how often it bets with nothing; sticky: how much worse than the pot odds it still calls; limp: how often it just
// calls the blind with a hand it could have raised or nearly could.
export const STYLES = {
  rock: { loose: 0.8, aggro: 0.65, bluff: 0.14, sticky: -0.01, limp: 0.05 },
  shark: { loose: 1, aggro: 0.8, bluff: 0.24, sticky: 0, limp: 0 },
  maniac: { loose: 1.25, aggro: 0.9, bluff: 0.34, sticky: 0.01, limp: 0.05 },
  station: { loose: 1.1, aggro: 0.55, bluff: 0.12, sticky: 0.03, limp: 0.5 },
};

// Who sits in the empty seats, with their style. Trusty plays too, as a shark.
export const ROSTER = [
  { name: 'Trusty', style: 'shark' },
  { name: 'Clover', style: 'rock' },
  { name: 'Buckshot', style: 'maniac' },
  { name: 'Old Gus', style: 'station' },
  { name: 'Daisy', style: 'shark' },
  { name: 'Pickles', style: 'maniac' },
  { name: 'Juniper', style: 'rock' },
  { name: 'Biscuit', style: 'station' },
  { name: 'Maverick', style: 'shark' },
];

// A bot for an empty seat: the first on the roster (from a random start) not already at the table.
export function pickBot(table, random = Math.random) {
  const taken = new Set(table.seats.filter(Boolean).map((s) => s.name.toLowerCase()));
  const start = Math.floor(random() * ROSTER.length);
  for (let k = 0; k < ROSTER.length; k++) {
    const b = ROSTER[(start + k) % ROSTER.length];
    if (!taken.has(b.name.toLowerCase())) return { id: `bot:${b.name}`, name: b.name, bot: b.style };
  }
  return null;
}

// Every starting hand, best first (by its chance of winning against one and against three random hands).
const ORDER = (
  'AA KK QQ JJ TT 99 AKs 88 AQs AJs AKo KQs ATs AQo 77 KJs AJo KTs KQo A9s ATo QJs A8s 66 KJo QTs A7s K9s KTo ' +
  'JTs A5s QJo A6s A9o A4s A8o Q9s K8s A3s 55 QTo J9s K7s K9o A7o JTo A2s Q8s T9s A5o K6s A6o K5s Q9o A4o J8s ' +
  '44 Q7s K4s K8o A3o T8s K7o J9o K3s Q6s 98s A2o K2s Q8o J7s T9o Q5s K6o T7s K5o J8o Q4s 33 97s Q3s J6s Q7o ' +
  'K4o 87s T8o J5s Q2s T6s Q6o 98o K3o J7o 96s J4s K2o 22 Q5o T7o J3s 86s Q4o 76s T5s J2s 97o T4s Q3o 95s 87o ' +
  '85s J6o J5o T3s 65s 75s T6o T2s Q2o 94s 96o J4o 54s J3o 86o 84s 93s 64s 74s 76o T5o J2o 92s T4o 95o 83s 85o ' +
  '53s T3o 63s 75o 73s 65o 43s 82s T2o 94o 52s 72s 84o 62s 93o 54o 64o 74o 42s 92o 32s 53o 83o 73o 63o 43o 82o ' +
  '52o 72o 62o 42o 32o'
).split(' ');

// Every pair of cards, as card numbers (cardInt): A[c] and B[c], and how far down ORDER it is: TOP[c] is the share
// of all hands dealt that are better, so 0 for Aces and nearly 1 for 3-2.
const COMBOS = 1326;
const A = new Uint8Array(COMBOS);
const B = new Uint8Array(COMBOS);
const TOP = new Float64Array(COMBOS);
const handKey = (a, b) => {
  const [hi, lo] = a >> 2 >= b >> 2 ? [a, b] : [b, a];
  return RANKS[hi >> 2] + RANKS[lo >> 2] + (hi >> 2 === lo >> 2 ? '' : (hi & 3) === (lo & 3) ? 's' : 'o');
};
const TOP_OF = {};
{
  let better = 0;
  for (const k of ORDER) {
    TOP_OF[k] = better / COMBOS;
    better += k.length === 2 ? 6 : k[2] === 's' ? 4 : 12;
  }
  let c = 0;
  for (let a = 0; a < 52; a++) {
    for (let b = a + 1; b < 52; b++) {
      A[c] = a;
      B[c] = b;
      TOP[c++] = TOP_OF[handKey(a, b)];
    }
  }
}

// The share of starting hands better than these two cards.
export const topShare = (cards) => TOP_OF[handKey(cardInt(cards[0]), cardInt(cards[1]))];

const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));

/* ---------- What the others could have ---------- */

// How often a player does something: what they've done so far (seat.read), leaning on `usual` until there's enough
// of it to go by. `slow` is how many hands' worth `usual` counts for.
function habit(seat, did, could, usual, slow) {
  const r = seat && seat.read;
  return r ? ((r[did] || 0) + usual * slow) / ((r[could] || 0) + slow) : usual;
}

// Every combo that's possible on this board, worst first: by how many of the others it beats, with some credit for
// draws.
function strengths(board) {
  const used = new Uint8Array(52);
  for (const c of board) used[c] = 1;
  const n = board.length;
  const hand = [...board, 0, 0];
  const suits = [0, 0, 0, 0];
  let ranks = 0;
  for (const c of board) {
    suits[c & 3]++;
    ranks |= 1 << (c >> 2);
  }
  // Each hand's score with its combo tacked on the end, so sorting is one quick numeric sort.
  const list = new Float64Array(COMBOS);
  let len = 0;
  for (let c = 0; c < COMBOS; c++) {
    if (used[A[c]] || used[B[c]]) continue;
    hand[n] = A[c];
    hand[n + 1] = B[c];
    list[len++] = scoreInts(hand, n + 2) * 2048 + c;
  }
  const sorted = list.subarray(0, len).sort();
  const at = new Float64Array(COMBOS);
  const scoreAt = (k) => Math.floor(sorted[k] / 2048);
  for (let k = 0; k < len;) {
    let to = k + 1;
    while (to < len && scoreAt(to) === scoreAt(k)) to++;
    for (let m = k; m < to; m++) at[sorted[m] % 2048] = (k + to) / 2 / len;
    k = to;
  }
  if (n < 5) {
    for (let k = 0; k < len; k++) {
      const c = sorted[k] % 2048;
      const outs = drawOuts(suits, ranks, A[c], B[c]);
      if (outs) at[c] = Math.max(at[c], (outs >= 9 ? 0.78 : 0.68) - (n === 4 ? 0.1 : 0) + at[c] * 0.1);
      sorted[k] = Math.round(at[c] * 1e6) * 2048 + c;
    }
    sorted.sort();
  }
  return Uint16Array.from(sorted, (x) => x % 2048);
}

// How many cards finish a flush (9) or a straight open at both ends (8) for these two on a board with those suits and ranks.
function drawOuts(suits, ranks, a, b) {
  const sa = suits[a & 3] + 1 + ((a & 3) === (b & 3) ? 1 : 0);
  const sb = suits[b & 3] + 1 + ((a & 3) === (b & 3) ? 1 : 0);
  if (sa === 4 || sb === 4) return 9;
  const mask = ranks | (1 << (a >> 2)) | (1 << (b >> 2));
  for (let r = 0; r <= 8; r++) {
    const four = 15 << r;
    if ((mask & four) === four && (ranks & four) !== four && r + 4 <= 12) return 8;
  }
  return 0;
}

// The chance that a bet of `s` times the pot is a bluff, for a player who balances them (a little under, as most do).
const bluffs = (s) => (0.85 * s) / (1 + 2 * s);

// Someone bet with a hand they'd bet `often` (0 to 1) of the time: mostly their best ones, plus some bluffs.
function sawBet(w, order, often, s) {
  const best = often * (1 - bluffs(s));
  const rest = clamp((often * bluffs(s)) / Math.max(0.01, 1 - best), 0.01, 1);
  reweigh(w, order, (from) => (from >= 1 - best ? 1 : rest));
}

// Multiplies each hand's weight by f(how far up this player's own hands it is, 0 to 1).
function reweigh(w, order, f) {
  let total = 0;
  for (const c of order) total += w[c];
  if (total <= 0) return;
  let sum = 0;
  for (const c of order) {
    const was = w[c];
    w[c] = was * f((sum + was / 2) / total);
    sum += was;
  }
}

// How wide a player shoves before the flop when we know nothing about them: wider the fewer big blinds it's for.
const usualShove = (bbs, players) => clamp((players === 2 ? 1.6 : 1) * (2.6 / Math.max(5, bbs) + 0.05), 0.08, 0.6);

// How often a player opens with a raise when `behind` players are still to act after them. `players` is how many
// were dealt in.
const OPENS = [0.5, 0.48, 0.42, 0.28, 0.21, 0.17];
const usualOpen = (behind, players) => (players === 2 ? 0.75 : OPENS[clamp(behind, 0, 5)]);

// What everyone else still in could be holding, from the hand's log. w: for each seat a weight for every combo, or
// null for seats that are out; width: the share of hands whoever raised last before the flop would do that with;
// raises: how many there have been this street.
function rangesOf(table, i) {
  const h = table.hand;
  const mine = h.p[i].cards.map(cardInt);
  const seen = new Uint8Array(52);
  for (const c of [...mine, ...h.board.map(cardInt)]) seen[c] = 1;
  const players = h.p.filter(Boolean).length;
  const w = h.p.map((p, j) => {
    if (!p || p.folded || j === i) return null;
    const all = new Float64Array(COMBOS);
    for (let c = 0; c < COMBOS; c++) all[c] = seen[A[c]] || seen[B[c]] ? 0 : 1;
    return all;
  });
  const starts = h.p.map((p, j) => (p ? table.seats[j].stack + p.total : 0));
  const gone = new Set();
  const acted = new Set();
  const board = [];
  let order = null;
  let raises = 0;
  let width = 1;
  let shoved = false;
  replay(table, starts, (j, a) => {
    const seat = table.seats[j];
    const r = w[j];
    if (r && !a.pre && !order) order = strengths(board);
    if (a.do === 'fold') gone.add(j);
    else if (a.do === 'check') {
      if (r && a.pre) for (let c = 0; c < COMBOS; c++) r[c] *= TOP[c] < 0.12 ? 0.3 : 1; // they'd have raised those
      else if (r) {
        const often = habit(seat, 'bet', 'betable', 0.42, 10);
        reweigh(r, order, (at) => (at > 1 - often * 0.7 ? 0.5 : 1));
      }
    } else if (a.do === 'call') {
      if (r && a.pre) {
        const wide = a.raises === 0 ? 0.6 : (shoved ? 0.6 : 0.85) * clamp(width, 0.12, 0.7);
        const strong = a.raises === 0 ? 0.1 : shoved ? 0 : width * 0.2; // and those they'd have raised
        for (let c = 0; c < COMBOS; c++) r[c] *= TOP[c] < strong ? 0.35 : TOP[c] < wide ? 1 : TOP[c] < wide * 1.6 ? 0.3 : 0.04;
      } else if (r) {
        const folds = habit(seat, 'folded', 'faced', 0.42, 10) * clamp(a.size / 0.4, 0.5, 1.5);
        reweigh(r, order, (at) => (at < folds ? 0.12 : at > 0.92 ? 0.6 : 1));
      }
    } else { // a bet or a raise
      if (a.pre) {
        const behind = h.p.filter((p, k) => p && k !== j && !gone.has(k) && !acted.has(k)).length;
        if (a.big) width = habit(seat, 'shoved', 'shovable', usualShove(Math.min(a.bbs, starts[i] / table.bb), players), 5);
        else if (a.raises === 0) width = habit(seat, 'raised', 'raisable', usualOpen(behind, players), 10);
        else width = habit(seat, 'reraised', 'reraisable', clamp(width * 0.25, 0.05, 0.2), 8);
        if (r) for (let c = 0; c < COMBOS; c++) r[c] *= TOP[c] < width ? 1 : TOP[c] < width * 1.5 ? 0.35 : 0.03 + width * 0.1;
        shoved = a.big;
      } else if (r) {
        const often = a.big ? habit(seat, 'jammed', 'jammable', clamp(0.36 / a.size, 0.1, 0.3), 6)
          : a.raises === 0 ? habit(seat, 'bet', 'betable', 0.42, 10)
            : habit(seat, 'upped', 'faced', 0.11, 10);
        sawBet(r, order, clamp(often, 0.03, 0.97), Math.min(a.size, 2));
      }
      raises = a.raises + 1;
    }
    acted.add(j);
  }, (cards) => {
    board.push(...cards.map(cardInt));
    order = null;
    raises = 0;
    acted.clear();
  });
  return { w, width, raises };
}

/* ---------- Chances ---------- */

// The chance these hole cards win at showdown, with `board` so far, from `runs` random deals of the rest (ties count
// as shared). `opponents` is how many random hands they're up against, or a list with each one's weights
// (rangesOf()).
export function equity(cards, board, opponents, random = Math.random, runs = 300) {
  const mine = cards.map(cardInt);
  const known = board.map(cardInt);
  const ranges = typeof opponents === 'number' ? Array(opponents).fill(null) : opponents;
  const base = new Uint8Array(52);
  for (const c of [...mine, ...known]) base[c] = 1;
  const hand = [...known, ...Array(7 - known.length).fill(0)];
  if (known.length === 5 && ranges.length === 1) return exact(mine, hand, base, ranges[0]);
  // Running totals, to pick a hand by its weight.
  const sums = ranges.map((w) => {
    const s = new Float64Array(COMBOS);
    let sum = 0;
    for (let c = 0; c < COMBOS; c++) {
      if (!base[A[c]] && !base[B[c]]) sum += w ? w[c] : 1;
      s[c] = sum;
    }
    return s;
  });
  const used = new Uint8Array(52);
  const picks = new Array(ranges.length);
  let total = 0;
  for (let run = 0; run < runs; run++) {
    used.set(base);
    for (let o = 0; o < sums.length; o++) {
      const s = sums[o];
      let c = 0;
      for (let k = 0; k < 40; k++) {
        const at = random() * s[COMBOS - 1];
        let lo = 0;
        let hi = COMBOS - 1;
        while (lo < hi) {
          const mid = (lo + hi) >> 1;
          if (s[mid] > at) hi = mid;
          else lo = mid + 1;
        }
        c = lo;
        if (!used[A[c]] && !used[B[c]]) break;
      }
      picks[o] = c;
      used[A[c]] = 1;
      used[B[c]] = 1;
    }
    for (let k = known.length; k < 5; k++) {
      let c;
      do c = Math.floor(random() * 52); while (used[c]);
      used[c] = 1;
      hand[k] = c;
    }
    hand[5] = mine[0];
    hand[6] = mine[1];
    const me = scoreInts(hand, 7);
    let ties = 0;
    let lost = false;
    for (let o = 0; o < picks.length && !lost; o++) {
      hand[5] = A[picks[o]];
      hand[6] = B[picks[o]];
      const s = scoreInts(hand, 7);
      if (s > me) lost = true;
      else if (s === me) ties++;
    }
    if (!lost) total += 1 / (ties + 1);
  }
  return total / runs;
}

// On the river against one player there's nothing left to deal: go through every hand they could have.
function exact(mine, hand, base, w) {
  hand[5] = mine[0];
  hand[6] = mine[1];
  const me = scoreInts(hand, 7);
  let won = 0;
  let all = 0;
  for (let c = 0; c < COMBOS; c++) {
    if (base[A[c]] || base[B[c]]) continue;
    const n = w ? w[c] : 1;
    if (!n) continue;
    hand[5] = A[c];
    hand[6] = B[c];
    const s = scoreInts(hand, 7);
    all += n;
    if (me > s) won += n;
    else if (me === s) won += n / 2;
  }
  return all ? won / all : 0.5;
}

/* ---------- Deciding ---------- */

// A raise to `to`, kept inside what's allowed (and all in once it's most of what anyone could call anyway).
function raiseTo(table, i, can, to) {
  const h = table.hand;
  const most = Math.max(...h.p.map((p, j) => (p && j !== i && !p.folded ? p.bet + table.seats[j].stack : 0)));
  let n = Math.max(can.raise.min, Math.min(can.raise.max, Math.round(to / table.sb) * table.sb));
  if (n > Math.min(most, can.raise.max) * 0.6) n = can.raise.max;
  return { do: 'raise', to: n };
}

// A bet or raise of about `fraction` of the pot on top of calling.
const raiseBy = (table, i, can, fraction) => raiseTo(table, i, can, table.hand.currentBet + (potOf(table.hand) + can.call) * fraction);

const jam = (can) => (can.raise ? { do: 'raise', to: can.raise.max } : { do: 'call' });

// What the bot in seat `i` does now. Always something legal.
export function decide(table, i, random = Math.random) {
  const can = legal(table, i);
  if (!can) return null;
  const style = STYLES[table.seats[i].bot] || STYLES.shark;
  return table.hand.street === 'preflop' ? preflop(table, i, can, style, random) : postflop(table, i, can, style, random);
}

function preflop(table, i, can, style, random) {
  const h = table.hand;
  const me = h.p[i];
  const bb = table.bb;
  const stack = table.seats[i].stack;
  const owe = can.call;
  const pot = potOf(h);
  const passive = can.check ? { do: 'check' } : { do: 'fold' };
  const others = h.p.map((p, j) => (p && j !== i && !p.folded ? j : -1)).filter((j) => j >= 0);
  const behind = others.filter((j) => !h.p[j].acted && !h.p[j].allIn).length;
  const players = h.p.filter(Boolean).length;
  const top = topShare(me.cards);
  const roll = random();
  // The most big blinds that can go in, between this bot and whoever has most of the others.
  const deep = Math.min(me.bet + stack, Math.max(...others.map((j) => h.p[j].bet + table.seats[j].stack))) / bb;

  if (h.currentBet <= bb) {
    // Nobody has raised: open, limp or let it go.
    const limpers = others.filter((j) => h.p[j].acted).length;
    const wide = usualOpen(behind, players) * style.loose * 0.75 ** limpers;
    const open = can.check ? 0.16 * style.loose : wide;
    if (deep <= 12) return can.raise && top < open * clamp(1.15 - deep * 0.025, 0.85, 1) ? jam(can) : passive;
    if (can.raise && top < open && roll >= style.limp) return raiseTo(table, i, can, bb * (2.3 + random() * 0.7 + limpers));
    if (can.check) return passive;
    return top < wide * (style.limp ? 1.5 : 1) || (owe < bb && top < 0.6 && players > 2) ? { do: 'call' } : passive;
  }

  const seen = rangesOf(table, i);
  // For most of the stack (someone shoved, or close to it), it's down to the chance of winning and the pot odds.
  if (owe >= stack * 0.35 || !can.raise || owe + me.bet >= deep * bb * 0.6) {
    const inIt = others.filter((j) => h.p[j].acted || h.p[j].allIn);
    const win = equity(me.cards, [], inIt.map((j) => seen.w[j]), random, 400);
    const need = owe / (pot + owe) + 0.012 + 0.015 * behind - style.sticky;
    if (win < need) return passive;
    return can.raise && (behind || owe < stack * 0.8) && win > need + 0.03 ? jam(can) : { do: 'call' };
  }

  // Someone raised a normal amount: play a share of the hands they'd raise, fewer the worse the price and the more
  // players still to come.
  const odds = owe / (pot + owe);
  let wide = seen.width * clamp(1.5 - odds * 1.9, 0.3, 1.1) * (can.raise && me.bet >= bb ? 1.1 : 0.85);
  wide *= Math.max(0.55, 1 - 0.12 * behind) * (seen.raises > 1 ? 1.1 : 1);
  wide = clamp(wide * (1 + (style.loose - 1) * 0.6) + style.sticky, 0.03, 0.85);
  const best = Math.max(0.025, wide * (seen.raises > 1 ? 0.35 : 0.27));
  const more = seen.raises > 1 ? jam(can) : null;
  if (top < best && roll < 0.55 + style.aggro * 0.4) return more || raiseTo(table, i, can, h.currentBet * 3 + (pot - h.currentBet - me.bet) * 0.6);
  if (top < wide) return { do: 'call' };
  if (seen.raises === 1 && top < wide * 1.5 && roll < style.bluff * 0.6) return raiseTo(table, i, can, h.currentBet * 3 + (pot - h.currentBet - me.bet) * 0.6);
  return passive;
}

function postflop(table, i, can, style, random) {
  const h = table.hand;
  const me = h.p[i];
  const stack = table.seats[i].stack;
  const owe = can.call;
  const pot = potOf(h);
  const river = h.street === 'river';
  const others = h.p.map((p, j) => (p && j !== i && !p.folded ? j : -1)).filter((j) => j >= 0);
  const n = others.length;
  const seen = rangesOf(table, i);
  const win = equity(me.cards, h.board, others.map((j) => seen.w[j]), random, 300);
  const roll = random();
  const [a, b] = me.cards.map(cardInt);
  const suits = [0, 0, 0, 0];
  let ranks = 0;
  for (const c of h.board.map(cardInt)) {
    suits[c & 3]++;
    ranks |= 1 << (c >> 2);
  }
  const draw = river ? 0 : drawOuts(suits, ranks, a, b);
  // The same sizes for good hands and bluffs, so the size says nothing.
  const size = [0.5, 0.66, 0.8][Math.floor(random() * 3)] + (river ? 0.1 : 0);
  // How likely they all are to fold to a bet, next to usual: bluff those who fold, not those who never do.
  const shy = others.reduce((x, j) => x * clamp(habit(table.seats[j], 'folded', 'faced', 0.42, 12) / 0.42, 0.15, 1.7), 1);
  const nerve = (style.bluff * shy) / n ** 1.5;
  const fair = 1 / (n + 1);

  if (owe === 0) {
    if (!can.raise) return { do: 'check' };
    const good = fair + (1 - fair) * (river ? 0.24 : 0.14);
    if (win > good) return roll < 0.35 + style.aggro * 0.55 ? raiseBy(table, i, can, size) : { do: 'check' };
    if (roll < (draw ? nerve * 2 : win < fair * 0.7 ? nerve * (river ? 1.3 : 1) : nerve * 0.4)) return raiseBy(table, i, can, size);
    return { do: 'check' };
  }

  const odds = owe / (pot + owe);
  const allIn = owe >= stack || !can.raise;
  const strong = fair + (1 - fair) * (river ? 0.56 : 0.44);
  if (!allIn && win > strong && roll < 0.2 + style.aggro * 0.6) return raiseBy(table, i, can, 0.8);
  // There's more to pay on later streets with a hand that isn't there yet, so it needs a little more than the odds.
  const need = odds * (allIn || river ? 1 : draw ? 0.92 : 1.06) + 0.01 - style.sticky;
  if (win >= need) return { do: 'call' };
  if (!allIn && roll < nerve * (draw ? 0.9 : 0.25) && owe < stack * 0.3) return raiseBy(table, i, can, 0.8);
  return { do: 'fold' };
}

// How long a bot seems to think, in ms (the online tables wait this long before it acts).
export const thinkTime = (random = Math.random) => 700 + Math.floor(random() * 1100);
