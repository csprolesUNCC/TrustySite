// The Item Shop (pages/shop.html): what can be bought with site clicks and what it costs. Pure, so the shop page,
// the profile page, the header (scripts/core/site.js), the API (utils/shop.js) and the pretend API share it.
//   theme      the site's colors, only for the player who has it on (html[data-site-theme] in styles/stylesheet.css)
//   font       the player's name in another font, everywhere their name shows up
//   color      their name in another ink, with an outline the theme picks so it never blends into the page
//   highlight  a highlight behind their name
// Each kind has a free item everyone owns (DEFAULTS). Prices go in five tiers (TIERS), the same for every kind; name
// items go higher at the top end because everyone sees them. Lowering a price later is friendlier than raising one.
// Buying takes the price off the player's clicks (the leaderboard total), so the shop takes clicks out of the game.
// Earned items (`price: 0` with a `needs`, isEarned()) aren't for sale at all: they're claimed for free once their
// goal is reached, so wearing one shows you actually did the thing.

import { RANKS } from './milestones.js';

export const KINDS = ['theme', 'font', 'color', 'highlight'];
export const KIND_NAMES = { theme: 'Website themes', font: 'Name fonts', color: 'Name colors', highlight: 'Name highlights' };

// Highest first. `at` is the lowest price in the tier.
export const TIERS = [
  { key: 'legendary', name: 'Legendary', at: 150000 },
  { key: 'epic', name: 'Epic', at: 50000 },
  { key: 'rare', name: 'Rare', at: 10000 },
  { key: 'common', name: 'Common', at: 2500 },
  { key: 'starter', name: 'Starter', at: 1 },
  { key: 'free', name: 'Free', at: 0 },
];
export const tierOf = (price) => TIERS.find((t) => price >= t.at);

