import type { CardId } from './cards';

/**
 * V2.0 crew roles: picked before a Planet Hopper run and kept until it ends. A role has something
 * that is always on and a Club Card only it can hold. What the perks do is in HopperMatch (and
 * the Sniper's longer aim line in the client).
 */
export const ROLE_IDS = ['sniper', 'medic', 'trickster', 'scout'] as const;
export type RoleId = (typeof ROLE_IDS)[number];

export interface RoleDef {
  id: RoleId;
  icon: string;
  name: string;
  /** What is always on. Two players with the same role count once for a team perk. */
  perk: string;
  card: CardId;
  color: string;
}

export const ROLES: Record<RoleId, RoleDef> = {
  sniper: {
    id: 'sniper',
    icon: '🎯',
    name: 'Sniper',
    perk: 'Your aim line reaches twice as far.',
    card: 'called',
    color: '#ff7a6b',
  },
  medic: {
    id: 'medic',
    icon: '💗',
    name: 'Medic',
    perk: 'Picking up costs the team one heart less.',
    card: 'second',
    color: '#ff8fc4',
  },
  trickster: {
    id: 'trickster',
    icon: '🎱',
    name: 'Trickster',
    perk: 'Holing out off a wall refunds you a stroke.',
    card: 'split',
    color: '#ffc93d',
  },
  scout: {
    id: 'scout',
    icon: '🧭',
    name: 'Scout',
    perk: 'Every fork has one more door.',
    card: 'beacon',
    color: '#6fd0b4',
  },
};

export const isRole = (id: unknown): id is RoleId => (ROLE_IDS as readonly unknown[]).includes(id);

/** A role nobody on the crew has yet, or else the one the fewest have. */
export function missingRole(taken: readonly (RoleId | null | undefined)[]): RoleId {
  const count = (r: RoleId) => taken.filter((t) => t === r).length;
  return ROLE_IDS.reduce((best, r) => (count(r) < count(best) ? r : best));
}

/** Give everyone who has not picked a role one the crew is missing. */
export function fillRoles<P extends { role?: RoleId | null }>(players: P[]): (P & { role: RoleId })[] {
  const taken = players.map((p) => p.role);
  return players.map((p) => {
    const role = p.role ?? missingRole(taken);
    if (!p.role) taken.push(role);
    return { ...p, role };
  });
}
