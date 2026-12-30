import type { CommentaryLang } from './types';

export type CommentaryEventKind =
  | 'goal'
  | 'goal_header'
  | 'goal_long'
  | 'goal_pen'
  | 'pass'
  | 'through_pass'
  | 'cross_pass'
  | 'shot'
  | 'big_shot'
  | 'dribble_run'
  | 'attack_build'
  | 'prediction'
  | 'late_drama'
  | 'foul'
  | 'yellow'
  | 'red'
  | 'penalty_awarded'
  | 'advantage'
  | 'save'
  | 'tip_over'
  | 'post'
  | 'crossbar'
  | 'corner'
  | 'kickoff'
  | 'second_half'
  | 'halftime'
  | 'fulltime'
  | 'pen_saved'
  | 'pen_goal'
  | 'pen_miss'
  | 'feint'
  | 'steal';

export type CommentaryMood = 'goal' | 'hype' | 'fast' | 'dramatic' | 'warm';

export interface CommentaryContext {
  lang?: CommentaryLang;
  player?: string;
  receiver?: string;
  team?: string;
  opponent?: string;
  homeTeam?: string;
  awayTeam?: string;
  homeScore?: number;
  awayScore?: number;
  keeper?: string;
  mvp?: string;
  favoredTeam?: string;
  predictionReason?: 'score' | 'pressure' | 'late' | 'even';
  scoreState?: 'equalizer' | 'lead' | 'extend' | 'comeback';
}

export interface CommentaryBeat {
  text: string;
  rate: number;
  pitch: number;
  volume?: number;
  pauseMs?: number;
}

export interface CommentaryClipRef {
  text: string;
  mood: CommentaryMood;
  pauseAfterMs?: number;
  optional?: boolean;
}

export interface CommentarySpec {
  text: string;
  instantLead?: string;
  followUpText?: string;
  clipSeq: CommentaryClipRef[];
  beats: CommentaryBeat[];
  voiceStyle: string;
  priority: number;
  rate: number;
  pitch: number;
  cooldownMs: number;
  hype?: boolean;
}

export interface VoiceCandidate {
  name: string;
  lang: string;
}

export interface CommentaryPackProgress {
  done: number;
  total: number;
  percent: number;
  phase: string;
  cachedCount: number;
  quotaLimited?: boolean;
}

const SAMPLE_RATE = 24000;
const VAULT_DB_NAME = 'apex_tts_vault_v1';
const VAULT_STORE_NAME = 'clips';
const PACK_STYLE_VERSION = 'v5';

const FEMALE_VOICE_RE =
  /\b(female|woman|girl|zira|samantha|victoria|karen|moira|tessa|susan|hazel|libby|sonia|aria|jenny|ava|emma|allison|kate|serena|anna|fiona|amelia|ellen|nora|heera|kalpana|veena|raveena|tanya|linda|elena|monica|sofia|lucia|paloma|carmen|paulina|alice|milena|laura|sara|claire|chloe|zoey|natasha|michelle|nancy|maya|rachel|elizabeth|kimberly|jessica|hannah|grace|emily|ashley|stephanie|amanda|heather|megan|nicole|kathy|carol|diane|janet|pamela|ruth|shirley|brenda|debra|cynthia|angela|sharon|maria|rosa|patricia|sandra|margaret|dorothy|lisa|helen|betty|barbara)\b/i;

const EN_MALE_BOOST_RE =
  /\b(daniel|george|arthur|oliver|guy|ryan|christopher|eric|andrew|brian|steffan|david|mark|alex|fred|aaron|reed|rishi|gordon|lee|thomas|malcolm|liam|connor|sam|male|uk english male|us english male)\b/i;

const QUALITY_BOOST_RE = /\b(natural|neural|online|enhanced|premium|studio)\b/i;

const KEEP_SHORT_UPPER = new Set(['FC', 'AC', 'SC', 'AS', 'CF', 'PS', 'GK', 'TV', 'UK', 'US', 'Z']);

function titleWord(word: string): string {
  if (!word) return word;
  return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
}

/**
 * Normalizes commentary text so neither neural TTS nor browser speech engines
 * ever spell elongated or ALL-CAPS words letter-by-letter while keeping natural contractions.
 */