// `swatch` is what the shop's card shows: a theme's page and accent colors, or a name item's look (the page draws a
// sample name with it). `dark` themes have light text on a dark page, with paper-colored cards on top.
export const ITEMS = [
  // Website themes (only you see them)
  { id: 'notebook', kind: 'theme', name: 'Notebook', price: 0, about: 'The classic: ruled notebook paper.', swatch: ['#fbf8f0', '#1f4fbf'] },
  { id: 'legal-pad', kind: 'theme', name: 'Legal Pad', price: 1000, about: 'Yellow legal paper with a red margin.', swatch: ['#fbf0b4', '#1f4fbf'] },
  { id: 'graph-paper', kind: 'theme', name: 'Graph Paper', price: 1000, about: 'A blue grid behind everything.', swatch: ['#f4f8fd', '#2a62c9'] },
  { id: 'kraft', kind: 'theme', name: 'Kraft Paper', price: 1000, about: 'A brown paper bag, written on in dark brown pen.', swatch: ['#dcbf94', '#5a3416'] },
  { id: 'chalkboard', kind: 'theme', name: 'Chalkboard', price: 2500, dark: true, about: 'Chalk on a green board, with the pages pinned on top. Easy on the eyes at night.', swatch: ['#28372f', '#f1efe6'] },
  { id: 'pasture', kind: 'theme', name: 'Pasture', price: 5000, about: 'Pale grass green with barn-red trim. Trusty’s home turf.', swatch: ['#e4f0cf', '#a3291f'] },
  { id: 'manila', kind: 'theme', name: 'Manila Folder', price: 5000, about: 'Tan folder stock with a tab on every page and a red CONFIDENTIAL stamp. Trusty’s secret files.', swatch: ['#e9d3a1', '#a8231e'] },
  { id: 'trusty-times', kind: 'theme', name: 'The Trusty Times', price: 7500, about: 'Grey newsprint and black serif headlines. Extra! Extra!', swatch: ['#ebeae3', '#161616'] },
  { id: 'blueprint', kind: 'theme', name: 'Blueprint', price: 10000, dark: true, about: 'White lines on blueprint blue, like Trusty’s plans for world domination.', swatch: ['#16407c', '#e9f2ff'] },
  { id: 'sunset', kind: 'theme', name: 'Sunset Sketchbook', price: 10000, about: 'Peach paper and plum ink, from a sketchbook left out at golden hour.', swatch: ['#fde2cf', '#8f2f62'] },
  { id: 'snow-day', kind: 'theme', name: 'Snow Day ❄️', price: 10000, about: 'White and ice blue, with snowflakes all down the margins. No school today.', swatch: ['#f2f8ff', '#2366a8'] },
  { id: 'rodeo', kind: 'theme', name: 'Rodeo', price: 10000, about: 'Faded denim and saddle tan, with stitched seams around the cards. Yeehaw.', swatch: ['#c9d7e8', '#8b4513'] },
  { id: 'tractor-crew', kind: 'theme', name: 'Da Tractor Crew', price: 15000, about: 'Tractor green and yellow with comic-panel borders, straight out of the comics.', swatch: ['#fff3b0', '#2b7a30'] },
  { id: 'hay-day', kind: 'theme', name: 'Hay Day', price: 25000, about: 'Straw and Slots-cabinet blue, from Trusty’s Hay Day.', swatch: ['#f6e3a3', '#2c45b0'] },
  { id: 'golden-horse', kind: 'theme', name: 'Golden Horse 金馬', price: 75000, about: 'Red and gold for the Year of the Horse.', swatch: ['#fff0cf', '#b3121e'] },
  { id: 'neon', kind: 'theme', name: 'Midnight Neon', price: 150000, dark: true, about: 'Pink and cyan neon on a midnight sky.', swatch: ['#100b22', '#4df3ff'] },
  { id: 'pegasus', kind: 'theme', name: 'Pegasus', price: 300000, about: 'Cloud white and sky blue, with wings drawn in the margin. Trusty, but higher. The shop’s most expensive theme.', swatch: ['#eef6ff', '#2463b0'] },

  // Name fonts. None of them downloads a new font: they're the site's own two, system fonts and Unicode letters.
  // Blackletter, Upside Down, Double-Struck and Bingo Balls are Unicode letters (LETTER_FONTS below); Wobbly and Ransom Note put
  // each letter in a box of its own (BY_LETTER).
  { id: 'standard', kind: 'font', name: 'Standard', price: 0, about: 'The site’s usual lettering.' },
  { id: 'scrawl', kind: 'font', name: 'Scrawl', price: 500, about: 'Quick handwriting in the margin.' },
  { id: 'typewriter', kind: 'font', name: 'Typewriter', price: 1000, about: 'Clack, clack, ding.' },
  { id: 'bubble', kind: 'font', name: 'Bubble Letters', price: 2500, about: 'Puffy outlined letters, like the back of a binder.' },
  { id: 'small-caps', kind: 'font', name: 'Small Caps', price: 2500, about: 'Dignified little capitals, like the credits of an old film.' },
  { id: 'crayon', kind: 'font', name: 'Crayon', price: 5000, about: 'Waxy and a bit smudged.' },
  { id: 'headline', kind: 'font', name: 'Headline', price: 5000, about: 'Bold condensed serif, for front-page news.' },
  { id: 'upside-down', kind: 'font', name: 'Upside Down', price: 7500, about: 'Your name, flipped on its head. Turn your phone around.' },
  { id: 'bingo', kind: 'font', name: 'Bingo Balls', price: 7500, about: 'Every letter in a ball of its own, fresh out of the bingo cage. B-4!' },
  { id: 'calligraphy', kind: 'font', name: 'Calligraphy', price: 15000, about: 'Fancy pen, fancy horse.' },
  { id: 'double-struck', kind: 'font', name: 'Double-Struck', price: 20000, about: 'Chalkboard math letters, every stroke drawn twice.' },
  { id: 'blackletter', kind: 'font', name: 'Blackletter', price: 50000, about: 'Ye olde horse.' },
  { id: 'wobbly', kind: 'font', name: 'Wobbly', price: 75000, about: 'Every letter jiggles a little, like Jell-O.' },
  { id: 'quill', kind: 'font', name: 'Quill', price: 150000, about: 'Your name writes itself in, a letter at a time.' },
  { id: 'ransom', kind: 'font', name: 'Ransom Note', price: 175000, about: 'Every letter cut out of a different magazine. We have your horse.' },

  // Name colors. Pale ones (`outline`) get a thin outline in the theme's own ink so they never blend into the page.
  { id: 'ink', kind: 'color', name: 'Black Ink', price: 0, about: 'The usual.' },
  { id: 'red', kind: 'color', name: 'Red Ink', price: 500, about: 'Like a teacher’s pen.' },
  { id: 'blue', kind: 'color', name: 'Blue Ink', price: 500, about: 'Ballpoint blue.' },
  { id: 'green', kind: 'color', name: 'Green Ink', price: 500, about: 'Fresh grass.' },
  { id: 'pencil', kind: 'color', name: 'Pencil Gray', price: 500, about: 'Plain graphite, sharpened this morning.' },
  { id: 'saddle', kind: 'color', name: 'Saddle Brown', price: 500, about: 'Worn leather brown.' },
  { id: 'purple-ink', kind: 'color', name: 'Purple Ink', price: 500, about: 'The gel pen everyone wanted to borrow.' },
  { id: 'hl-pink', kind: 'color', name: 'Highlighter Pink', price: 2500, outline: true, about: 'Hot pink, outlined so it pops.' },
  { id: 'hl-orange', kind: 'color', name: 'Highlighter Orange', price: 2500, outline: true, about: 'Traffic-cone orange.' },
  { id: 'hl-purple', kind: 'color', name: 'Highlighter Purple', price: 2500, outline: true, about: 'Grape soda purple.' },
  { id: 'glow-green', kind: 'color', name: 'Glow Green', price: 5000, outline: true, about: 'Glow-in-the-dark green, like the stars on a bedroom ceiling.' },
  { id: 'watermelon', kind: 'color', name: 'Watermelon', price: 7500, outline: true, about: 'Rind green fading into juicy pink. A summer snack.' },
  { id: 'two-tone', kind: 'color', name: 'Two-Tone Ink', price: 10000, about: 'The four-color pen, blue fading into red.' },
  { id: 'neapolitan', kind: 'color', name: 'Neapolitan', price: 10000, outline: true, about: 'Strawberry, vanilla and chocolate stripes, like the ice cream nobody eats the vanilla of.' },
  { id: 'sunset-ombre', kind: 'color', name: 'Sunset Ombré', price: 15000, outline: true, about: 'Peach fading into plum, like Sunset Sketchbook.' },
  { id: 'silver', kind: 'color', name: 'Silver', price: 25000, outline: true, about: 'Shiny metal letters.' },
  { id: 'holographic', kind: 'color', name: 'Holographic', price: 75000, outline: true, about: 'A trading-card shine, the colors shifting as you look.' },
  // Amber rather than bright gold, so it's never mistaken for the clicks board's #1 gold $.
  { id: 'gilded', kind: 'color', name: 'Gilded', price: 100000, outline: true, about: 'Old amber gold with a shine running through it.' },
  { id: 'fire', kind: 'color', name: 'Fire', price: 100000, about: 'Flickering orange and red. Your name is on fire.' },
  { id: 'galaxy', kind: 'color', name: 'Galaxy', price: 175000, about: 'Deep purple space with stars drifting through the letters.' },
  { id: 'rainbow', kind: 'color', name: 'Rainbow', price: 200000, about: 'Every marker in the pack, always moving.' },

  // Name highlights
  { id: 'none', kind: 'highlight', name: 'No Highlight', price: 0, about: 'Just your name.' },
  { id: 'yellow', kind: 'highlight', name: 'Yellow Highlighter', price: 1000, about: 'One swipe of the highlighter.' },
  { id: 'double-underline', kind: 'highlight', name: 'Double Underline', price: 1000, about: 'Two quick pen strokes under your name. Important!' },
  { id: 'pastel-pink', kind: 'highlight', name: 'Pastel Pink', price: 2500, about: 'A soft pink swipe.' },
  { id: 'pastel-blue', kind: 'highlight', name: 'Pastel Blue', price: 2500, about: 'A soft blue swipe.' },
  { id: 'pastel-green', kind: 'highlight', name: 'Pastel Green', price: 2500, about: 'A soft green swipe.' },
  { id: 'pastel-lavender', kind: 'highlight', name: 'Pastel Lavender', price: 2500, about: 'A soft lavender swipe.' },
  { id: 'sticky-note', kind: 'highlight', name: 'Sticky Note', price: 5000, about: 'Your name on a little yellow sticky note, stuck on a bit crooked.' },
  { id: 'carrot', kind: 'highlight', name: 'Carrot', price: 5000, about: 'A crunchy carrot after your name. Trusty would trade a lot for one.' },
  { id: 'scribble', kind: 'highlight', name: 'Marker Scribble', price: 7500, about: 'Scribbled in behind your name.' },
  { id: 'circled', kind: 'highlight', name: 'Circled in Red', price: 10000, about: 'A red-pen loop around your name. See me after class.' },
  { id: 'gold-star', kind: 'highlight', name: 'Gold Star Sticker', price: 15000, about: 'A teacher’s gold star after your name. Good job!' },
  { id: 'hay-bale', kind: 'highlight', name: 'Hay Bale', price: 20000, about: 'Strands of straw behind your name. Trusty’s favorite snack.' },
  { id: 'washi', kind: 'highlight', name: 'Washi Tape', price: 20000, about: 'A strip of striped tape.' },
  { id: 'glow', kind: 'highlight', name: 'Glow', price: 60000, about: 'A warm glow all around.' },
  { id: 'spotlight', kind: 'highlight', name: 'Spotlight', price: 100000, about: 'Your name on a little stage, with a spotlight sweeping across it.' },
  { id: 'firecrackers', kind: 'highlight', name: 'Firecrackers 爆竹', price: 150000, about: 'Red and gold, with firecrackers popping on both sides. Goes with Golden Horse.' },
  { id: 'sparkle', kind: 'highlight', name: 'Sparkle', price: 250000, about: 'Twinkling stars and a shimmer.' },
  { id: 'pegasus-wings', kind: 'highlight', name: 'Pegasus Wings', price: 400000, about: 'Little drawn wings on both sides of your name, flapping slowly. The shop’s most expensive item.' },

  // Earned items (isEarned()): free, claimed once the goal is reached, never sold and never a default. Only goals the
  // server can check from what it keeps (GOALS below): never browser-sent scores (Flappy, Trustis, Snake) or
  // anything HayPay could pass between accounts.
  { id: 'late-night-tv', kind: 'theme', name: 'Late Night TV', price: 0, dark: true, needs: { goal: 'tv', at: 5 * 3600 }, about: 'Green phosphor glow and faint scanlines, for when Trusty TV is the only thing on.', swatch: ['#06170c', '#5dff8f'] },
  { id: 'high-roller', kind: 'theme', name: 'High Roller', price: 0, dark: true, needs: { goal: 'casino', at: 50000 }, about: 'Casino-felt green with gold trim. The house knows your name.', swatch: ['#0d3b26', '#e6b94a'] },
  { id: 'channel-surfer', kind: 'theme', name: 'Channel Surfer', price: 0, needs: { goal: 'surfer', at: 600 }, about: 'Grey off-air paper with test-pattern color bars down both margins. Please stand by.', swatch: ['#ececea', '#1c3fae'] },
  { id: 'steady-hand', kind: 'font', name: 'Steady Hand', price: 0, needs: { goal: 'draw', at: 85 }, about: 'Neat drafting-table capitals, for someone who can really draw Trusty.' },
  { id: 'quest-log', kind: 'font', name: 'Quest Master', price: 0, needs: { goal: 'quests', at: 15 }, about: 'Storybook italics straight out of an adventurer’s quest log.' },
  { id: 'morning-routine', kind: 'color', name: 'Morning Routine', price: 0, needs: { goal: 'posts', at: 50 }, about: 'Sunrise orange fading into a cup of coffee, for the daily puzzle crowd.' },
  { id: 'gold-rush', kind: 'color', name: 'Gold Rush', price: 0, needs: { goal: 'golden', at: 25 }, about: 'Golden Trusty yellow with dark ore running through it. Strike it rich!' },
  { id: 'lucky-sevens', kind: 'color', name: 'Lucky Sevens', price: 0, needs: { goal: 'jackpot', at: 1 }, about: 'Cherry red slot-machine sevens, for the few who’ve hit the Grand Jackpot.' },
  { id: 'old-timer', kind: 'highlight', name: 'Old Timer', price: 0, needs: { goal: 'age', at: 365 }, about: 'A faded, coffee-stained page behind your name. You were here back when.' },
  { id: 'podium', kind: 'highlight', name: 'Podium Finish', price: 0, needs: { goal: 'podium', at: 1 }, about: 'A little trophy after your name, for a top 3 finish on a weekly leaderboard.' },
  { id: 'stallion-sash', kind: 'highlight', name: 'Stallion Sash', price: 0, needs: { goal: 'clicks', at: 5000 }, about: 'A blue prize-ribbon sash across your name, for reaching the Stallion rank.' },
  { id: 'laurels', kind: 'highlight', name: 'Triple Crown Laurels', price: 0, needs: { goal: 'clicks', at: 250000 }, about: 'Golden laurel branches on both sides of your name, for reaching the Triple Crown rank.' },
  { id: 'horseshoe', kind: 'highlight', name: 'Loyal Steed', price: 0, needs: { goal: 'streak', at: 30 }, about: 'A lucky horseshoe after your name, for showing up 30 days in a row.' },
  { id: 'word-horse', kind: 'highlight', name: 'Word Horse', price: 0, needs: { goal: 'trustle', at: 30 }, about: 'Green and yellow Trustle tiles behind your name.' },
  // Christmas 2026 (issue #164): for anyone who's on the site on Christmas Eve or Christmas Day (CHRISTMAS below).
  { id: 'candy-cane', kind: 'color', name: 'Candy Cane', price: 0, needs: { goal: 'christmas2026', at: 1 }, about: 'Red and white peppermint stripes, for being here on Christmas 2026.' },
  { id: 'santa-hat', kind: 'highlight', name: 'Santa Hat', price: 0, needs: { goal: 'christmas2026', at: 1 }, about: 'A little red Santa hat tipped onto your name, for being here on Christmas 2026. Ho ho ho!' },
];

