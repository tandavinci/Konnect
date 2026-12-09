import path from 'path';
import { AUTH_DIR } from './global-setup';
import { api, tokenOf } from './media-helpers';

export interface MakeTeam { id: string; name: string; dopId: string }

/** A fresh team owned by the seeded director with the seeded dop on it. One per call, so reruns never collide. */
export async function createTeam(label: string): Promise<MakeTeam> {
  const director = tokenOf('director');
  const dop = tokenOf('dop');
  const me = await api(dop, 'GET', '/auth/me');
  const dopId: string = me.body.data.id ?? me.body.data.user?.id;
  const name = `E2E ${label} ${Date.now()}`;
  const team = await api(director, 'POST', '/teams', { name });
  if (team.status !== 201) throw new Error(`could not create a team: HTTP ${team.status}`);
  const add = await api(director, 'POST', `/teams/${team.body.data.id}/members`, { user_id: dopId, role: 'Cinematographer' });
  if (add.status !== 201) throw new Error(`could not add the dop: HTTP ${add.status}`);
  return { id: team.body.data.id, name, dopId };
}

export const directorState = path.join(AUTH_DIR, 'director.json');
export const dopState = path.join(AUTH_DIR, 'dop.json');
