import type { CommentaryLang } from './types';

export type CommentaryEventKind =
  | 'goal'
  | 'goal_header'
  | 'goal_long'
  | 'goal_pen'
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
  | 'big_shot'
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

export interface CommentaryContext {
  lang?: CommentaryLang;
  player?: string;
  team?: string;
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

export interface CommentarySpec {
  text: string;
  priority: number;
  rate: number;
  pitch: number;
  cooldownMs: number;
}

export interface VoiceCandidate {
  name: string;
  lang: string;
}

const FEMALE_VOICE_RE =
  /\b(female|woman|girl|zira|samantha|victoria|karen|moira|tessa|susan|hazel|libby|sonia|aria|jenny|ava|emma|allison|kate|serena|damayanti|gadis|putri|melati|laila|siti|anna|fiona|amelia|ellen|nora|heera|kalpana|veena|raveena|tanya|linda|elena|monica|sofia|lucia|paloma|carmen|paulina|alice|milena|laura|sara|claire|chloe|zoey|natasha|michelle|nancy|maya|rachel|elizabeth|kimberly|jessica|hannah|grace|emily|ashley|stephanie|amanda|heather|megan|nicole|kathy|carol|diane|janet|pamela|ruth|shirley|brenda|debra|cynthia|angela|sharon|maria|rosa|patricia|sandra|margaret|dorothy|lisa|helen|betty|barbara)\b/i;

const EN_MALE_BOOST_RE =
  /\b(daniel|george|arthur|oliver|guy|ryan|christopher|eric|andrew|brian|steffan|david|mark|alex|fred|aaron|reed|rishi|gordon|lee|thomas|malcolm|liam|connor|sam|male|uk english male|us english male)\b/i;

const ID_MALE_BOOST_RE = /\b(ardi|andika|bima|dimas|rama|budi|agust|male|pria|laki)\b/i;

const QUALITY_BOOST_RE = /\b(natural|neural|online|enhanced|premium|studio)\b/i;

/**
 * Pure selector that always favors a crisp, natural MALE voice for the chosen language.
 * Returns `needsBaritoneDrop: true` if the OS only ships a female/neutral voice in that language
 * so the engine can lower pitch naturally to keep the commentator sounding unmistakably male.
 */
export function pickMaleVoice<T extends VoiceCandidate>(
  voices: readonly T[],
  lang: CommentaryLang,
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
    const matchesTarget =
      lang === 'id' ? /^(id|ms)(-|$)/i.test(vLang) : /^en(-|$)/i.test(vLang);
    const isEnGb = /^en-GB/i.test(vLang);
    const isEnUs = /^en-US/i.test(vLang);
    const isIdExact = /^id-ID/i.test(vLang);
    const isMaleNamed =
      lang === 'id' ? ID_MALE_BOOST_RE.test(name) : EN_MALE_BOOST_RE.test(name);
    const isAnyMaleNamed = EN_MALE_BOOST_RE.test(name) || ID_MALE_BOOST_RE.test(name);
    const isNatural = QUALITY_BOOST_RE.test(name);

    let score = 0;
    if (matchesTarget) score += 120;
    if (lang === 'id' && isIdExact) score += 45;
    if (lang === 'en' && isEnGb) score += 38;
    else if (lang === 'en' && isEnUs) score += 26;

    // Heavily favor male-named voices and penalize known female voices so male wins whenever available
    if (isMaleNamed) score += 95;
    else if (isAnyMaleNamed && matchesTarget) score += 60;
    if (isFemale) score -= 75;
    if (isNatural) score += 28;
    if (/google/i.test(name) && !isFemale) score += 10;

    // Strongly avoid choosing a wrong-language voice for Indonesian unless no ID/MS voice exists at all
    if (!matchesTarget) score -= 220;

    if (score > bestScore) {
      bestScore = score;
      bestVoice = v;
      bestIsFemale = isFemale;
    }
  }