export const DEFAULTS = { theme: 'notebook', font: 'standard', color: 'ink', highlight: 'none' };

// Earned items need `at` of a goal (`needs: { goal, at }`), which goalsOf() works out from the account's click_game
// document (plus a few the server looks up elsewhere, `extra`); once it's reached the item is claimed for free. (A
// paid item with `needs` would be for sale once it's reached, and utils/shop.js's buy() still checks that, but every
// item with `needs` is earned now: Late Night TV and High Roller used to be bought after their goal, and anyone who
// bought one then keeps it.) Most goals only ever go up, so an earned item stays earned; `clicks` can go down, but an
// item claimed is kept.
//   casino   clicks spent at the Casino: what every Blackjack, Craps, Slots, Poker, Roulette and Plinko bet lost, bet by bet (a bet
//            that paid back less than it cost counts the difference, and winning it back on another bet doesn't take
//            it off). The bank adds it up as it settles (`bank.lost.<game>` in utils/bank.js), from when that began.
//   tv       seconds of Trusty TV watched while it was paying clicks, every channel together (`tvSeconds.<channel>`,
//            api/clicks.js).
//   surfer   the fewest seconds watched on any one Trusty TV channel (TV_CHANNELS, the keys of CHANNELS in
//            scripts/media/tv-lineup.js; tests/shop.test.js checks they match).
//   clicks   the click total right now (the click ranks in scripts/rewards/milestones.js).
//   podium   weekly leaderboard prizes won (`weeklyPrizes`, utils/weekly.js; it keeps the last 20, plenty for this).
//   streak   the longest daily bonus streak: `lifetime.streak` (api/clicks.js keeps the highest) or today's.
//   golden, quests, trustle, jackpot: lifetime counters on click_game (`lifetime: { golden, quests, trustle,
//            jackpots }`), counted from when they began: Golden Trusties caught (utils/golden.js), days all 3 Daily
//            Quests were done (utils/quests.js), Trustle games paid for (api/trustle-api.js) and Grand Jackpots won
//            (utils/bank.js). They're their own object since `golden` and `quests` are replaced whole every day.
//   christmas2026  1 once the account was logged in on Christmas Eve or Christmas Day 2026 (Eastern, CHRISTMAS):
//            `lifetime.christmas2026`, set by GET /api/clicks (api/clicks.js), which every page asks while logged in.
//            Once the days are over nobody new can reach it, so the items stay with whoever got them.
//   age, draw, posts (EXTRA_GOALS, looked up by utils/shop.js): days since the account was made, the best
//            current-grader Draw Trusty score (graded on the server, so it can't be made up) and Daily Games results
//            posted and not taken down.
export const CASINO_GAMES = ['blackjack', 'craps', 'slots', 'poker', 'roulette', 'plinko'];
export const TV_CHANNELS = ['trusty', 'snn', 'spongebob', 'regularshow'];
export const EXTRA_GOALS = ['age', 'draw', 'posts'];
// The days (Eastern, dayOf() in scripts/rewards/milestones.js) that count for the Christmas 2026 items, and the
// lifetime counter they set.
export const CHRISTMAS = { goal: 'christmas2026', days: ['2026-12-24', '2026-12-25'] };
export const isChristmas = (day) => CHRISTMAS.days.includes(day);
const fmtN = (n) => new Intl.NumberFormat('en-US').format(n);
const plural = (n, one, many) => `${fmtN(n)} ${n === 1 ? one : many}`;
const rankAt = (n) => RANKS.filter((r) => n >= r.at).at(-1);
export const GOALS = {
  casino: { href: '/pages/casino.html', go: 'To the Casino', say: (n) => `${fmtN(n)} clicks spent at the Casino` },
  tv: { href: '/pages/tv.html', go: 'Watch Trusty TV', say: (n) => `${fmtN(Math.floor(n / 360) / 10)} ${n === 3600 ? 'hour' : 'hours'} of Trusty TV` },
  surfer: { href: '/pages/tv.html', go: 'Watch Trusty TV', say: (n) => `${plural(Math.floor(n / 60), 'minute', 'minutes')} on every Trusty TV channel` },
  clicks: { href: '/pages/leaderboard.html#rank-table', go: 'See the ranks', say: (n) => `${fmtN(n)} clicks${rankAt(n) && rankAt(n).at === n ? ` (the ${rankAt(n).name} rank)` : ''}` },
  podium: { href: '/pages/leaderboard.html#weekly', go: 'See this week’s boards', say: (n) => plural(n, 'weekly leaderboard prize', 'weekly leaderboard prizes') },
  streak: { href: '/', go: 'Click Trusty every day', say: (n) => `a ${fmtN(n)}-day daily bonus streak` },
  golden: { href: '/', go: 'Keep an eye out', say: (n) => plural(n, 'Golden Trusty caught', 'Golden Trusties caught') },
  quests: { href: '/pages/daily.html', go: 'Today’s quests', say: (n) => `all 3 Daily Quests done on ${plural(n, 'day', 'days')}` },
  trustle: { href: '/pages/games/trustle.html', go: 'Play Trustle', say: (n) => plural(n, 'Trustle game played', 'Trustle games played') },
  jackpot: { href: '/pages/games/slots.html', go: 'Try the Slots', say: (n) => plural(n, 'Grand Jackpot win', 'Grand Jackpot wins') },
  age: { href: null, go: null, say: (n) => (n === 365 ? 'a year on the site' : plural(n, 'day on the site', 'days on the site')) },
  draw: { href: '/pages/games/draw.html', go: 'Draw Trusty', say: (n) => `a Draw Trusty score of ${fmtN(Math.floor(n))}%` },
  posts: { href: '/pages/daily.html', go: 'To Daily Games', say: (n) => plural(n, 'Daily Games result posted', 'Daily Games results posted') },
  // Done or not, so the shop shows no progress bar for it (`once`).
  christmas2026: { href: null, go: null, once: true, say: () => 'logging in on Christmas Eve or Christmas Day 2026 (December 24 or 25, Eastern time)' },
};
const counted = (n) => (Number.isFinite(n) && n > 0 ? n : 0);