export function sanitizeForSpeech(raw: string, _lang: CommentaryLang = 'en'): string {
  if (!raw) return '';
  let s = raw
    .trim()
    .replace(/\bg+o{2,}a+l+\b/gi, 'Goal')
    .replace(/\bg+o{2,}l+\b/gi, 'Goal')
    .replace(/\bpenalty{2,}\b|\bpenaltys+\b/gi, 'penalty')
    .replace(/\bmvp\b/gi, 'player of the match');

  s = s.replace(/([a-zA-Z])\1{2,}/g, '$1');
  s = s.replace(/([a-zA-Z])\1+\b/g, (m, ch: string) => {
    const lower = m.toLowerCase();
    if (
      ch.toLowerCase() === 'l' ||
      ch.toLowerCase() === 's' ||
      ch.toLowerCase() === 'f' ||
      lower === 'see' ||
      lower === 'too' ||
      lower === 'bee' ||
      lower === 'ooo'
    ) {
      return m;
    }
    if (ch.toLowerCase() === 'a' || ch.toLowerCase() === 'i' || ch.toLowerCase() === 'u' || ch.toLowerCase() === 'o') {
      return ch;
    }
    return m;
  });

  let atSentenceStart = true;
  s = s.replace(/([A-Za-z]+(?:'[A-Za-z]+)?|\d+)|([.!?]+\s*|\s+|[,;:\u2014-]+\s*)/g, (tok, word?: string, sep?: string) => {
    if (sep) {
      if (/[.!?]/.test(sep)) atSentenceStart = true;
      return sep;
    }
    if (!word) return tok;
    if (/^\d+$/.test(word)) {
      atSentenceStart = false;
      return word;
    }
    const isAllCaps = word.length >= 2 && word === word.toUpperCase() && /[A-Z]/.test(word);
    let out = word;
    if (isAllCaps && !KEEP_SHORT_UPPER.has(word)) {
      out = atSentenceStart ? titleWord(word) : word.toLowerCase();
    } else if (atSentenceStart && /^[a-z]/.test(word)) {
      out = titleWord(word);
    }
    atSentenceStart = false;
    return out;
  });

  return s
    .replace(/!{2,}/g, '!')
    .replace(/\?{2,}/g, '?')
    .replace(/\.{4,}/g, '...')
    .replace(/\s+([,!?.])/g, '$1')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

export function pickMaleVoice<T extends VoiceCandidate>(
  voices: readonly T[],
  _lang: CommentaryLang = 'en',
): { voice: T | null; needsBaritoneDrop: boolean } {
  if (!voices.length) return { voice: null, needsBaritoneDrop: true };

  let bestVoice: T | null = null;
  let bestScore = -1e9;
  let bestIsFemale = false;

  for (let i = 0; i < voices.length; i++) {
    const v = voices[i];
    const name = v.name || '';
    const vLang = v.lang || '';
    const isFemale = FEMALE_VOICE_RE.test(name);
    const matchesTarget = /^en(-|$)/i.test(vLang);
    const isEnGb = /^en-GB/i.test(vLang);
    const isEnUs = /^en-US/i.test(vLang);
    const isMaleNamed = EN_MALE_BOOST_RE.test(name);
    const isNatural = QUALITY_BOOST_RE.test(name);

    let score = 0;
    if (matchesTarget) score += 120;
    if (isEnGb) score += 38;
    else if (isEnUs) score += 26;
    if (isMaleNamed) score += 95;
    if (isFemale) score -= 75;
    if (isNatural) score += 28;
    if (/google/i.test(name) && !isFemale) score += 10;
    if (!matchesTarget) score -= 220;

    if (score > bestScore) {
      bestScore = score;
      bestVoice = v;
      bestIsFemale = isFemale;
    }
  }

  return {
    voice: bestVoice,
    needsBaritoneDrop: bestIsFemale || !EN_MALE_BOOST_RE.test(bestVoice?.name || ''),
  };
}

function pick<T>(arr: readonly T[], seed: number): T {
  const idx = Math.abs(Math.floor(seed)) % arr.length;
  return arr[idx];
}

function cleanName(name?: string): string {
  const t = (name || '').trim();
  return t.length > 0 ? t : '';
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function resolveOpponentName(fav: string, ht: string, at: string, explicitOpp?: string): string {
  const o = cleanName(explicitOpp);
  if (o) return o;
  if (fav && fav === ht) return at;
  if (fav && fav === at) return ht;
  return at;
}

export function splitIntonationBeats(
  text: string,
  baseRate: number,
  basePitch: number,
  isHype = false,
  _lang: CommentaryLang = 'en',
): CommentaryBeat[] {
  const cleaned = sanitizeForSpeech(text, 'en');
  const rawParts = cleaned
    .split(/(?<=[!?.]{1,3})\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 0);

  if (rawParts.length === 0) {
    return [{ text: cleaned, rate: baseRate, pitch: basePitch, volume: 1, pauseMs: 0 }];
  }

  return rawParts.map((part, idx) => {
    const isLast = idx === rawParts.length - 1;
    const isGoalWord = /\bgoal!/i.test(part);
    const isBang = /!$/.test(part);
    const isQuestion = /\?$/.test(part);
    const isEllipsis = /\.{3}$/.test(part);

    let rate = baseRate;
    let pitch = basePitch;
    let volume = 1;
    let pauseMs = 35;

    if (isGoalWord || (isHype && idx === 0 && isBang)) {
      rate = baseRate - 0.02;
      pitch = basePitch + 0.09;
      volume = 1;
      pauseMs = 55;
    } else if (isQuestion) {
      rate = baseRate - 0.02;
      pitch = basePitch + 0.06;
      volume = 0.98;
      pauseMs = 95;
    } else if (isBang) {
      rate = baseRate + (isHype ? 0.04 : 0.02);
      pitch = basePitch + (isHype ? 0.06 : 0.04);
      volume = 1;
      pauseMs = 40;
    } else if (isEllipsis) {
      rate = baseRate - 0.03;
      pitch = basePitch - 0.02;
      volume = 0.96;
      pauseMs = 85;
    } else {
      rate = baseRate;
      pitch = basePitch - (idx === 0 && rawParts.length > 1 ? 0.01 : 0);
      volume = 0.97;
      pauseMs = 30;
    }

    if (isLast) pauseMs = 0;

    return {
      text: part,
      rate: clamp(rate, 0.9, 1.15),
      pitch: clamp(pitch, 0.88, 1.16),
      volume,
      pauseMs,
    };
  });
}

export function getVoiceStyle(_lang: CommentaryLang = 'en', mood: CommentaryMood = 'hype'): string {
  switch (mood) {
    case 'goal':
      return 'Authentic passionate male British football commentator bursting with raw human excitement, warm chest voice, real breathing, spontaneous stadium roar—never stiff or robotic, brief pause between separate calls';
    case 'hype':
      return 'Charismatic live male British football broadcaster, relaxed casual swagger, genuine chest resonance, organic rising inflection and real human breathing—never flat or robotic, brief pause between separate calls';
    case 'fast':
      return 'Lively real-time male British football commentator, effortless natural rhythm, crisp everyday conversational energy and subtle human breaths—never robotic, brief pause between separate calls';
    case 'dramatic':
      return 'Conversational charismatic male British football pundit talking naturally like a real matchday broadcast, warm chest voice, organic unscripted cadence—never robotic, brief pause between separate calls';
    case 'warm':
      return 'Warm authentic male British football commentator with real personality, smooth human phrasing and natural pauses—never robotic, brief pause between separate calls';
  }
}

function makeClip(
  text: string,
  mood: CommentaryMood,
  pauseAfterMs = 0,
  optional = false,
): CommentaryClipRef {
  return {
    text: sanitizeForSpeech(text, 'en'),
    mood,
    pauseAfterMs,
    optional,
  };
}

function makeSpec(
  text: string,
  priority: number,
  rate: number,
  pitch: number,
  cooldownMs: number,
  mood: CommentaryMood = 'fast',
  hype = false,
  clipSeq?: CommentaryClipRef[],
): CommentarySpec {
  const cleanText = sanitizeForSpeech(text, 'en');
  return {
    text: cleanText,
    clipSeq: clipSeq && clipSeq.length > 0 ? clipSeq : [makeClip(cleanText, mood)],
    beats: splitIntonationBeats(cleanText, rate, pitch, hype, 'en'),
    voiceStyle: getVoiceStyle('en', mood),
    priority,
    rate,
    pitch,
    cooldownMs,
    hype,
  };
}

function makeGoalSpec(
  instantLead: string,
  followUpParts: string[],
  clipSeq: CommentaryClipRef[],
  priority = 100,
  cooldownMs = 1500,
): CommentarySpec {
  const leadClean = sanitizeForSpeech(instantLead, 'en');
  const followClean = sanitizeForSpeech(followUpParts.filter(Boolean).join(' '), 'en');
  const fullText = [leadClean, followClean].filter(Boolean).join(' ');
  return {
    text: fullText,
    instantLead: leadClean,
    followUpText: followClean || undefined,
    clipSeq,
    beats: splitIntonationBeats(fullText, 1.02, 1.06, true, 'en'),
    voiceStyle: getVoiceStyle('en', 'goal'),
    priority,
    rate: 1.02,
    pitch: 1.06,
    cooldownMs,
    hype: true,
  };
}

/**
 * Rich, varied, mildly-slang everyday football broadcast phrases.
 * Every clip is pre-processed in the Loading Screen so in-match calls play seamlessly at 0ms.
 */
const PRELOAD_PHRASES = {
  goal: [
    'Goal!',
    'Oh, yes! Top bins, what a finish!',
    "Get in there! That's pure class right into the net!",
    'Boom! No keeper on earth is touching that one!',
    "Wait—it's in! Oh, that is filthy good!",
    'Bang! Towering header buried with real swagger!',
    'Oh my word, an absolute rocket from downtown!',
    'Ice in his veins! Buries the penalty cool as you like!',
    'The place is going crazy! What a moment right here!',
    'Unbelievable scenes! You could feel that one coming!',
    'Absolute screamer! The net nearly came off the frame!',
    'Golazo! Pure poetry in motion—take a bow, son!',
    'Clinical! Cold-blooded finishing right into the corner!',
    'What a thunderbolt! Straight past the outstretched glove!',
    'Scenes in the stadium! They have turned this game upside down!',
    'Sensational curl! Bent that one around the keeper like magic!',
  ],
  hype: [
    "Oh, he's let fly—what a vicious hit!",
    "Hold on, that's dangerous! Keeper better be ready!",
    'Cracking strike! Testing the gloves from out there!',
    'Oh, what vision! Slicing that defense wide open!',
    "Thread-the-needle pass—that's cheeky!",
    'Ooh, dirty footwork! Sent his marker straight to the shops!',
    "Filthy touch! Dancing past him like he wasn't even there!",
    'Watch out, real trouble brewing inside the box right now!',
    'Oh, what a save! Fingertips on it—kept his side alive!',
    'Are you kidding me? Unreal stop by the keeper!',
    'Clang! Off the upright—oh, inches away from magic!',
    'Off the crossbar! Man, the woodwork is still shaking!',
    'Penalty! Ref points straight to the spot—huge drama!',
    'Oh, straight red! Walking off early, no complaints there!',
    'Whipped right in! Nasty bend on that cross into the box!',
    'Big overlap—driving right down their throats now!',
    'Take a shot, lad! The goal is opening wide open!',
    'Lightning counterattack! They are flying down the pitch!',
    'Oh, silky nutmeg! That man has a family!',
    'Acrobatic brilliance! What reflexes between the sticks!',
    'Rattled the post! Heart in mouth for the whole ground!',
    'Inch-perfect through ball! Putting him straight through on goal!',
    'Absolute bullet of a strike! Keeper could barely blink!',
    'Gorgeous switch of play! Carving out acres of space!',
  ],
  dramatic: [
    'Clean tidy ball, keeping the whole move ticking nicely.',
    'Crisp one-two rhythm—moving the ball with real swagger.',
    'Smart switch out wide, opening up the whole pitch.',
    'Look at him go, weaving forward like he owns the turf!',
    'Full throttle on the dribble, hunting for a gap!',
    'Oh, clean as a whistle! Robbed him and flipped the switch!',
    'Huge tackle! Won that cleanly and killed the attack dead.',
    'Whistle goes—foul right there, free kick coming up.',
    'Ooh, late challenge—ref pulls out the yellow card right away.',
    'Smart ref, plays the advantage—keep this attack rolling!',
    'Corner kick coming up, big boys jogging into the mixer!',
    "And we're off! Buckle up, this one's gonna be spicy!",
    "Second half's rolling—let's see who really wants it now!",
    'Halftime whistle! Catch your breath, both crews left it all out there!',
    'Fulltime! What a ride—every single minute was pure entertainment!',
    "Man, you can feel the tide turning right now—look at that hustle, who's gonna steal this one?",
    'Neck and neck out here! Honest to goodness, either squad can nick this!',
    'Crunch time now! One clean look at goal decides the whole thing!',
    'Oh no—skied it! Blasted that penalty straight into row Z!',
    "Late pressure piling on—nobody's blinking out here!",
    'Brilliantly read! Stepped right in front and nicked it away!',
    'Textbook sliding challenge—all ball, pure passion!',
    'Pace, power, precision—this tempo is relentless!',
    'Fans are roaring! Every single tackle matters right now!',
  ],
} as const;

export interface PreloadBatch {
  label: string;
  mood: CommentaryMood;
  items: string[];
}

export function buildMatchPreloadBatches(
  _lang: CommentaryLang,
  playerNames: readonly string[],
  teamNames: readonly string[],
): PreloadBatch[] {
  const batches: PreloadBatch[] = [];
  const pushChunked = (items: readonly string[], mood: CommentaryMood, label: string, chunkSize: number) => {
    for (let i = 0; i < items.length; i += chunkSize) {
      batches.push({ label, mood, items: items.slice(i, i + chunkSize) });
    }
  };

  pushChunked(PRELOAD_PHRASES.goal, 'goal', 'Goals & Big Moments', 12);
  pushChunked(PRELOAD_PHRASES.hype, 'hype', 'Shots, Skills & Saves', 12);
  pushChunked(PRELOAD_PHRASES.dramatic, 'dramatic', 'Match Flow & Banter', 12);

  // Batch active match player names & team names into crisp exclamatory callouts
  const seen = new Set<string>();
  const calloutNames: string[] = [];
  for (const raw of [...teamNames, ...playerNames]) {
    const cleaned = sanitizeForSpeech(cleanName(raw), 'en');
    if (!cleaned || seen.has(cleaned.toLowerCase())) continue;
    seen.add(cleaned.toLowerCase());
    calloutNames.push(`${cleaned}!`);
  }

  pushChunked(calloutNames, 'hype', 'Player & Team Names', 14);

  return batches;
}

/**
 * Pure English broadcast commentary builder with rich variety across every event.
 * Combines pre-cached player/team callouts with natural human-cadence football phrasing.
 */
export function buildCommentarySpec(
  kind: CommentaryEventKind,
  ctx: CommentaryContext = {},
  variantSeed = Math.random() * 1000,
): CommentarySpec {
  const p = cleanName(ctx.player);
  const rec = cleanName(ctx.receiver);
  const t = cleanName(ctx.team);
  const gk = cleanName(ctx.keeper);
  const mvp = cleanName(ctx.mvp);
  const fav = cleanName(ctx.favoredTeam);
  const hs = ctx.homeScore ?? 0;
  const as = ctx.awayScore ?? 0;
  const ht = cleanName(ctx.homeTeam) || 'Home';
  const at = cleanName(ctx.awayTeam) || 'Away';
  const opp = resolveOpponentName(t || fav, ht, at, ctx.opponent);

  const P = PRELOAD_PHRASES;
  const scoreShort =
    ctx.scoreState === 'equalizer'
      ? `All square at ${hs} apiece! Game on!`
      : ctx.scoreState === 'comeback'
        ? `${t || 'They'} flip it right around, ${hs} to ${as}!`
        : ctx.scoreState === 'lead'
          ? `${t || 'They'} nose ahead, ${hs} to ${as}!`
          : ctx.scoreState === 'extend'
            ? `${hs} to ${as}!`
            : '';

  const nameSeq = (who: string, mood: CommentaryMood, bodyText: string, trailing?: string): CommentaryClipRef[] => {
    const seq: CommentaryClipRef[] = [];
    if (who) seq.push(makeClip(`${who}!`, 'hype', 14, true));
    seq.push(makeClip(bodyText, mood, trailing ? 14 : 0));
    if (trailing) seq.push(makeClip(`${trailing}!`, 'hype', 0, true));
    return seq;
  };

  switch (kind) {
    case 'goal': {
      const who = p || 'the striker';
      const lead = P.goal[0];
      const body = pick([P.goal[1], P.goal[2], P.goal[3], P.goal[4], P.goal[10], P.goal[11], P.goal[12], P.goal[15]], variantSeed);
      const hypeTail = pick([P.goal[8], P.goal[9], P.goal[14]], variantSeed + 1);
      const seq: CommentaryClipRef[] = [makeClip(lead, 'goal', 16)];
      if (p) seq.push(makeClip(`${p}!`, 'hype', 14, true));
      seq.push(makeClip(body, 'goal', 16));
      if (t) seq.push(makeClip(`${t}!`, 'hype', 0, true));
      else seq.push(makeClip(hypeTail, 'goal', 0, true));
      return makeGoalSpec(lead, [`${who}${t ? ` for ${t}` : ''}! ${body}`, scoreShort], seq);
    }

    case 'goal_header':
      return makeGoalSpec(
        P.goal[0],
        [p ? `Monster header by ${p}!` : P.goal[5], scoreShort],
        [
          makeClip(P.goal[0], 'goal', 16),
          ...(p ? [makeClip(`${p}!`, 'hype', 14, true)] : []),
          makeClip(P.goal[5], 'goal'),
        ],
      );

    case 'goal_long': {
      const longBody = pick([P.goal[6], P.goal[10], P.goal[13]], variantSeed);
      return makeGoalSpec(
        P.goal[0],
        [p ? `What a laser from ${p}!` : longBody, scoreShort],
        [
          makeClip(P.goal[0], 'goal', 16),
          ...(p ? [makeClip(`${p}!`, 'hype', 14, true)] : []),
          makeClip(longBody, 'goal'),
        ],
      );
    }

    case 'goal_pen':
      return makeGoalSpec(
        P.goal[0],
        [p ? `${p} buries the spot kick!` : P.goal[7], scoreShort],
        [
          makeClip(P.goal[0], 'goal', 16),
          ...(p ? [makeClip(`${p}!`, 'hype', 14, true)] : []),
          makeClip(P.goal[7], 'goal'),
        ],
        96,
        1400,
      );

    case 'pass': {
      const bodyEntry = pick([
        { text: P.dramatic[0], mood: 'dramatic' as const },
        { text: P.dramatic[1], mood: 'dramatic' as const },
        { text: P.dramatic[2], mood: 'dramatic' as const },
        { text: P.hype[23], mood: 'hype' as const },
      ], variantSeed);
      const text = p && rec
        ? pick([
            `${p} slips a tidy ball to ${rec}.`,
            `${p} zips it straight into ${rec}'s feet!`,
            `Crisp link-up from ${p} to ${rec}!`,
            `${p} switches the angle to ${rec}!`,
          ], variantSeed)
        : p ? pick([`${p} keeps it moving cleanly.`, `${p} sprays it wide!`, `Sharp ball from ${p}!`], variantSeed) : bodyEntry.text;
      return makeSpec(text, 42, 1.04, 0.99, 2200, bodyEntry.mood, bodyEntry.mood === 'hype', nameSeq(p, bodyEntry.mood, bodyEntry.text, rec));
    }

    case 'through_pass': {
      const body = pick([P.hype[3], P.hype[4], P.hype[21]], variantSeed);
      const text = p && rec
        ? pick([
            `${p} threads one straight through to ${rec}!`,
            `What vision from ${p}! Splits the defence for ${rec}!`,
            `${p} unlocks the backline for ${rec}!`,
          ], variantSeed)
        : p ? pick([`Cheeky through ball by ${p}!`, `${p} slices it right through the gap!`], variantSeed) : body;
      return makeSpec(text, 56, 1.05, 1.02, 1800, 'hype', true, nameSeq(p, 'hype', body, rec));
    }

    case 'cross_pass': {
      const body = pick([P.hype[14], P.hype[15], P.hype[23]], variantSeed);
      const text = p && rec
        ? pick([
            `${p} whips a wicked ball toward ${rec}!`,
            `${p} floats a beauty onto ${rec}'s run!`,
            `Delicious delivery from ${p} to ${rec}!`,
            `${p} swings it in for ${rec}!`,
          ], variantSeed)
        : p ? pick([
            `${p} curls it into the mixer!`,
            `${p} lifts a lofty ball over the top!`,
            `Dangerous cross whipped in by ${p}!`,
            `${p} clips it beautifully into space!`,
          ], variantSeed) : body;
      return makeSpec(text, 55, 1.05, 1.02, 1800, 'hype', true, nameSeq(p, 'hype', body, rec));
    }

    case 'dribble_run': {
      const body = pick([P.dramatic[3], P.dramatic[4], P.dramatic[22]], variantSeed);
      const text = p ? pick([
        `${p} hits full throttle on the dribble!`,
        `${p} leaves defenders trailing in his wake!`,
        `Electric pace from ${p}!`,
      ], variantSeed) : body;
      return makeSpec(text, 48, 1.04, 1.0, 2700, 'dramatic', false, nameSeq(p, 'dramatic', body));
    }

    case 'attack_build': {
      const bodyEntry = pick([
        { text: P.hype[7], mood: 'hype' as const },
        { text: P.hype[17], mood: 'hype' as const },
        { text: P.dramatic[19], mood: 'dramatic' as const },
      ], variantSeed);
      const text = p ? pick([
        `Watch out! ${p} is charging straight at ${opp}!`,
        `Danger brewing as ${p} drives into the final third!`,
        `${p} smells blood against ${opp}!`,
      ], variantSeed) : bodyEntry.text;
      return makeSpec(text, 60, 1.05, 1.03, 3200, bodyEntry.mood, bodyEntry.mood === 'hype', nameSeq(p, bodyEntry.mood, bodyEntry.text));
    }

    case 'shot': {
      const body = pick([P.hype[1], P.hype[2], P.hype[16]], variantSeed);
      const text = p ? pick([
        `${p} pulls the trigger!`,
        `${p} lets fly from range!`,
        `Fierce strike by ${p}!`,
        `${p} shoots for goal!`,
        `Here comes ${p}—bang!`,
        `Sweet connection from ${p}!`,
      ], variantSeed) : body;
      return makeSpec(text, 72, 1.05, 1.04, 1400, 'hype', true, nameSeq(p, 'hype', body));
    }

    case 'big_shot': {
      const body = pick([P.hype[0], P.hype[2], P.hype[22]], variantSeed);
      const text = p ? pick([
        `Vicious strike from ${p}!`,
        `What a thunderbolt from ${p}!`,
        `${p} unleashes a rocket!`,
        `Absolute cannonball off ${p}'s boot!`,
      ], variantSeed) : body;
      return makeSpec(text, 75, 1.06, 1.05, 1300, 'hype', true, nameSeq(p, 'hype', body));
    }

    case 'feint': {
      const body = pick([P.hype[5], P.hype[6], P.hype[18]], variantSeed);
      const text = p ? pick([
        `Filthy skill from ${p}! Sent him packing!`,
        `Pure magic from ${p}!`,
        `${p} puts him on skates!`,
        `Audacious trickery by ${p}!`,
      ], variantSeed) : body;
      return makeSpec(text, 54, 1.05, 1.03, 1700, 'hype', true, nameSeq(p, 'hype', body));
    }

    case 'steal': {
      const body = pick([P.dramatic[5], P.dramatic[6], P.dramatic[20], P.dramatic[21]], variantSeed);
      const text = p ? pick([
        `Clean as a whistle from ${p}! Wins it back!`,
        `Timed to perfection by ${p}!`,
        `${p} nicks it right off his toes!`,
        `Superb recovery tackle from ${p}!`,
      ], variantSeed) : body;
      return makeSpec(text, 52, 1.04, 1.0, 2000, 'dramatic', false, nameSeq(p, 'dramatic', body));
    }

    case 'prediction': {
      if (ctx.predictionReason === 'even' || !fav) {
        return makeSpec(`Neck and neck between ${ht} and ${at}! Either side can nick this!`, 62, 1.02, 0.99, 16000, 'dramatic', false, [
          makeClip(P.dramatic[16], 'dramatic'),
        ]);
      }
      return makeSpec(`${fav} are turning up the heat on ${opp}! Who's taking this one home?`, 64, 1.02, 1.0, 16000, 'dramatic', false, [
        makeClip(`${fav}!`, 'hype', 16, true),
        makeClip(P.dramatic[15], 'dramatic'),
      ]);
    }

    case 'late_drama': {
      const body = pick([P.dramatic[17], P.dramatic[19]], variantSeed);
      return makeSpec(body, 74, 1.04, 1.03, 24000, 'dramatic', true, [makeClip(body, 'dramatic')]);
    }

    case 'red':
      return makeSpec(p ? `Straight red for ${p}! Early shower!` : P.hype[13], 92, 1.04, 1.05, 1500, 'hype', true, nameSeq(p, 'hype', P.hype[13]));

    case 'penalty_awarded':
      return makeSpec(t ? `Penalty for ${t}! Huge drama!` : P.hype[12], 90, 1.05, 1.05, 1600, 'hype', true, nameSeq(t, 'hype', P.hype[12]));

    case 'yellow':
      return makeSpec(p ? `Yellow card for ${p}.` : P.dramatic[8], 80, 1.02, 0.99, 1800, 'dramatic', false, nameSeq(p, 'dramatic', P.dramatic[8]));

    case 'foul':
      return makeSpec(p ? `Whistle goes—foul by ${p}!` : P.dramatic[7], 76, 1.03, 0.99, 2000, 'dramatic', false, nameSeq(p, 'dramatic', P.dramatic[7]));

    case 'advantage':
      return makeSpec(P.dramatic[9], 54, 1.03, 1.0, 4000, 'dramatic', false, [makeClip(P.dramatic[9], 'dramatic')]);

    case 'post':
      return makeSpec(pick([P.hype[10], P.hype[20]], variantSeed), 84, 1.05, 1.06, 1800, 'hype', true, [makeClip(pick([P.hype[10], P.hype[20]], variantSeed), 'hype')]);

    case 'crossbar':
      return makeSpec(P.hype[11], 84, 1.05, 1.06, 1800, 'hype', true, [makeClip(P.hype[11], 'hype')]);

    case 'save': {
      const body = pick([P.hype[8], P.hype[9], P.hype[19]], variantSeed);
      return makeSpec(gk ? `Unreal stop by ${gk}!` : body, 82, 1.05, 1.05, 1500, 'hype', true, nameSeq(gk, 'hype', body));
    }

    case 'tip_over':
      return makeSpec(gk ? `Fingertip save over the bar by ${gk}!` : P.hype[8], 83, 1.05, 1.05, 1500, 'hype', true, nameSeq(gk, 'hype', P.hype[8]));

    case 'corner':
      return makeSpec(t ? `Corner kick coming up for ${t}!` : P.dramatic[10], 64, 1.03, 1.0, 3200, 'dramatic', false, nameSeq(t, 'dramatic', P.dramatic[10]));

    case 'kickoff':
      return makeSpec(`We're off between ${ht} and ${at}! Buckle up!`, 76, 1.03, 1.01, 3500, 'dramatic', true, [
        ...(ht ? [makeClip(`${ht}!`, 'hype', 12, true)] : []),
        ...(at ? [makeClip(`${at}!`, 'hype', 16, true)] : []),
        makeClip(P.dramatic[11], 'dramatic'),
      ]);

    case 'second_half':
      return makeSpec(`Second half rolling! ${ht} ${hs}, ${at} ${as}.`, 78, 1.03, 1.01, 3500, 'dramatic', true, [makeClip(P.dramatic[12], 'dramatic')]);

    case 'halftime': {
      const pred = fav ? ` ${fav} edge it slightly so far.` : ' Dead even at the break.';
      return makeSpec(`Halftime! ${ht} ${hs}, ${at} ${as}.${pred}`, 88, 1.01, 0.99, 3500, 'dramatic', false, [makeClip(P.dramatic[13], 'dramatic')]);
    }

    case 'fulltime': {
      const winner = hs > as ? `${ht} take the win!` : as > hs ? `${at} snatch it!` : 'Honors even at the whistle!';
      const mvpLine = mvp ? ` Player of the match: ${mvp}.` : '';
      const seq: CommentaryClipRef[] = [makeClip(P.dramatic[14], 'dramatic', mvp ? 18 : 0)];
      if (hs > as && ht) seq.push(makeClip(`${ht}!`, 'hype', 14, true));
      else if (as > hs && at) seq.push(makeClip(`${at}!`, 'hype', 14, true));
      if (mvp) seq.push(makeClip(`${mvp}!`, 'hype', 0, true));
      return makeSpec(`Fulltime! ${winner} ${hs} to ${as}.${mvpLine}`, 98, 1.02, 1.01, 3500, 'dramatic', false, seq);
    }

    case 'pen_saved': {
      const body = pick([P.hype[8], P.hype[9]], variantSeed);
      return makeSpec(gk ? `Denied by ${gk}!` : body, 90, 1.05, 1.05, 1200, 'hype', true, nameSeq(gk, 'hype', body));
    }

    case 'pen_goal':
      return makeGoalSpec(
        P.goal[0],
        [p ? `${p} buries the spot kick!` : P.goal[7]],
        [
          makeClip(P.goal[0], 'goal', 16),
          ...(p ? [makeClip(`${p}!`, 'hype', 14, true)] : []),
          makeClip(P.goal[7], 'goal'),
        ],
        90,
        1200,
      );

    case 'pen_miss':
      return makeSpec(P.dramatic[18], 88, 1.04, 1.03, 1200, 'dramatic', false, [makeClip(P.dramatic[18], 'dramatic')]);
  }
}

export function shouldSpeakCommentary(
  nextPriority: number,
  nextCooldownMs: number,
  nowMs: number,
  lastKindAtMs: number,
  isSpeaking: boolean,
  activePriority: number,
): boolean {
  if (lastKindAtMs > 0 && nowMs - lastKindAtMs < nextCooldownMs) return false;
  if (!isSpeaking) return true;
  return nextPriority >= 68 || nextPriority > activePriority + 10;
}

function int16BytesToFloat32(bytes: Uint8Array): Float32Array {
  const count = Math.floor(bytes.byteLength / 2);
  const out = new Float32Array(count);
  const view = new DataView(bytes.buffer, bytes.byteOffset, count * 2);
  for (let i = 0; i < count; i++) {
    out[i] = view.getInt16(i * 2, true) / 32768;
  }
  return out;
}

function concatFloat32(chunks: Float32Array[]): Float32Array {
  let total = 0;
  for (let i = 0; i < chunks.length; i++) total += chunks[i].length;
  const out = new Float32Array(total);
  let off = 0;
  for (let i = 0; i < chunks.length; i++) {
    out.set(chunks[i], off);
    off += chunks[i].length;
  }
  return out;
}

function base64ToUint8Array(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function openVaultDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return null;
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(VAULT_DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(VAULT_STORE_NAME)) {
          db.createObjectStore(VAULT_STORE_NAME);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function vaultGetBatch(db: IDBDatabase, keys: string[]): Promise<Map<string, Float32Array>> {
  const out = new Map<string, Float32Array>();
  if (keys.length === 0) return out;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(VAULT_STORE_NAME, 'readonly');
      const store = tx.objectStore(VAULT_STORE_NAME);
      for (const k of keys) {
        const r = store.get(k);
        r.onsuccess = () => {
          const val = r.result;
          if (val instanceof ArrayBuffer && val.byteLength > 0) {
            out.set(k, new Float32Array(val));
          }
        };
      }
      tx.oncomplete = () => resolve(out);
      tx.onerror = () => resolve(out);
    } catch {
      resolve(out);
    }
  });
}

async function vaultPutBatch(db: IDBDatabase, entries: Array<{ key: string; samples: Float32Array }>): Promise<void> {
  if (entries.length === 0) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(VAULT_STORE_NAME, 'readwrite');
      const store = tx.objectStore(VAULT_STORE_NAME);
      for (const e of entries) {
        store.put(e.samples.buffer.slice(0), e.key);
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

class CommentatorEngine {
  public enabled = true;
  public volume = 0.85;
  public muted = false;
  public lang: CommentaryLang = 'en';

  private lastAtByKind = new Map<CommentaryEventKind, number>();
  private lastAnyAt = 0;
  private activePriority = 0;
  private phraseCursor = 0;
  private cachedVoice: SpeechSynthesisVoice | null = null;
  private listenerAttached = false;
  private playToken = 0;
  private pauseTimer: ReturnType<typeof setTimeout> | null = null;

  private audioCtx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private activeSources = new Set<AudioBufferSourceNode>();
  private nextStartTime = 0;
  private pcmCache = new Map<string, Float32Array>();
  private abortCtrl: AbortController | null = null;
  private serverUnavailableUntil = 0;
  private streamPlaying = false;
  private mobileUnlocked = false;
  private synthPrimed = false;

  private clipKey(_lang: CommentaryLang, mood: CommentaryMood, text: string): string {
    return `${PACK_STYLE_VERSION}|en|${getVoiceStyle('en', mood)}|${text}`;
  }

  private getSynth(): SpeechSynthesis | null {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return null;
    return window.speechSynthesis;
  }

  private getAudioCtx(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.audioCtx) {
      const AC =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AC) return null;
      try {
        this.audioCtx = new AC();
        this.masterGain = this.audioCtx.createGain();
        this.masterGain.gain.value = clamp(this.volume, 0, 1);
        this.masterGain.connect(this.audioCtx.destination);
      } catch {
        return null;
      }
    }
    if (this.audioCtx.state === 'suspended') {
      this.audioCtx.resume().catch(() => {});
    }
    if (this.masterGain) {
      this.masterGain.gain.value = clamp(this.volume, 0, 1);
    }
    return this.audioCtx;
  }

  private ensureVoicesListener(synth: SpeechSynthesis): void {
    if (this.listenerAttached) return;
    this.listenerAttached = true;
    try {
      synth.addEventListener?.('voiceschanged', () => {
        this.cachedVoice = null;
      });
    } catch {
      // Ignore older engines
    }
  }

  public setLanguage(_next: CommentaryLang): void {
    this.lang = 'en';
  }

  private putPcmCache(key: string, samples: Float32Array): void {
    if (this.pcmCache.has(key)) this.pcmCache.delete(key);
    this.pcmCache.set(key, samples);
    if (this.pcmCache.size > 260) {
      const oldest = this.pcmCache.keys().next().value;
      if (oldest !== undefined) this.pcmCache.delete(oldest);
    }
  }

  private resolveVoice(): { voice: SpeechSynthesisVoice | null; needsBaritoneDrop: boolean } {
    const synth = this.getSynth();
    if (!synth) return { voice: null, needsBaritoneDrop: true };
    this.ensureVoicesListener(synth);
    if (this.cachedVoice) {
      return { voice: this.cachedVoice, needsBaritoneDrop: false };
    }
    const voices = synth.getVoices();
    if (voices.length === 0) return { voice: null, needsBaritoneDrop: true };
    const picked = pickMaleVoice(voices, 'en');
    this.cachedVoice = picked.voice;
    return picked;
  }

  public unlock(): void {
    const ctx = this.getAudioCtx();
    if (ctx && !this.mobileUnlocked) {
      try {
        // Play a 1-sample silent buffer synchronously inside the user gesture to unlock iOS Safari & Android Chrome Web Audio
        const silentBuf = ctx.createBuffer(1, 1, SAMPLE_RATE);
        const src = ctx.createBufferSource();
        src.buffer = silentBuf;
        src.connect(ctx.destination);
        src.start(0);
        if (ctx.state === 'suspended') {
          ctx.resume().catch(() => {});
        }
        this.mobileUnlocked = true;
      } catch {
        // ignore
      }
    }
    const synth = this.getSynth();
    if (synth) {
      try {
        this.resolveVoice();
        if (synth.paused) synth.resume();
        // Prime mobile speechSynthesis silently once inside a gesture so future match calls work on iOS/Android
        if (!this.synthPrimed && typeof SpeechSynthesisUtterance !== 'undefined') {
          const primer = new SpeechSynthesisUtterance('');
          primer.volume = 0;
          synth.speak(primer);
          this.synthPrimed = true;
        }
      } catch {
        // ignore
      }
    }
  }

  /**
   * Pre-processes all varied commentary phrases & active match player/team names
   * during the Pre-Match Loading Screen, persisting them in IndexedDB for instant 0ms playback.
   */
  public async prepareMatchPack(
    _lang: CommentaryLang,
    playerNames: readonly string[],
    teamNames: readonly string[],
    onProgress?: (p: CommentaryPackProgress) => void,
    signal?: AbortSignal,
  ): Promise<{ cachedCount: number; quotaLimited: boolean }> {
    this.unlock();
    const batches = buildMatchPreloadBatches('en', playerNames, teamNames);
    const allEntries: Array<{ batchIdx: number; mood: CommentaryMood; text: string; key: string }> = [];
    batches.forEach((b, batchIdx) => {
      for (const item of b.items) {
        const clean = sanitizeForSpeech(item, 'en');
        if (clean) {
          allEntries.push({
            batchIdx,
            mood: b.mood,
            text: clean,
            key: this.clipKey('en', b.mood, clean),
          });
        }
      }
    });

    const total = Math.max(1, allEntries.length);
    let cachedCount = 0;

    // 1. Hydrate from IndexedDB persistent vault first
    const db = await openVaultDb();
    if (db) {
      const vaultHits = await vaultGetBatch(
        db,
        allEntries.map((e) => e.key),
      );
      for (const e of allEntries) {
        const hit = vaultHits.get(e.key);
        if (hit && hit.length > 0) {
          this.putPcmCache(e.key, hit);
        }
      }
    }

    for (const e of allEntries) {
      if (this.pcmCache.has(e.key)) cachedCount += 1;
    }

    onProgress?.({
      done: cachedCount,
      total,
      percent: Math.round((cachedCount / total) * 100),
      phase: 'Loading saved commentary clips...',
      cachedCount,
    });

    if (signal?.aborted || cachedCount >= total || typeof fetch !== 'function') {
      return { cachedCount, quotaLimited: false };
    }

    let quotaLimited = Date.now() < this.serverUnavailableUntil;
    if (quotaLimited) {
      return { cachedCount, quotaLimited: true };
    }

    // 2. Synthesize missing batches cleanly (max 2 concurrent) via /api/commentary/tts-pack
    const pendingJobs = batches
      .map((batch, bIdx) => ({
        batch,
        missingItems: allEntries
          .filter((e) => e.batchIdx === bIdx && !this.pcmCache.has(e.key))
          .map((e) => e.text),
      }))
      .filter((job) => job.missingItems.length > 0);

    let cursor = 0;
    let stopAll = false;
    const workerCount = Math.min(2, pendingJobs.length);

    const runWorker = async (workerIdx: number) => {
      if (workerIdx > 0) {
        await new Promise((r) => setTimeout(r, 180 * workerIdx));
      }
      while (!stopAll && !signal?.aborted) {
        const idx = cursor++;
        if (idx >= pendingJobs.length) return;
        const { batch, missingItems } = pendingJobs[idx];

        onProgress?.({
          done: cachedCount,
          total,
          percent: Math.min(96, Math.max(8, Math.round((cachedCount / total) * 100))),
          phase: `${batch.label}...`,
          cachedCount,
          quotaLimited,
        });

        const reqCtrl = new AbortController();
        const onOuterAbort = () => reqCtrl.abort();
        signal?.addEventListener('abort', onOuterAbort, { once: true });
        const timeoutId = setTimeout(() => reqCtrl.abort(), 27000);

        try {
          const resp = await fetch('/api/commentary/tts-pack', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              items: missingItems,
              lang: 'en',
              style: getVoiceStyle('en', batch.mood),
            }),
            signal: reqCtrl.signal,
          });

          if (resp.status === 429) {
            this.serverUnavailableUntil = Date.now() + 60_000;
            quotaLimited = true;
            stopAll = true;
            return;
          }
          if (!resp.ok) {
            if (resp.status === 503 || resp.status === 404 || resp.status === 403) {
              this.serverUnavailableUntil = Date.now() + 60_000;
              stopAll = true;
              return;
            }
            continue;
          }

          const ct = resp.headers.get('content-type') || '';
          if (!ct.includes('application/json')) {
            // Static host SPA fallback returned HTML instead of API JSON
            this.serverUnavailableUntil = Date.now() + 60_000;
            stopAll = true;
            return;
          }

          const data = (await resp.json()) as {
            quotaLimited?: boolean;
            clips?: Array<{ text: string; pcmBase64: string }>;
          };
          if (data.quotaLimited) {
            this.serverUnavailableUntil = Date.now() + 60_000;
            quotaLimited = true;
            stopAll = true;
            return;
          }
          const toPersist: Array<{ key: string; samples: Float32Array }> = [];
          for (const clip of data.clips || []) {
            const bytes = base64ToUint8Array(clip.pcmBase64);
            const samples = int16BytesToFloat32(bytes);
            if (samples.length > 0) {
              const key = this.clipKey('en', batch.mood, clip.text);
              this.putPcmCache(key, samples);
              toPersist.push({ key, samples });
              cachedCount += 1;
            }
          }
          if (db && toPersist.length > 0) {
            await vaultPutBatch(db, toPersist);
          }
        } catch (err) {
          if (signal?.aborted) {
            stopAll = true;
            return;
          }
          if (!(err instanceof DOMException && err.name === 'AbortError')) {
            stopAll = true;
            return;
          }
        } finally {
          clearTimeout(timeoutId);
          signal?.removeEventListener('abort', onOuterAbort);
        }

        onProgress?.({
          done: Math.min(total, cachedCount),
          total,
          percent: Math.min(98, Math.round((cachedCount / total) * 100)),
          phase: `${batch.label}`,
          cachedCount,
          quotaLimited,
        });
      }
    };

    if (workerCount > 0) {
      await Promise.all(Array.from({ length: workerCount }, (_, w) => runWorker(w)));
    }

    onProgress?.({
      done: total,
      total,
      percent: 100,
      phase: 'Commentary ready for kickoff!',
      cachedCount,
      quotaLimited,
    });

    return { cachedCount, quotaLimited };
  }

  private stopActive(): void {
    this.playToken++;
    if (this.pauseTimer) {
      clearTimeout(this.pauseTimer);
      this.pauseTimer = null;
    }
    if (this.abortCtrl) {
      this.abortCtrl.abort();
      this.abortCtrl = null;
    }
    for (const src of this.activeSources) {
      try {
        src.onended = null;
        src.stop();
        src.disconnect();
      } catch {
        // ignore
      }
    }
    this.activeSources.clear();
    this.nextStartTime = 0;
    this.streamPlaying = false;

    const synth = this.getSynth();
    if (synth) {
      try {
        synth.cancel();
      } catch {
        // ignore
      }
    }
  }

  private scheduleSamples(
    ctx: AudioContext,
    samples: Float32Array,
    token: number,
    volumeFloor = 0,
    pauseBeforeSec = 0,
    onDone?: () => void,
  ): void {
    if (token !== this.playToken || samples.length === 0 || !this.masterGain) return;
    this.masterGain.gain.value = clamp(Math.max(volumeFloor, this.volume), 0, 1);
    const buffer = ctx.createBuffer(1, samples.length, SAMPLE_RATE);
    buffer.copyToChannel(samples as Float32Array<ArrayBuffer>, 0);
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.connect(this.masterGain);
    const baseStart = this.nextStartTime > ctx.currentTime ? this.nextStartTime + pauseBeforeSec : ctx.currentTime + 0.004;
    this.nextStartTime = baseStart + buffer.duration;
    this.activeSources.add(src);
    this.streamPlaying = true;
    src.onended = () => {
      this.activeSources.delete(src);
      if (token === this.playToken && onDone) onDone();
    };
    src.start(baseStart);
  }

  private playCachedClipSequence(
    ctx: AudioContext,
    seq: CommentaryClipRef[],
    priority: number,
    token: number,
    volumeFloor: number,
  ): boolean {
    const resolved: Array<{ samples: Float32Array; pauseAfterSec: number }> = [];
    let requiredSatisfied = true;

    for (const ref of seq) {
      const k = this.clipKey('en', ref.mood, ref.text);
      const samples = this.pcmCache.get(k);
      if (samples && samples.length > 0) {
        resolved.push({ samples, pauseAfterSec: (ref.pauseAfterMs ?? 0) / 1000 });
      } else if (!ref.optional) {
        requiredSatisfied = false;
        break;
      }
    }

    if (!requiredSatisfied || resolved.length === 0) return false;

    let extraGap = 0;
    for (let i = 0; i < resolved.length; i++) {
      const item = resolved[i];
      const isLast = i === resolved.length - 1;
      this.scheduleSamples(
        ctx,
        item.samples,
        token,
        volumeFloor,
        i === 0 ? 0 : extraGap,
        isLast
          ? () => {
              this.streamPlaying = false;
              if (this.activePriority === priority) this.activePriority = 0;
            }
          : undefined,
      );
      extraGap = item.pauseAfterSec;
    }
    return true;
  }

  private async streamTextToCtx(
    ctx: AudioContext,
    text: string,
    style: string,
    token: number,
    volumeFloor: number,
  ): Promise<boolean> {
    const cacheKey = `${PACK_STYLE_VERSION}|en|${style}|${text}`;
    const hit = this.pcmCache.get(cacheKey);
    if (hit) {
      this.scheduleSamples(ctx, hit, token, volumeFloor);
      return true;
    }

    const ctrl = new AbortController();
    this.abortCtrl = ctrl;
    let gotFirstByte = false;
    const ttfbTimer = setTimeout(() => {
      if (!gotFirstByte) ctrl.abort();
    }, 2800);
    try {
      const resp = await fetch('/api/commentary/tts-stream', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text, lang: 'en', style }),
        signal: ctrl.signal,
      });
      if (token !== this.playToken) return false;
      if (!resp.ok || !resp.body) {
        if (resp.status === 429 || resp.status === 404 || resp.status === 503 || resp.status === 403) {
          this.serverUnavailableUntil = Date.now() + 60_000;
        }
        return false;
      }
      const ct = resp.headers.get('content-type') || '';
      if (ct.includes('text/html') || ct.includes('application/json')) {
        this.serverUnavailableUntil = Date.now() + 60_000;
        return false;
      }

      const reader = resp.body.getReader();
      let carry: Uint8Array | null = null;
      const collected: Float32Array[] = [];

      while (true) {
        const { done, value } = await reader.read();
        if (token !== this.playToken) {
          void reader.cancel();
          return false;
        }
        if (done) break;
        if (!value || value.byteLength === 0) continue;
        gotFirstByte = true;
        clearTimeout(ttfbTimer);

        let merged: Uint8Array;
        if (carry && carry.byteLength > 0) {
          merged = new Uint8Array(carry.byteLength + value.byteLength);
          merged.set(carry, 0);
          merged.set(value, carry.byteLength);
        } else {
          merged = value;
        }

        const evenLen = merged.byteLength & ~1;
        if (evenLen > 0) {
          const samples = int16BytesToFloat32(merged.subarray(0, evenLen));
          collected.push(samples);
          this.scheduleSamples(ctx, samples, token, volumeFloor);
        }
        carry = merged.byteLength > evenLen ? merged.slice(evenLen) : null;
      }

      if (collected.length > 0) {
        this.putPcmCache(cacheKey, concatFloat32(collected));
        return true;
      }
      return false;
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return false;
      this.serverUnavailableUntil = Date.now() + 20_000;
      return false;
    } finally {
      clearTimeout(ttfbTimer);
      if (this.abortCtrl === ctrl) this.abortCtrl = null;
    }
  }

  private configureUtterance(
    utter: SpeechSynthesisUtterance,
    beat: CommentaryBeat,
    volumeFloor = 0,
  ): void {
    const { voice, needsBaritoneDrop } = this.resolveVoice();
    if (voice) utter.voice = voice;
    utter.lang = voice?.lang || 'en-GB';
    utter.rate = clamp(beat.rate, 0.9, 1.15);
    const tunedPitch = needsBaritoneDrop ? beat.pitch * 0.74 : beat.pitch * 0.96;
    utter.pitch = clamp(tunedPitch, 0.62, needsBaritoneDrop ? 0.94 : 1.15);
    const volMul = beat.volume ?? 1;
    utter.volume = clamp(Math.max(volumeFloor, this.volume) * volMul, 0, 1);
  }

  private speakFallbackBeats(
    beats: CommentaryBeat[],
    priority: number,
    token: number,
    volumeFloor = 0,
  ): void {
    const synth = this.getSynth();
    if (!synth || beats.length === 0) {
      if (token === this.playToken && this.activePriority === priority) this.activePriority = 0;
      return;
    }

    const run = (idx: number) => {
      if (token !== this.playToken) return;
      if (idx >= beats.length) {
        if (this.activePriority === priority) this.activePriority = 0;
        return;
      }
      const beat = beats[idx];
      const safeText = sanitizeForSpeech(beat.text, 'en');
      if (!safeText) {
        run(idx + 1);
        return;
      }
      const utter = new SpeechSynthesisUtterance(safeText);
      this.configureUtterance(utter, beat, volumeFloor);
      const next = () => {
        if (token !== this.playToken) return;
        const pause = beat.pauseMs ?? 35;
        if (pause > 0 && idx + 1 < beats.length) {
          this.pauseTimer = setTimeout(() => {
            this.pauseTimer = null;
            run(idx + 1);
          }, pause);
        } else {
          run(idx + 1);
        }
      };
      utter.onend = next;
      utter.onerror = () => {
        if (token === this.playToken && this.activePriority === priority) this.activePriority = 0;
      };
      try {
        synth.speak(utter);
      } catch {
        if (token === this.playToken && this.activePriority === priority) this.activePriority = 0;
      }
    };

    run(0);
  }

  private async playLive(spec: CommentarySpec, volumeFloor = 0): Promise<void> {
    this.stopActive();
    const token = this.playToken;
    this.activePriority = spec.priority;

    const ctx = this.getAudioCtx();

    // 1. Instant 0ms pre-processed neural voice sequence from memory/IndexedDB pack
    if (ctx && this.playCachedClipSequence(ctx, spec.clipSeq, spec.priority, token, volumeFloor)) {
      return;
    }

    // 2. Otherwise stream natural HD voice from server (gemini-3.8-flash-tts)
    const canStream =
      Boolean(ctx) &&
      typeof fetch === 'function' &&
      Date.now() >= this.serverUnavailableUntil;

    if (canStream && ctx) {
      if (spec.instantLead && spec.followUpText) {
        const leadKey = this.clipKey('en', 'goal', spec.instantLead);
        const leadSamples = this.pcmCache.get(leadKey);
        if (leadSamples) {
          this.scheduleSamples(ctx, leadSamples, token, volumeFloor);
          const okFollow = await this.streamTextToCtx(
            ctx,
            spec.followUpText,
            spec.voiceStyle,
            token,
            volumeFloor,
          );
          if (token === this.playToken) {
            if (!okFollow) {
              this.speakFallbackBeats(
                splitIntonationBeats(spec.followUpText, spec.rate, spec.pitch, true, 'en'),
                spec.priority,
                token,
                volumeFloor,
              );
            } else {
              const remainMs = Math.max(0, (this.nextStartTime - ctx.currentTime) * 1000);
              this.pauseTimer = setTimeout(() => {
                if (token === this.playToken) {
                  this.streamPlaying = false;
                  if (this.activePriority === spec.priority) this.activePriority = 0;
                }
              }, remainMs + 40);
            }
          }
          return;
        }
      }

      const ok = await this.streamTextToCtx(ctx, spec.text, spec.voiceStyle, token, volumeFloor);
      if (token !== this.playToken) return;
      if (ok) {
        const remainMs = Math.max(0, (this.nextStartTime - ctx.currentTime) * 1000);
        this.pauseTimer = setTimeout(() => {
          if (token === this.playToken) {
            this.streamPlaying = false;
            if (this.activePriority === spec.priority) this.activePriority = 0;
          }
        }, remainMs + 40);
        return;
      }
    }

    // 3. Offline / quota-exhausted safety fallback
    this.speakFallbackBeats(spec.beats, spec.priority, token, volumeFloor);
  }

  public say(kind: CommentaryEventKind, ctx: CommentaryContext = {}): void {
    if (!this.enabled || this.muted || this.volume < 0.02) return;

    this.phraseCursor = (this.phraseCursor + 1) % 10_000;
    const spec = buildCommentarySpec(kind, { ...ctx, lang: 'en' }, this.phraseCursor);
    const now = performance.now();
    const lastKind = this.lastAtByKind.get(kind) || 0;
    const synth = this.getSynth();
    const speaking =
      this.streamPlaying ||
      this.activeSources.size > 0 ||
      this.abortCtrl !== null ||
      Boolean(synth && (synth.speaking || synth.pending));

    if (!shouldSpeakCommentary(spec.priority, spec.cooldownMs, now, lastKind, speaking, this.activePriority)) {
      return;
    }
    if (spec.priority < 68 && now - this.lastAnyAt < 750) return;

    this.lastAtByKind.set(kind, now);
    this.lastAnyAt = now;

    void this.playLive(spec, 0);
  }

  public testVoice(_langOverride?: CommentaryLang): void {
    this.lang = 'en';
    this.unlock();
    const P = PRELOAD_PHRASES;
    const spec = makeSpec(
      `${P.goal[1]} ${P.dramatic[15]}`,
      100,
      1.02,
      1.04,
      0,
      'goal',
      true,
      [makeClip(P.goal[1], 'goal', 16), makeClip(P.dramatic[15], 'dramatic')],
    );
    void this.playLive(spec, 0.25);
  }

  public cancel(): void {
    this.stopActive();
    this.activePriority = 0;
  }

  public resetCooldowns(): void {
    this.lastAtByKind.clear();
    this.lastAnyAt = 0;
    this.activePriority = 0;
  }
}

export const COMMENTATOR = new CommentatorEngine();
