/**
 * Salles (logique pure, testée).
 * Un kilo de barre ou d'haltère est le même partout ; sur une machine ou une poulie, non (leviers, cames, poulies).
 * Les exercices « dépend de la machine » ne se comparent donc qu'aux séances faites dans la même salle.
 * Une séance sans salle (historique d'avant cette fonction) appartient à la salle principale (la première).
 */

export const DEFAULT_GYM = { id: 'salle-principale', name: 'Ma salle' };

export const gymsOf = (profile) => (profile?.gyms?.length ? profile.gyms : [DEFAULT_GYM]);

/** La salle d'une séance (salle supprimée ou absente → salle principale). */
export function gymOf(session, profile) {
  const gyms = gymsOf(profile);
  return gyms.some((g) => g.id === session?.gymId) ? session.gymId : gyms[0].id;
}

/** La salle courante : celle de la dernière séance commencée (ou la principale). */
export const currentGym = (profile) => {
  const gyms = gymsOf(profile);
  return gyms.some((g) => g.id === profile?.gymId) ? profile.gymId : gyms[0].id;
};

/** Faut-il séparer les salles pour cet exercice ? Seulement s'il dépend de la machine ET qu'il y a plusieurs salles. */
export const splitsByGym = (exercise, profile) => !!exercise?.machine && gymsOf(profile).length > 1;

/** Séances comparables pour un exercice dans une salle donnée. */
export function comparableSessions(sessions, exercise, gymId, profile) {
  if (!splitsByGym(exercise, profile)) return sessions;
  return sessions.filter((s) => gymOf(s, profile) === gymId);
}

/** Salle où l'exercice a été fait en dernier (pour les courbes de Progrès), ou la salle courante. */
export function latestGymFor(sessions, exerciseId, profile) {
  for (let i = sessions.length - 1; i >= 0; i--) {
    if (sessions[i].items.some((it) => it.exerciseId === exerciseId && it.sets.length)) return gymOf(sessions[i], profile);
  }
  return currentGym(profile);
}

/** Salles où l'exercice a déjà été fait (dans l'ordre des salles). */
export function gymsWithData(sessions, exerciseId, profile) {
  const used = new Set(sessions.filter((s) => s.items.some((it) => it.exerciseId === exerciseId && it.sets.length)).map((s) => gymOf(s, profile)));
  return gymsOf(profile).filter((g) => used.has(g.id));
}