export function goalsOf(doc, extra = {}) {
  const lost = (doc && doc.bank && doc.bank.lost) || {};
  const watched = (doc && doc.tvSeconds && typeof doc.tvSeconds === 'object') ? doc.tvSeconds : {};
  const life = (doc && doc.lifetime && typeof doc.lifetime === 'object') ? doc.lifetime : {};
  const more = extra && typeof extra === 'object' ? extra : {};
  return {
    casino: CASINO_GAMES.reduce((sum, game) => sum + counted(lost[game]), 0),
    tv: Object.values(watched).reduce((sum, n) => sum + counted(n), 0),
    surfer: Math.min(...TV_CHANNELS.map((key) => counted(watched[key]))),
    clicks: counted(doc && doc.clicks),
    podium: Array.isArray(doc && doc.weeklyPrizes) ? doc.weeklyPrizes.length : 0,
    streak: Math.max(counted(life.streak), counted(doc && doc.daily && doc.daily.streak)),
    golden: counted(life.golden),
    quests: counted(life.quests),
    trustle: counted(life.trustle),
    jackpot: counted(life.jackpots),
    christmas2026: counted(life.christmas2026),
    age: counted(more.age),
    draw: counted(more.draw),
    posts: counted(more.posts),
  };
}

// Whether an account with these goals (goalsOf()) may buy (or, for an earned item, claim) the item.
export const unlocked = (item, goals) => !item.needs || counted(goals && goals[item.needs.goal]) >= item.needs.at;
export const needText = (item) => (item.needs ? `${isEarned(item) ? 'Free after' : 'Unlocks after'} ${GOALS[item.needs.goal].say(item.needs.at)}.` : '');