  return {
    voice: bestVoice,
    needsBaritoneDrop: bestIsFemale || !(EN_MALE_BOOST_RE.test(bestVoice?.name || '') || ID_MALE_BOOST_RE.test(bestVoice?.name || '')),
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

/**
 * Pure bilingual (English / Bahasa Indonesia) broadcast line generator.
 * Deterministic when `variantSeed` is supplied (easy to unit-test).
 */
export function buildCommentarySpec(
  kind: CommentaryEventKind,
  ctx: CommentaryContext = {},
  variantSeed = Math.random() * 1000,
): CommentarySpec {
  const lang: CommentaryLang = ctx.lang === 'id' ? 'id' : 'en';
  const p = cleanName(ctx.player);
  const t = cleanName(ctx.team);
  const gk = cleanName(ctx.keeper);
  const mvp = cleanName(ctx.mvp);
  const fav = cleanName(ctx.favoredTeam);
  const hs = ctx.homeScore ?? 0;
  const as = ctx.awayScore ?? 0;
  const ht = cleanName(ctx.homeTeam) || (lang === 'id' ? 'Tuan Rumah' : 'Home');
  const at = cleanName(ctx.awayTeam) || (lang === 'id' ? 'Tim Tamu' : 'Away');

  if (lang === 'id') {
    const scoreTag =
      ctx.scoreState === 'equalizer'
        ? ` Kedudukan kembali imbang, ${hs} sama!`
        : ctx.scoreState === 'lead'
          ? ` ${t || 'Mereka'} kini unggul, ${hs} lawan ${as}!`
          : ctx.scoreState === 'extend'
            ? ` Keunggulan semakin menjauh menjadi ${hs} lawan ${as}!`
            : '';

    switch (kind) {
      case 'goal': {
        const lines = p
          ? [
              `GOOOOL! Penyelesaian yang sangat tenang dari ${p}${t ? ` untuk ${t}` : ''}!${scoreTag}`,
              `GOL! Luar biasa! ${p} berhasil menggetarkan jala gawang lawan!${scoreTag}`,
              `MASUK! Tendangan akurat dari ${p}, kiper tak berdaya!${scoreTag}`,
            ]
          : [
              `GOOOOL! Bola bersarang indah di dalam gawang!${scoreTag}`,
              `GOL! ${t ? `Suporter ${t} langsung bergemuruh!` : 'Penyelesaian yang luar biasa!'}${scoreTag}`,
            ];
        return { text: pick(lines, variantSeed), priority: 100, rate: 1.04, pitch: 1.04, cooldownMs: 1800 };
      }
      case 'goal_header': {
        const lines = p
          ? [
              `GOOOOL! Sundulan keras dari ${p}! Tak mampu dibendung!${scoreTag}`,
              `LUAR BIASA! ${p} menyambut bola di udara dan mencetak gol!${scoreTag}`,
            ]
          : [`GOOOOL! Sundulan tajam merobek jala gawang!${scoreTag}`];
        return { text: pick(lines, variantSeed), priority: 100, rate: 1.05, pitch: 1.05, cooldownMs: 1800 };
      }
      case 'goal_long': {
        const lines = p
          ? [
              `OH, TENDANGAN SPEKTAKULER! ${p} melepaskan roket dari luar kotak penalti!${scoreTag}`,
              `GOOOOL INDAH! Tembakan jarak jauh ${p} menghujam sudut gawang!${scoreTag}`,
            ]
          : [`GOOOOL! Sepakan keras dari jarak jauh benar-benar memukau!${scoreTag}`];
        return { text: pick(lines, variantSeed), priority: 100, rate: 1.06, pitch: 1.06, cooldownMs: 1800 };
      }
      case 'goal_pen':
        return {
          text: p
            ? `Sangat tenang! ${p} mengeksekusi penalti dengan sempurna!${scoreTag}`
            : `Gol dari titik putih! Eksekusi dingin!${scoreTag}`,
          priority: 95,
          rate: 1.03,
          pitch: 1.02,
          cooldownMs: 1600,
        };
      case 'dribble_run': {
        const lines = p
          ? [
              `${p} menggiring bola dengan percaya diri, terus menusuk ke depan.`,
              `Aksi individu dari ${p}, mencoba melewati kawalan lawan.`,
              `Bola di kaki ${p}, ia melaju kencang mencari celah di pertahanan.`,
              `${p} menguasai bola dengan rapat, membuka ruang serangan${t ? ` untuk ${t}` : ''}.`,
            ]
          : [
              `Serangan dibangun lewat aksi individu yang rapi.`,
              `Bola terus digiring maju mencari ruang tembak.`,
            ];
        return { text: pick(lines, variantSeed), priority: 48, rate: 1.01, pitch: 0.96, cooldownMs: 8800 };
      }
      case 'attack_build': {
        const lines = p
          ? [
              `Berbahaya! ${p} sudah masuk ke sepertiga akhir lapangan.`,
              `Peluang mulai terbuka, ${p} menekan tepat di depan kotak penalti!`,
            ]
          : [
              `Situasi berbahaya di depan kotak penalti!`,
              `${t || 'Tim penyerang'} terus mengurung pertahanan lawan.`,
            ];
        return { text: pick(lines, variantSeed), priority: 52, rate: 1.03, pitch: 0.99, cooldownMs: 11000 };
      }
      case 'prediction': {
        if (ctx.predictionReason === 'even' || !fav) {
          return {
            text: pick(
              [
                `Pertandingan berjalan sangat sengit. Sulit menebak pemenangnya, siapa pun bisa mencuri gol.`,
                `Tempo kedua tim sangat berimbang sejauh ini. Laga ini masih terbuka lebar bagi ${ht} maupun ${at}.`,
              ],
              variantSeed,
            ),
            priority: 62,
            rate: 0.98,
            pitch: 0.94,
            cooldownMs: 16000,
          };
        }
        if (ctx.predictionReason === 'late') {
          return {
            text: `Waktu makin menipis. Jika skor bertahan seperti ini, ${fav} tampaknya akan keluar sebagai pemenang.`,
            priority: 68,
            rate: 0.99,
            pitch: 0.96,
            cooldownMs: 16000,
          };
        }
        if (ctx.predictionReason === 'score') {
          return {
            text: pick(
              [
                `Melihat keunggulan dan kontrol permainan saat ini, ${fav} berpeluang besar memenangkan pertandingan.`,
                `Keunggulan sementara berpihak pada ${fav}. Mereka terlihat lebih tenang mengatur ritme laga.`,
              ],
              variantSeed,
            ),
            priority: 62,
            rate: 0.98,
            pitch: 0.94,
            cooldownMs: 16000,
          };
        }
        return {
          text: pick(
            [
              `Walau skor masih imbang, tekanan serangan dan dominasi bola membuat ${fav} sedikit lebih dijagokan menang.`,
              `Secara statistik peluang, ${fav} tampil lebih mengancam. Bisa saja mereka segera memecah kebuntuan.`,
            ],
            variantSeed,
          ),
          priority: 60,
          rate: 0.98,
          pitch: 0.94,
          cooldownMs: 16000,
        };
      }
      case 'late_drama':
        return {
          text:
            hs === as
              ? `Detik-detik terakhir! Skor masih sama kuat. Satu peluang lagi bisa menentukan segalanya!`
              : `Momen krusial di penghujung laga! Selisih hanya satu gol, ketegangan di stadion memuncak!`,
          priority: 72,
          rate: 1.03,
          pitch: 1.01,
          cooldownMs: 25000,
        };
      case 'red':
        return {
          text: p
            ? `Kartu merah! ${p} harus meninggalkan lapangan setelah pelanggaran berat!`
            : `Kartu merah dikeluarkan wasit! Situasi sulit bagi timnya!`,
          priority: 90,
          rate: 1.02,
          pitch: 1.01,
          cooldownMs: 2000,
        };
      case 'penalty_awarded':
        return {
          text: t
            ? `Penalti! Wasit menunjuk titik putih untuk ${t}!`
            : `Penalti! Kesempatan emas mencetak gol!`,
          priority: 88,
          rate: 1.04,
          pitch: 1.02,
          cooldownMs: 2200,
        };
      case 'yellow':
        return {
          text: p
            ? `Pelanggaran! Wasit mengacungkan kartu kuning kepada ${p}.`
            : `Kartu kuning diberikan wasit sebagai peringatan tegas.`,
          priority: 80,
          rate: 1.0,
          pitch: 0.96,
          cooldownMs: 2200,
        };
      case 'foul':
        return {
          text: p
            ? `Pelanggaran oleh ${p}. Tendangan bebas diberikan.`
            : `Peluit berbunyi, tendangan bebas untuk ${t || 'tim lawan'}.`,
          priority: 72,
          rate: 0.99,
          pitch: 0.95,
          cooldownMs: 2800,
        };
      case 'advantage':
        return {
          text: `Wasit memberi sinyal advantage, permainan tetap berlanjut.`,
          priority: 52,
          rate: 1.0,
          pitch: 0.96,
          cooldownMs: 5500,
        };
      case 'post':
        return {
          text: pick(['Membentur tiang gawang! Nyaris sekali!', 'Tiang gawang menyelamatkan! Sangat tipis!'], variantSeed),
          priority: 78,
          rate: 1.05,
          pitch: 1.03,
          cooldownMs: 2400,
        };
      case 'crossbar':
        return {
          text: pick(['Menerpa mistar gawang! Tendangan yang keras sekali!', 'Ah, membentur mistar! Kurang beruntung!'], variantSeed),
          priority: 78,
          rate: 1.05,
          pitch: 1.03,
          cooldownMs: 2400,
        };
      case 'save': {
        const lines = gk
          ? [
              `Penyelamatan gemilang dari ${gk}!`,
              `Masih bisa ditepis ${gk}! Refleks yang luar biasa!`,
              `${gk} menjaga gawangnya tetap aman!`,
            ]
          : [`Penyelamatan brilian dari penjaga gawang!`, `Bola berhasil diamankan kiper!`];
        return { text: pick(lines, variantSeed), priority: 74, rate: 1.04, pitch: 1.02, cooldownMs: 2400 };
      }
      case 'tip_over':
        return {
          text: gk
            ? `Bola ditepis tipis melewati mistar oleh ${gk}!`
            : `Tepisan ujung jari yang spektakuler melewati mistar!`,
          priority: 76,
          rate: 1.04,
          pitch: 1.03,
          cooldownMs: 2400,
        };
      case 'big_shot':
        return {
          text: p
            ? pick([`${p} melepaskan tembakan keras!`, `Tendangan langsung dari ${p}!`], variantSeed)
            : `Sepakan keras mengarah ke gawang!`,
          priority: 58,
          rate: 1.04,
          pitch: 1.01,
          cooldownMs: 3800,
        };
      case 'corner':
        return {
          text: t ? `Tendangan sudut untuk ${t}. Kesempatan bola mati.` : `Tendangan sudut telah diberikan.`,
          priority: 58,
          rate: 0.99,
          pitch: 0.96,
          cooldownMs: 4200,
        };
      case 'kickoff':
        return {
          text: `Selamat datang pemirsa! Kick off pertandingan antara ${ht} melawan ${at}. Mari kita saksikan!`,
          priority: 70,
          rate: 1.0,
          pitch: 0.97,
          cooldownMs: 4000,
        };
      case 'second_half':
        return {
          text: `Babak kedua dimulai! Skor sementara ${ht} ${hs}, ${at} ${as}.`,
          priority: 75,
          rate: 1.0,
          pitch: 0.97,
          cooldownMs: 4000,
        };
      case 'halftime': {
        const pred = fav
          ? ` Sejauh ini ${fav} terlihat sedikit lebih berpeluang jika mampu menjaga tempo.`
          : ` Pertarungan masih sangat seimbang untuk kedua tim.`;
        return {
          text: `Turun minum! Skor babak pertama ${ht} ${hs}, ${at} ${as}.${pred}`,
          priority: 86,
          rate: 0.98,
          pitch: 0.95,
          cooldownMs: 4000,
        };
      }
      case 'fulltime': {
        const winner =
          hs > as
            ? `${ht} keluar sebagai pemenang!`
            : as > hs
              ? `${at} berhasil membawa pulang kemenangan!`
              : `Pertandingan berakhir imbang!`;
        const mvpLine = mvp ? ` Pemain terbaik laga ini adalah ${mvp}.` : '';
        return {
          text: `Peluit panjang berbunyi! ${winner} Skor akhir ${hs} lawan ${as}.${mvpLine}`,
          priority: 96,
          rate: 0.99,
          pitch: 0.98,
          cooldownMs: 4000,
        };
      }
      case 'pen_saved':
        return {
          text: gk ? `Ditepis ${gk}! Penyelamatan krusial di adu penalti!` : `Tendangan penalti berhasil digagalkan kiper!`,
          priority: 88,
          rate: 1.05,
          pitch: 1.03,
          cooldownMs: 1400,
        };
      case 'pen_goal':
        return {
          text: p ? `${p} menuntaskannya dengan dingin!` : `Tendangan penalti masuk sempurna!`,
          priority: 88,
          rate: 1.04,
          pitch: 1.02,
          cooldownMs: 1400,
        };
      case 'pen_miss':
        return {
          text: `Melenceng! Tendangan penalti gagal menemui sasaran!`,
          priority: 86,
          rate: 1.03,
          pitch: 1.01,
          cooldownMs: 1400,
        };
      case 'feint':
        return {
          text: p ? `Gocekan memukau dari ${p}!` : `Gerak tipu yang sangat halus!`,
          priority: 45,
          rate: 1.02,
          pitch: 0.98,
          cooldownMs: 8500,
        };
      case 'steal':
        return {
          text: p ? `${p} berhasil merebut bola dengan bersih!` : `Intersep yang sangat rapi!`,
          priority: 46,
          rate: 1.01,
          pitch: 0.97,
          cooldownMs: 8200,
        };
    }
  }

  // English natural broadcast commentary
  const scoreTag =
    ctx.scoreState === 'equalizer'
      ? ` We are level again, ${hs} all!`
      : ctx.scoreState === 'lead'
        ? ` ${t || 'They'} take the lead, ${hs} to ${as}!`
        : ctx.scoreState === 'extend'
          ? ` That extends the advantage to ${hs} to ${as}!`
          : '';

  switch (kind) {
    case 'goal': {
      const lines = p
        ? [
            `GOAL! What a composed finish by ${p}${t ? ` for ${t}` : ''}!${scoreTag}`,
            `GOAL! ${p} buries it into the back of the net!${scoreTag}`,
            `IT'S IN! Brilliant strike from ${p}${t ? `, and ${t} erupt` : ''}!${scoreTag}`,
          ]
        : [
            `GOAL! ${t ? `${t} find the breakthrough!` : 'What a brilliant finish!'}${scoreTag}`,
            `IT'S IN THE NET! ${t ? `Huge moment for ${t}!` : 'Clinical finishing!'}${scoreTag}`,
          ];
      return { text: pick(lines, variantSeed), priority: 100, rate: 1.06, pitch: 1.04, cooldownMs: 1800 };
    }
    case 'goal_header': {
      const lines = p
        ? [
            `GOAL! Towering header by ${p}! Unstoppable!${scoreTag}`,
            `OH! What a bullet header from ${p}${t ? ` for ${t}` : ''}!${scoreTag}`,
          ]
        : [`GOAL! A thunderous header hits the net!${scoreTag}`];
      return { text: pick(lines, variantSeed), priority: 100, rate: 1.06, pitch: 1.05, cooldownMs: 1800 };
    }
    case 'goal_long': {
      const lines = p
        ? [
            `OH, WHAT A SCREAMER! ${p} rockets it home from distance!${scoreTag}`,
            `GOAL! Absolute thunderbolt by ${p}${t ? ` for ${t}` : ''}!${scoreTag}`,
          ]
        : [`OH, WHAT A SCREAMER from way outside the box!${scoreTag}`];
      return { text: pick(lines, variantSeed), priority: 100, rate: 1.07, pitch: 1.06, cooldownMs: 1800 };
    }
    case 'goal_pen':
      return {
        text: p ? `Cool as you like! ${p} converts the penalty!${scoreTag}` : `Scored from the penalty spot!${scoreTag}`,
        priority: 95,
        rate: 1.04,
        pitch: 1.02,
        cooldownMs: 1600,
      };
    case 'dribble_run': {
      const lines = p
        ? [
            `${p} glides forward on the ball, looking to unlock the defence.`,
            `Confident run from ${p}, carrying it smoothly down the pitch.`,
            `${p} on the dribble now, searching for an opening${t ? ` for ${t}` : ''}.`,
            `Lovely close control by ${p}, weaving past pressure.`,
          ]
        : [
            `Smooth run forward with the ball at feet.`,
            `Driving into space now, keeping the defenders guessing.`,
          ];
      return { text: pick(lines, variantSeed), priority: 48, rate: 1.01, pitch: 0.96, cooldownMs: 8800 };
    }
    case 'attack_build': {
      const lines = p
        ? [
            `Danger brewing here. ${p} works into the final third.`,
            `${p} advances near the penalty box. Space opening up!`,
          ]
        : [
            `Real pressure around the penalty area now.`,
            `${t || 'The attacking side'} are pushing hard for an opening.`,
          ];
      return { text: pick(lines, variantSeed), priority: 52, rate: 1.03, pitch: 0.98, cooldownMs: 11000 };
    }
    case 'prediction': {
      if (ctx.predictionReason === 'even' || !fav) {
        return {
          text: pick(
            [
              `Too close to call at the moment. Both ${ht} and ${at} look capable of grabbing the next goal.`,
              `It is finely poised out there. Anyone could walk away with the win from here.`,
            ],
            variantSeed,
          ),
          priority: 62,
          rate: 0.98,
          pitch: 0.93,
          cooldownMs: 16000,
        };
      }
      if (ctx.predictionReason === 'late') {
        return {
          text: `Time is running out. Judging by the scoreline, ${fav} look like taking the victory here.`,
          priority: 68,
          rate: 0.99,
          pitch: 0.95,
          cooldownMs: 16000,
        };
      }
      if (ctx.predictionReason === 'score') {
        return {
          text: pick(
            [
              `The way they are controlling the tempo, ${fav} look strong favourites to win this match.`,
              `With the lead in hand, ${fav} are firmly in the driver's seat right now.`,
            ],
            variantSeed,
          ),
          priority: 62,
          rate: 0.98,
          pitch: 0.93,
          cooldownMs: 16000,
        };
      }
      return {
        text: pick(
          [
            `Scores are level, but on balance of play and shots created, ${fav} look the likelier winners.`,
            `Watch ${fav} here. Their possession and attacking pressure suggest a breakthrough could be coming.`,
          ],
          variantSeed,
        ),
        priority: 60,
        rate: 0.98,
        pitch: 0.93,
        cooldownMs: 16000,
      };
    }
    case 'late_drama':
      return {
        text:
          hs === as
            ? `Final moments now, and it is still level! One more chance could decide it all!`
            : `Nervy final seconds! Only one goal separates the sides right now!`,
        priority: 72,
        rate: 1.03,
        pitch: 1.0,
        cooldownMs: 25000,
      };
    case 'red':
      return {
        text: p ? `Red card! ${p} is sent off!` : 'Red card! Straight off the pitch!',
        priority: 90,
        rate: 1.03,
        pitch: 1.01,
        cooldownMs: 2000,
      };
    case 'penalty_awarded':
      return {
        text: t ? `Penalty! The referee points to the spot for ${t}!` : 'Penalty! Huge moment!',
        priority: 88,
        rate: 1.04,
        pitch: 1.02,
        cooldownMs: 2200,
      };
    case 'yellow':
      return {
        text: p ? `Foul! Yellow card shown to ${p}.` : 'Caution! Yellow card from the referee.',
        priority: 80,
        rate: 1.0,
        pitch: 0.96,
        cooldownMs: 2200,
      };
    case 'foul':
      return {
        text: p ? `Foul by ${p}. Free kick awarded.` : `Whistle goes. Free kick${t ? ` to ${t}` : ''}.`,
        priority: 72,
        rate: 0.99,
        pitch: 0.95,
        cooldownMs: 2600,
      };
    case 'advantage':
      return {
        text: 'Advantage played by the referee.',
        priority: 52,
        rate: 1.01,
        pitch: 0.96,
        cooldownMs: 5000,
      };
    case 'post':
      return {
        text: pick(['Off the post! Inches away!', 'Clatters the upright! So close!'], variantSeed),
        priority: 78,
        rate: 1.06,
        pitch: 1.03,
        cooldownMs: 2400,
      };
    case 'crossbar':
      return {
        text: pick(['Off the crossbar! What a strike!', 'Rattles the bar! Unlucky!'], variantSeed),
        priority: 78,
        rate: 1.06,
        pitch: 1.03,
        cooldownMs: 2400,
      };
    case 'save': {
      const lines = gk
        ? [`What a save by ${gk}!`, `Denied by ${gk}! Great reflexes!`, `${gk} keeps it out!`]
        : ['What a save by the keeper!', 'Brilliant stop in goal!'];
      return { text: pick(lines, variantSeed), priority: 74, rate: 1.04, pitch: 1.02, cooldownMs: 2400 };
    }
    case 'tip_over':
      return {
        text: gk ? `Tipped over the bar by ${gk}!` : 'Superb fingertip save over the bar!',
        priority: 76,
        rate: 1.05,
        pitch: 1.02,
        cooldownMs: 2400,
      };
    case 'big_shot':
      return {
        text: p ? pick([`${p} lets fly!`, `${p} strikes from range!`], variantSeed) : 'Big strike on goal!',
        priority: 58,
        rate: 1.05,
        pitch: 1.01,
        cooldownMs: 3800,
      };
    case 'corner':
      return {
        text: t ? `Corner kick for ${t}.` : 'Corner kick earned.',
        priority: 58,
        rate: 1.0,
        pitch: 0.96,
        cooldownMs: 4000,
      };
    case 'kickoff':
      return {
        text: `Welcome everyone! We are underway between ${ht} and ${at}.`,
        priority: 70,
        rate: 1.01,
        pitch: 0.97,
        cooldownMs: 4000,
      };
    case 'second_half':
      return {
        text: `Second half underway. ${ht} ${hs}, ${at} ${as}.`,
        priority: 75,
        rate: 1.0,
        pitch: 0.97,
        cooldownMs: 4000,
      };
    case 'halftime': {
      const pred = fav
        ? ` On the balance of play, ${fav} look slightly favoured going into the break.`
        : ` It is completely even at the break.`;
      return {
        text: `Halftime! The score is ${ht} ${hs}, ${at} ${as}.${pred}`,
        priority: 86,
        rate: 0.98,
        pitch: 0.95,
        cooldownMs: 4000,
      };
    }
    case 'fulltime': {
      const winner = hs > as ? `${ht} win!` : as > hs ? `${at} win!` : `It ends in a draw!`;
      const mvpLine = mvp ? ` Player of the match goes to ${mvp}.` : '';
      return {
        text: `Fulltime! ${winner} Final score, ${hs} to ${as}.${mvpLine}`,
        priority: 96,
        rate: 0.99,
        pitch: 0.97,
        cooldownMs: 4000,
      };
    }
    case 'pen_saved':
      return {
        text: gk ? `Saved by ${gk} in the shootout!` : 'Penalty saved!',
        priority: 88,
        rate: 1.05,
        pitch: 1.02,
        cooldownMs: 1400,
      };
    case 'pen_goal':
      return {
        text: p ? `${p} buries it from the spot!` : 'Clinical penalty!',
        priority: 88,
        rate: 1.04,
        pitch: 1.01,
        cooldownMs: 1400,
      };
    case 'pen_miss':
      return {
        text: 'Missed! Off target from the spot!',
        priority: 86,
        rate: 1.03,
        pitch: 1.01,
        cooldownMs: 1400,
      };
    case 'feint':
      return {
        text: p ? `Slick skill from ${p}!` : 'Lovely skill on the ball!',
        priority: 45,
        rate: 1.02,
        pitch: 0.98,
        cooldownMs: 8500,
      };
    case 'steal':
      return {
        text: p ? `${p} wins it back!` : 'Clean interception!',
        priority: 46,
        rate: 1.01,
        pitch: 0.97,
        cooldownMs: 8200,
      };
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
  return nextPriority >= 80 || nextPriority > activePriority + 15;
}

class CommentatorEngine {
  public enabled = true;
  public volume = 0.85;
  public muted = false;
  public lang: CommentaryLang = 'en';

  private lastAtByKind = new Map<CommentaryEventKind, number>();
  private lastAnyAt = 0;
  private activePriority = 0;
  private cachedVoice: SpeechSynthesisVoice | null = null;
  private cachedLang: CommentaryLang | null = null;
  private cachedNeedsBaritone = false;
  private listenerAttached = false;

  private getSynth(): SpeechSynthesis | null {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return null;
    return window.speechSynthesis;
  }

  private ensureVoicesListener(synth: SpeechSynthesis): void {
    if (this.listenerAttached) return;
    this.listenerAttached = true;
    try {
      synth.addEventListener?.('voiceschanged', () => {
        this.cachedVoice = null;
        this.cachedLang = null;
      });
    } catch {
      // Ignore older browser engines
    }
  }

  public setLanguage(next: CommentaryLang): void {
    if (this.lang !== next) {
      this.lang = next;
      this.cachedVoice = null;
      this.cachedLang = null;
    }
  }

  private resolveVoice(lang: CommentaryLang): { voice: SpeechSynthesisVoice | null; needsBaritoneDrop: boolean } {
    const synth = this.getSynth();
    if (!synth) return { voice: null, needsBaritoneDrop: true };
    this.ensureVoicesListener(synth);
    if (this.cachedLang === lang && this.cachedVoice) {
      return { voice: this.cachedVoice, needsBaritoneDrop: this.cachedNeedsBaritone };
    }
    const voices = synth.getVoices();
    if (voices.length === 0) return { voice: null, needsBaritoneDrop: true };
    const picked = pickMaleVoice(voices, lang);
    this.cachedVoice = picked.voice;
    this.cachedLang = lang;
    this.cachedNeedsBaritone = picked.needsBaritoneDrop;
    return picked;
  }

  public unlock(): void {
    const synth = this.getSynth();
    if (!synth) return;
    try {
      this.resolveVoice(this.lang);
      if (synth.paused) synth.resume();
    } catch {
      // Speech API unavailable
    }
  }

  private configureUtterance(
    utter: SpeechSynthesisUtterance,
    lang: CommentaryLang,
    baseRate: number,
    basePitch: number,
  ): void {
    const { voice, needsBaritoneDrop } = this.resolveVoice(lang);
    if (voice) utter.voice = voice;
    utter.lang = voice?.lang || (lang === 'id' ? 'id-ID' : 'en-GB');
    utter.rate = Math.max(0.86, Math.min(1.16, baseRate));
    // Always keep male pitch register; drop further if OS only ships a female/neutral voice
    const tunedPitch = needsBaritoneDrop ? basePitch * 0.74 : basePitch * 0.94;
    utter.pitch = Math.max(0.62, Math.min(1.12, tunedPitch));
    utter.volume = Math.max(0, Math.min(1, this.volume));
  }

  public say(kind: CommentaryEventKind, ctx: CommentaryContext = {}): void {
    if (!this.enabled || this.muted || this.volume < 0.02) return;
    const synth = this.getSynth();
    if (!synth) return;

    const lang = ctx.lang ?? this.lang;
    const spec = buildCommentarySpec(kind, { ...ctx, lang });
    const now = performance.now();
    const lastKind = this.lastAtByKind.get(kind) || 0;
    const speaking = synth.speaking || synth.pending;

    if (!shouldSpeakCommentary(spec.priority, spec.cooldownMs, now, lastKind, speaking, this.activePriority)) {
      return;
    }
    if (spec.priority < 75 && now - this.lastAnyAt < 1800) return;

    this.lastAtByKind.set(kind, now);
    this.lastAnyAt = now;
    this.activePriority = spec.priority;

    try {
      if (speaking) synth.cancel();
      const utter = new SpeechSynthesisUtterance(spec.text);
      this.configureUtterance(utter, lang, spec.rate, spec.pitch);
      utter.onend = () => {
        if (this.activePriority === spec.priority) this.activePriority = 0;
      };
      utter.onerror = () => {
        if (this.activePriority === spec.priority) this.activePriority = 0;
      };
      synth.speak(utter);
    } catch {
      // Safe no-op on restricted browsers/webviews
    }
  }

  public testVoice(langOverride?: CommentaryLang): void {
    const synth = this.getSynth();
    if (!synth) return;
    const lang = langOverride ?? this.lang;
    this.setLanguage(lang);
    this.unlock();
    try {
      synth.cancel();
      const text =
        lang === 'id'
          ? 'Halo pemirsa! Suara komentator siap menemani jalannya pertandingan langsung dari stadion.'
          : 'Good evening everyone! Match commentary is live, and we are ready for kick off.';
      const utter = new SpeechSynthesisUtterance(text);
      this.configureUtterance(utter, lang, 1.0, 0.96);
      utter.volume = Math.max(0.15, Math.min(1, this.volume));
      synth.speak(utter);
    } catch {
      // Safe no-op
    }
  }

  public cancel(): void {
    const synth = this.getSynth();
    if (!synth) return;
    try {
      synth.cancel();
      this.activePriority = 0;
    } catch {
      // Safe no-op
    }
  }

  public resetCooldowns(): void {
    this.lastAtByKind.clear();
    this.lastAnyAt = 0;
    this.activePriority = 0;
  }
}

export const COMMENTATOR = new CommentatorEngine();
