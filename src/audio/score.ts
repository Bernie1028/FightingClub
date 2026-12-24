/** Original battle and title music as data, in the miyako-bushi (in) scale on D: D E♭ G A B♭. */
export type Instrument = 'shamisen' | 'koto' | 'flute' | 'bass' | 'taiko' | 'shime' | 'kane';

export interface Note {
  /** Position in 16th notes from the start of the loop. */
  step: number;
  instrument: Instrument;
  /** MIDI pitch; ignored by drums. */
  pitch: number;
  velocity: number;
  /** Length in 16ths. */
  length: number;
}

export interface Track {
  bpm: number;
  steps: number;
  notes: readonly Note[];
}

export type TrackId = 'title' | 'battle';

const SCALE = [0, 1, 5, 7, 8] as const;
const ROOT = 62;
const BAR = 16;

/** Scale degree → MIDI; degree 5 is the root one octave up. */
export function degree(d: number, octave = 0): number {
  const index = ((d % SCALE.length) + SCALE.length) % SCALE.length;
  return ROOT + SCALE[index]! + 12 * (Math.floor(d / SCALE.length) + octave);
}

type Phrase = readonly (readonly [step: number, degree: number, length: number])[];

function play(instrument: Instrument, bar: number, phrase: Phrase, velocity: number, octave = 0): Note[] {
  return phrase.map(([step, d, length]) => ({ step: bar * BAR + step, instrument, pitch: degree(d, octave), velocity, length }));
}

/** 'X' accent, 'x' normal, 'o' ghost, '.' rest. */
function drum(instrument: Instrument, bar: number, pattern: string): Note[] {
  const level: Readonly<Record<string, number>> = { X: 1, x: 0.65, o: 0.35 };
  return [...pattern].flatMap((c, i) => (level[c] ? [{ step: bar * BAR + i, instrument, pitch: 0, velocity: level[c], length: 1 }] : []));
}

const RIFF_A: Phrase = [[0, 0, 2], [2, 0, 1], [3, 1, 1], [4, 3, 2], [6, 2, 2], [8, 0, 2], [10, 0, 1], [11, 1, 1], [12, 2, 2], [14, 1, 2]];
const RIFF_B: Phrase = [[0, 5, 2], [2, 4, 1], [3, 3, 1], [4, 4, 2], [6, 3, 2], [8, 2, 1], [9, 3, 1], [10, 2, 1], [11, 1, 1], [12, 0, 4]];
const RIFF_C: Phrase = [[0, 3, 1], [1, 3, 1], [2, 4, 2], [4, 5, 2], [6, 6, 1], [7, 5, 1], [8, 4, 2], [10, 3, 2], [12, 2, 1], [13, 3, 1], [14, 4, 2]];
const RIFF_D: Phrase = [[0, 8, 2], [2, 7, 1], [3, 6, 1], [4, 5, 2], [6, 4, 2], [8, 5, 1], [9, 4, 1], [10, 3, 1], [11, 2, 1], [12, 1, 2], [14, 0, 2]];
const FLUTE_1: Phrase = [[0, 5, 10], [10, 6, 2], [12, 5, 4]];
const FLUTE_2: Phrase = [[0, 3, 6], [6, 4, 2], [8, 3, 8]];
const FLUTE_3: Phrase = [[0, 8, 8], [8, 7, 4], [12, 6, 4]];
const FLUTE_4: Phrase = [[0, 5, 14]];

function battle(): Track {
  const riffs = [RIFF_A, RIFF_B, RIFF_A, RIFF_C, RIFF_A, RIFF_B, RIFF_C, RIFF_D];
  const flutes = [FLUTE_1, FLUTE_2, FLUTE_3, FLUTE_4];
  const roots = [0, 0, 2, 3, 0, 0, 4, 3];
  const notes: Note[] = [];
  for (let bar = 0; bar < 16; bar++) {
    const isFill = bar % 8 === 7;
    const isSecondHalf = bar >= 8;
    notes.push(...play('shamisen', bar, riffs[bar % 8]!, 0.7));
    notes.push(...play('bass', bar, [0, 3, 6, 8, 11, 14].map((s) => [s, roots[bar % 8]!, 2] as const), 0.75, -2));
    notes.push(...drum('taiko', bar, isFill ? 'X..xX.x.X.xxXxXX' : bar % 2 ? 'X..x..x.X.x...x.' : 'X..x..x.X..x..x.'));
    notes.push(...drum('shime', bar, isFill ? 'xoxoxoxoxxxxXXXX' : '..x.x.xo..x.x.xo'));
    if (bar % 4 === 0) notes.push(...drum('kane', bar, 'x...............'));
    if (isSecondHalf) {
      notes.push(...play('flute', bar, flutes[bar % 4]!, 0.5, 1));
      notes.push(...play('koto', bar, [[2, 5, 2], [6, 7, 2], [10, 8, 2], [14, 7, 2]], 0.35));
    }
  }
  return { bpm: 138, steps: 16 * BAR, notes };
}

function title(): Track {
  const arpeggios: Phrase[] = [
    [[0, 0, 8], [4, 3, 6], [6, 5, 6], [8, 6, 8], [12, 5, 6]],
    [[0, 2, 8], [4, 4, 6], [8, 7, 8], [11, 6, 4], [14, 5, 4]],
    [[0, 3, 8], [4, 5, 6], [6, 8, 6], [10, 7, 6]],
    [[0, 1, 8], [4, 3, 6], [8, 5, 10]],
  ];
  const flutes = [FLUTE_1, FLUTE_4, FLUTE_2, FLUTE_4];
  const notes: Note[] = [];
  for (let bar = 0; bar < 8; bar++) {
    notes.push(...play('koto', bar, arpeggios[bar % 4]!, 0.55));
    notes.push(...play('bass', bar, [[0, [0, 2, 3, 1][bar % 4]!, 14]], 0.4, -2));
    if (bar >= 4) notes.push(...play('flute', bar, flutes[bar % 4]!, 0.4));
    if (bar % 4 === 0) notes.push(...drum('taiko', bar, 'x.......o.......'));
    if (bar % 4 === 2) notes.push(...drum('kane', bar, '........o.......'));
  }
  return { bpm: 72, steps: 8 * BAR, notes };
}

export const TRACKS: Readonly<Record<TrackId, Track>> = { title: title(), battle: battle() };