const BY_ID = new Map(ITEMS.map((item) => [item.id, item]));
export const itemById = (id) => (typeof id === 'string' && BY_ID.get(id)) || null;
export const itemsOf = (kind) => ITEMS.filter((item) => item.kind === kind);
// A kind's free default, which everyone owns. Earned items cost nothing either, but have to be claimed.
export const isFree = (item) => Boolean(item) && item.price === 0 && !item.needs;
export const isEarned = (item) => Boolean(item) && item.price === 0 && Boolean(item.needs);
export const isDarkTheme = (id) => Boolean(itemById(id) && itemById(id).kind === 'theme' && itemById(id).dark);

// The items an account bought (`shop.owned` on its click_game document), as a Set of real, paid item ids.
export function ownedSet(owned) {
  return new Set((Array.isArray(owned) ? owned : []).filter((id) => {
    const item = itemById(id);
    return item && !isFree(item);
  }));
}

// The earned items an account has claimed, in the shop's order (the trophy shelf on profiles).
export const earnedOf = (owned) => {
  const have = ownedSet(owned);
  return ITEMS.filter((item) => isEarned(item) && have.has(item.id)).map((item) => item.id);
};

export const owns = (owned, id) => {
  const item = itemById(id);
  return Boolean(item) && (isFree(item) || ownedSet(owned).has(id));
};

