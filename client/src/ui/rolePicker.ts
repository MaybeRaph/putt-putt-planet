import { CARDS, ROLES, ROLE_IDS, isRole, type RoleId } from '@ppp/shared';
import { cardArt } from './CardHand';
import { h } from './dom';

/** The four crew roles to choose from, with what the chosen one does underneath. */
export function rolePicker(current: string | undefined, pick: (role: RoleId) => void): HTMLElement {
  const role = isRole(current) ? ROLES[current] : null;
  return h(
    'div',
    { class: 'role-pick' },
    h(
      'div',
      { class: 'role-row', role: 'radiogroup', 'aria-label': 'Crew role' },
      ...ROLE_IDS.map((id) =>
        h(
          'button',
          {
            class: `role-tile ${id === current ? 'on' : ''}`,
            style: `--role:${ROLES[id].color}`,
            role: 'radio',
            'aria-checked': id === current ? 'true' : 'false',
            title: ROLES[id].perk,
            onclick: () => pick(id),
          },
          h('span', { class: 'role-ic' }, ROLES[id].icon),
          h('b', {}, ROLES[id].name),
        ),
      ),
    ),
    role
      ? h(
          'div',
          { class: 'role-info', style: `--role:${role.color}` },
          cardArt(role.card, 'role-card'),
          h(
            'div',
            {},
            h('p', {}, h('b', {}, 'Always on: '), role.perk),
            h('p', {}, h('b', {}, `${CARDS[role.card].name}: `), CARDS[role.card].desc),
          ),
        )
      : h('div', { class: 'role-info none' }, 'Pick a role, or you get one the crew is missing.'),
  );
}

export const roleChip = (id: RoleId): HTMLElement =>
  h(
    'span',
    { class: 'role-chip', style: `--role:${ROLES[id].color}`, title: ROLES[id].perk },
    `${ROLES[id].icon} ${ROLES[id].name}`,
  );
