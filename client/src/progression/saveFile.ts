import { dustBalance, mergeProfiles, ProfileSchema, starsTotal, type Profile } from '@ppp/shared';

/**
 * Save files: move progress between computers (Settings → General → Save data). One computer
 * exports its save as a small JSON file; the other merges that file into its own save.
 */
const APP = 'putt-putt-planet';
/** Real saves are a few KB; anything far bigger is the wrong file. */
export const MAX_SAVE_BYTES = 2 * 1024 * 1024;

export interface SaveFile {
  app: typeof APP;
  kind: 'save';
  format: 1;
  /** Game version that wrote it (for bug reports). */
  game: string;
  savedAt: string;
  profile: Profile;
}

export function exportSave(profile: Profile, game: string, now = new Date()): string {
  const file: SaveFile = { app: APP, kind: 'save', format: 1, game, savedAt: now.toISOString(), profile };
  return JSON.stringify(file, null, 2);
}

/** File name for an exported save, e.g. putt-putt-planet-save-Lucas-2026-12-14.json. */
export function saveFileName(name: string, d = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0');
  const who = name.replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '');
  return `${APP}-save-${who ? `${who}-` : ''}${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}.json`;
}

/** The profile inside a save file. Throws an Error with a message for the player. */
export function parseSave(text: string): Profile {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new Error("That isn't a Putt-Putt Planet save file");
  }
  const file = raw as Partial<SaveFile> | null;
  if (!file || typeof file !== 'object' || file.app !== APP || file.kind !== 'save')
    throw new Error("That isn't a Putt-Putt Planet save file");
  if (file.format !== 1)
    throw new Error('That save is from a newer version. Update the game, then try again');
  const parsed = ProfileSchema.safeParse(file.profile);
  const p = parsed.success ? parsed.data : null;
  // Nobody can spend more than they earned: a file that says so would wipe out the balance.
  if (!p || p.coinsSpent > p.coinsEarned || p.hopper.dustSpent > p.hopper.dustEarned)
    throw new Error("That save file is damaged and can't be read");
  return p;
}

/**
 * This computer's save with the other one's progress added. Uses the same rules as online sync
 * (union of unlocks, best of every record and running total), so merging the same file twice, or
 * back and forth, never counts anything double. This computer keeps its own identity, name,
 * outfit and keepsake.
 */
export function mergeSaves(mine: Profile, other: Profile): Profile {
  // mergeProfiles prefers its second argument for the name, loadout and keepsake.
  const parsed = ProfileSchema.safeParse({ ...mergeProfiles(other, mine), id: mine.id });
  if (!parsed.success) throw new Error("Those two saves can't be merged");
  return parsed.data;
}

/** Whether merging would change anything that counts (key and list order don't). */
export function sameProgress(a: Profile, b: Profile): boolean {
  return canonical(a) === canonical(b);
}

function canonical(p: Profile): string {
  return JSON.stringify(p, (_k, v: unknown) => {
    if (Array.isArray(v)) return v.every((x) => typeof x === 'string') ? [...(v as string[])].sort() : v;
    if (v && typeof v === 'object')
      return Object.fromEntries(Object.entries(v).sort(([x], [y]) => (x < y ? -1 : x > y ? 1 : 0)));
    return v;
  });
}

export interface SaveRow {
  label: string;
  mine: number;
  other: number;
  merged: number;
}

/** What the merge dialog compares. */
export function compareSaves(mine: Profile, other: Profile, merged: Profile): SaveRow[] {
  const row = (label: string, of: (p: Profile) => number): SaveRow => ({
    label,
    mine: of(mine),
    other: of(other),
    merged: of(merged),
  });
  return [
    row('Level', (p) => p.level),
    row('Stars', starsTotal),
    row('Skins', (p) => p.owned.length),
    row('Achievements', (p) => p.achievements.length),
    row('Gems and golden balls', (p) => p.collected.length),
    row('Best Hopper stage', (p) => p.hopper.bestStage),
    row('Coins', (p) => p.coins),
    row('Stardust', (p) => dustBalance(p.hopper)),
  ];
}