// What an account has on, from its `shop` ({ owned, equipped }): an item of each kind it owns, or the free one.
export function equippedOf(shop) {
  const owned = ownedSet(shop && shop.owned);
  const on = (shop && shop.equipped) || {};
  const out = {};
  for (const kind of KINDS) {
    const item = itemById(on[kind]);
    out[kind] = item && item.kind === kind && (isFree(item) || owned.has(item.id)) ? item.id : DEFAULTS[kind];
  }
  return out;
}

// The part everyone sees: how a name looks, leaving out the free defaults. null when it's all defaults.
export function nameStyleOf(shop) {
  const on = equippedOf(shop);
  const style = {};
  for (const kind of ['font', 'color', 'highlight']) if (on[kind] !== DEFAULTS[kind]) style[kind] = on[kind];
  return Object.keys(style).length ? style : null;
}

// A name style from anywhere (the API, localStorage), keeping only real items of the right kind, plus `founder: true`
// for a founding member's name (utils/founders.js), which gets the founder badge.
export function cleanStyle(style) {
  if (!style || typeof style !== 'object') return null;
  const out = {};
  for (const kind of ['font', 'color', 'highlight']) {
    const item = itemById(style[kind]);
    if (item && item.kind === kind && item.id !== DEFAULTS[kind]) out[kind] = item.id;
  }
  if (style.founder === true) out.founder = true;
  return Object.keys(out).length ? out : null;
}

// A request to the shop: { do: 'buy', id }, { do: 'claim', id } (an earned item) or { do: 'equip', id } (equipping
// a kind's free item takes the paid one off). null if it isn't one.
export function cleanOrder(body) {
  if (!body || typeof body !== 'object' || !['buy', 'claim', 'equip'].includes(body.do)) return null;
  const item = itemById(body.id);
  if (!item) return null;
  if (body.do === 'buy' && (isFree(item) || isEarned(item))) return null;
  if (body.do === 'claim' && !isEarned(item)) return null;
  return { do: body.do, item };
}

// Blackletter names are drawn in Unicode's bold Fraktur letters (𝕿𝖗𝖚𝖘𝖙𝖞), which every device has a font for.
// Only A–Z and a–z change; everything else stays as it is.
export function fraktur(text) {
  return Array.from(String(text), (ch) => {
    const code = ch.charCodeAt(0);
    if (code >= 65 && code <= 90) return String.fromCodePoint(0x1D56C + code - 65);
    if (code >= 97 && code <= 122) return String.fromCodePoint(0x1D586 + code - 97);
    return ch;
  }).join('');
}

// Double-Struck names are Unicode's double-struck math letters (𝕋𝕣𝕦𝕤𝕥𝕪) and digits. Seven capitals were in Unicode
// before the rest and sit elsewhere (ℂ ℍ ℕ ℙ ℚ ℝ ℤ).
const DOUBLE_CAPS = { C: 0x2102, H: 0x210D, N: 0x2115, P: 0x2119, Q: 0x211A, R: 0x211D, Z: 0x2124 };
export function doubleStruck(text) {
  return Array.from(String(text), (ch) => {
    const code = ch.charCodeAt(0);
    if (DOUBLE_CAPS[ch]) return String.fromCodePoint(DOUBLE_CAPS[ch]);
    if (code >= 65 && code <= 90) return String.fromCodePoint(0x1D538 + code - 65);
    if (code >= 97 && code <= 122) return String.fromCodePoint(0x1D552 + code - 97);
    if (code >= 48 && code <= 57) return String.fromCodePoint(0x1D7D8 + code - 48);
    return ch;
  }).join('');
}

// Upside Down names are written backwards in letters that look turned over (ʎʇsnɹ⊥), picked from ones nearly every
// device has a font for. Anything without one stays as it is.
const FLIPPED = {
  a: 'ɐ', b: 'q', c: 'ɔ', d: 'p', e: 'ǝ', f: 'ɟ', g: 'ƃ', h: 'ɥ', i: 'ᴉ', j: 'ɾ', k: 'ʞ', l: 'l', m: 'ɯ',
  n: 'u', o: 'o', p: 'd', q: 'b', r: 'ɹ', s: 's', t: 'ʇ', u: 'n', v: 'ʌ', w: 'ʍ', x: 'x', y: 'ʎ', z: 'z',
  A: '∀', B: 'ᗺ', C: 'Ɔ', D: 'ᗡ', E: 'Ǝ', F: 'Ⅎ', G: '⅁', H: 'H', I: 'I', J: 'ſ', K: 'ʞ', L: '˥', M: 'W',
  N: 'N', O: 'O', P: 'Ԁ', Q: 'Ό', R: 'ᴚ', S: 'S', T: '⊥', U: '∩', V: 'Λ', W: 'M', X: 'X', Y: '⅄', Z: 'Z',
  1: 'Ɩ', 2: 'ᄅ', 3: 'Ɛ', 4: 'ㄣ', 5: 'ϛ', 6: '9', 7: 'ㄥ', 8: '8', 9: '6', 0: '0',
  '.': '˙', ',': '\'', '\'': ',', '!': '¡', '?': '¿', '_': '‾', '(': ')', ')': '(', '[': ']', ']': '[',
  '{': '}', '}': '{', '<': '>', '>': '<', '&': '⅋',
};
export function upsideDown(text) {
  return Array.from(String(text), (ch) => FLIPPED[ch] ?? ch).reverse().join('');
}

// Bingo Balls names are Unicode's circled letters and digits (Ⓣⓡⓤⓢⓣⓨ), in nearly every device's fonts.
export function circled(text) {
  return Array.from(String(text), (ch) => {
    const code = ch.charCodeAt(0);
    if (code >= 65 && code <= 90) return String.fromCodePoint(0x24B6 + code - 65);
    if (code >= 97 && code <= 122) return String.fromCodePoint(0x24D0 + code - 97);
    if (code >= 49 && code <= 57) return String.fromCodePoint(0x2460 + code - 49);
    if (code === 48) return '\u24EA';
    return ch;
  }).join('');
}

// Fonts drawn in other Unicode letters, by font id. Screen readers would spell those out, so styleName() in
// scripts/core/site.js gives them the real name too.
export const LETTER_FONTS = { blackletter: fraktur, 'double-struck': doubleStruck, 'upside-down': upsideDown, bingo: circled };
// Fonts that style each letter on its own (each one in a span of its own, the real name for screen readers).
export const BY_LETTER = new Set(['wobbly', 'ransom']);
