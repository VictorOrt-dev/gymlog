import { describe, expect, it } from 'vitest';
import { initialState, migrate, planFromChoice, VERSION } from '../src/lib/defaults';
import { moveSessionToDay } from '../src/lib/session';

describe('Planning du premier lancement', () => {
  it('distribue les séances gardées dans l’ordre sur les jours choisis', () => {
    expect(planFromChoice([4, 0, 2], ['push', 'pull', 'legs'])).toEqual(['push', null, 'pull', null, 'legs', null, null]);
  });
  it('boucle quand il y a plus de jours que de séances', () => {
    expect(planFromChoice([0, 1, 3, 4], ['up', 'low'])).toEqual(['up', 'low', null, 'up', 'low', null, null]);
  });
  it('aucune séance → semaine vide', () => expect(planFromChoice([0, 2], [])).toEqual(Array(7).fill(null)));
});

describe('Écran de bienvenue', () => {
  it('une installation neuve le montre', () => expect(initialState().onboarded).toBe(false));
  it('des données existantes (sans le drapeau) ne le montrent pas', () => {
    const { onboarded, ...old } = initialState(); // eslint-disable-line no-unused-vars
    expect(migrate(old).onboarded).toBe(true);
  });
  it('le drapeau est conservé', () => expect(migrate(initialState()).onboarded).toBe(false));
});

describe('Changer la date d’une séance', () => {
  const start = new Date(2026, 10, 12, 18, 30).getTime();
  const session = { id: 's', startedAt: start, endedAt: start + 3600e3, items: [{ exerciseId: 'squat', sets: [{ w: 100, r: 5, rir: 1, at: start + 600e3 }, { w: 100, r: 5, rir: 1 }] }] };
  it('garde l’heure, la durée et l’écart entre les séries', () => {
    const m = moveSessionToDay(session, new Date(2026, 10, 11).getTime());
    expect(new Date(m.startedAt)).toEqual(new Date(2026, 10, 11, 18, 30));
    expect(m.endedAt - m.startedAt).toBe(3600e3);
    expect(m.items[0].sets[0].at - m.startedAt).toBe(600e3);
    expect(m.items[0].sets[1].at).toBeUndefined();
  });
  it('même jour → séance inchangée', () => expect(moveSessionToDay(session, new Date(2026, 10, 12, 8).getTime())).toBe(session));
});

describe('Renommer une séance type', async () => {
  const { renameTemplateIn } = await import('../src/lib/session');
  const state = {
    templates: [{ id: 't1', name: 'Nouvelle séance' }, { id: 't2', name: 'Legs' }],
    sessions: [{ id: 's1', templateId: 't1', name: 'Nouvelle séance' }, { id: 's2', templateId: 't2', name: 'Legs' }],
    drafts: { p1: { templateId: 't1', name: 'Nouvelle séance' } },
  };
  it('renomme la séance type, son historique et la séance en cours', () => {
    const s = renameTemplateIn(state, 't1', '  Bras  ');
    expect(s.templates[0].name).toBe('Bras');
    expect(s.sessions.map((x) => x.name)).toEqual(['Bras', 'Legs']);
    expect(s.drafts.p1.name).toBe('Bras');
  });
  it('un nom vide ou identique ne change rien', () => {
    expect(renameTemplateIn(state, 't1', '   ')).toBe(state);
    expect(renameTemplateIn(state, 't2', 'Legs')).toBe(state);
  });
});

describe('Renommer un exercice', async () => {
  const { exerciseNameError } = await import('../src/lib/defaults');
  const ex = [{ id: 'squat', name: 'Squat' }, { id: 'dc', name: 'Développé couché' }];
  it('accepte une variante', () => expect(exerciseNameError(ex, 'dc', 'Développé couché prise serrée')).toBeNull());
  it('accepte de garder son propre nom', () => expect(exerciseNameError(ex, 'dc', 'developpe couche')).toBeNull());
  it('refuse un nom vide', () => expect(exerciseNameError(ex, 'dc', '   ')).toMatch(/nom/));
  it('refuse le nom d’un autre exercice (accents et majuscules ignorés)', () => expect(exerciseNameError(ex, 'dc', ' SQUAT ')).toBe('« Squat » existe déjà.'));
});

describe('Mise à jour v4 → v5 : rien ne se perd', () => {
  const v4 = () => {
    const s = initialState();
    const pid = s.profileId;
    s.v = 4;
    s.exercises = s.exercises.map((e) =>
      e.id === 'leg-extension' ? { ...e, range: [10, 15] } : e.id === 'curl-barre' ? { ...e, range: [12, 20] } : e,
    );
    s.exercises.push({ id: 'perso', name: 'Machine du fond', group: 'Perso', inc: 2.5, rest: 90, range: [10, 15], sec: [] });
    s.sessions = [{ id: 's1', profileId: pid, templateId: null, name: 'Jambes', startedAt: 1, endedAt: 2, items: [{ exerciseId: 'leg-extension', sets: [{ w: 80, r: 8, rir: 1 }, { w: 80, r: 9, rir: 0 }] }] }];
    s.notes = { [pid]: { 'leg-extension': 'Dossier cran 4' } };
    s.drafts = { [pid]: { id: 'd1', profileId: pid, templateId: null, name: 'En cours', startedAt: 3, form: 'ok', items: [{ exerciseId: 'squat', sets: [{ w: 100, r: 5, rir: 2 }] }] } };
    s.deload = { [pid]: 123 };
    s.profiles = s.profiles.map((p) => ({ ...p, name: 'Victor', bw: 80, sex: 'h' }));
    s.lastExport = 99;
    s.onboarded = true;
    return s;
  };

  it('historique, notes, séance en cours, séances types, planning, profil : identiques', () => {
    const before = v4();
    const after = migrate(structuredClone(before));
    for (const key of ['sessions', 'notes', 'drafts', 'templates', 'plans', 'profiles', 'deload', 'lastExport', 'profileId', 'onboarded']) expect(after[key]).toEqual(before[key]);
    expect(after.exercises.map((e) => e.id)).toEqual(before.exercises.map((e) => e.id));
    expect(after.exercises.map((e) => e.name)).toEqual(before.exercises.map((e) => e.name));
  });
  it('seules les isolations encore sur l’ancien défaut passent en 8–12', () => {
    const ex = Object.fromEntries(migrate(v4()).exercises.map((e) => [e.id, e.range]));
    expect(ex['leg-extension']).toEqual([8, 12]);
    expect(ex['curl-barre']).toEqual([12, 20]); // réglé à la main : gardé
    expect(ex.perso).toEqual([10, 15]); // exercice perso : gardé
    expect(ex.squat).toEqual([5, 8]);
  });
  it('ne s’applique qu’une fois : un 10–15 choisi après la mise à jour reste', () => {
    const once = migrate(v4());
    once.exercises = once.exercises.map((e) => (e.id === 'leg-extension' ? { ...e, range: [10, 15] } : e));
    expect(migrate(once).exercises.find((e) => e.id === 'leg-extension').range).toEqual([10, 15]);
    expect(migrate(once).v).toBe(VERSION);
  });
  it('une sauvegarde v4 se restaure dans la nouvelle version', async () => {
    const { parseBackup } = await import('../src/lib/backup');
    const before = v4();
    const res = parseBackup(JSON.stringify({ app: 'gymlog', ...before }));
    expect(res.ok).toBe(true);
    expect(res.data.notes).toEqual(before.notes);
    expect(res.data.sessions).toEqual(before.sessions);
    expect(res.data.drafts).toEqual(before.drafts);
  });
});

describe('Effort visé, volume en séries dures, variantes', async () => {
  const { effortOf, BIOMECH, libraryExercises } = await import('../src/lib/defaults');
  const { hardSets, crowdedSessions } = await import('../src/lib/stats');
  it('gros polyarticulaires « lourds », machines et isolation « légers » — même si le repos a été changé', () => {
    expect(effortOf({ id: 'developpe-couche', rest: 60 })).toBe('heavy');
    expect(effortOf({ id: 'squat' })).toBe('heavy');
    expect(effortOf({ id: 'leg-extension', rest: 180 })).toBe('light');
    expect(effortOf({ id: 'developpe-couche-machine' })).toBe('light');
    expect(effortOf({ id: 'perso', rest: 150 })).toBe('heavy'); // exercice perso : d'après son repos
  });
  it('séries dures : RIR ≤ 3 comptent 1, drop set ½, RIR 4+ et échauffements 0', () => {
    expect(hardSets([{ w: 80, r: 8, rir: 1 }, { w: 80, r: 8, rir: 3 }, { w: 60, r: 10, rir: 4 }, { w: 40, r: 10, rir: null, wu: true }, { w: 60, r: 8, rir: 0, t: 'drop' }])).toBe(2.5);
  });
  it('signale un muscle au-delà de 10 séries dures dans une séance', () => {
    const byId = { a: { group: 'Pectoraux' }, b: { group: 'Pectoraux' } };
    const sets = (n) => Array.from({ length: n }, () => ({ w: 50, r: 10, rir: 1 }));
    const s = [{ name: 'Push', startedAt: 1000, items: [{ exerciseId: 'a', sets: sets(6) }, { exerciseId: 'b', sets: sets(5) }] }, { name: 'Push 2', startedAt: 2000, items: [{ exerciseId: 'a', sets: sets(10) }] }];
    expect(crowdedSessions(s, byId, 0)).toEqual([{ group: 'Pectoraux', sets: 11, at: 1000, name: 'Push' }]);
  });
  it('chaque variante suggérée existe dans la bibliothèque, et diffère de l’exercice', () => {
    const ids = new Set(libraryExercises().map((e) => e.id));
    for (const [id, v] of Object.entries(BIOMECH)) {
      expect(ids.has(id), id).toBe(true);
      if (v.alt) {
        expect(ids.has(v.alt), v.alt).toBe(true);
        expect(v.alt).not.toBe(id);
      } else expect(v.tip).toBeTruthy();
    }
  });
});

describe('Calories estimées', async () => {
  const { sessionKcal, activeMinutes } = await import('../src/lib/stats');
  const t0 = 1_000_000;
  const mk = (rir, mins, { at = true, endedAfter = mins } = {}) => ({
    startedAt: t0,
    endedAt: t0 + endedAfter * 60e3,
    items: [{ exerciseId: 'x', sets: [{ w: 80, r: 8, rir, ...(at ? { at: t0 + 60e3 } : {}) }, { w: 80, r: 8, rir, ...(at ? { at: t0 + (mins - 2) * 60e3 } : {}) }] }],
  });
  it('(MET − 1) × poids × heures, arrondi à 5 kcal', () => {
    expect(sessionKcal(mk(2, 60), 80)).toMatchObject({ met: 5, kcal: 320 }); // 4 × 80 × 1 h
  });
  it('l’effort réel module l’intensité', () => {
    expect(sessionKcal(mk(0, 60), 80).met).toBe(6);
    expect(sessionKcal(mk(4, 60), 80).met).toBe(3.5);
  });
  it('une séance oubliée ouverte ne gonfle pas le compteur', () => {
    expect(activeMinutes(mk(2, 60, { endedAfter: 300 }))).toBe(60); // séries de 1 à 58 min (+3) = 60, même si la séance est restée ouverte 5 h
    expect(activeMinutes(mk(2, 60, { at: false, endedAfter: 400 }))).toBe(180);
  });
  it('sans poids de corps : calcul sur 75 kg, signalé', () => expect(sessionKcal(mk(2, 60))).toMatchObject({ kcal: 300, assumedBw: true }));
});

describe('Option « 2 haltères »', async () => {
  const { tonnage, loadFactor } = await import('../src/lib/training');
  const { buildSummary } = await import('../src/lib/summary');
  const { parseBackup, serializeBackup } = await import('../src/lib/backup');

  it('le tonnage compte les deux mains, le poids noté reste celui d’une haltère', () => {
    const sets = [{ w: 28, r: 8, rir: 1 }, { w: 28, r: 7, rir: 0 }];
    expect(tonnage(sets)).toBe(420);
    expect(tonnage(sets, loadFactor({ pair: true }))).toBe(840);
    expect(loadFactor({})).toBe(1);
  });

  it('le récapitulatif additionne en tenant compte de l’option', () => {
    const draft = { profileId: 'p', templateId: null, name: 'Pec', startedAt: 10, items: [{ exerciseId: 'dd', sets: [{ w: 28, r: 8, rir: 1 }] }, { exerciseId: 'dc', sets: [{ w: 80, r: 8, rir: 1 }] }] };
    expect(buildSummary(draft, [], 20, (id) => (id === 'dd' ? 2 : 1)).kg).toBe(28 * 8 * 2 + 640);
  });

  it('mise à jour v5 → v6 : cochée sur les exercices à deux haltères de la bibliothèque, rien d’autre ne bouge', () => {
    const v5 = initialState();
    v5.v = 5;
    v5.exercises = v5.exercises.map(({ pair, ...e }) => e); // eslint-disable-line no-unused-vars
    v5.exercises.push({ id: 'perso', name: 'Développé décliné haltère', group: 'Perso', inc: 2.5, rest: 120, range: [8, 12], sec: [] });
    v5.sessions = [{ id: 's', profileId: v5.profileId, startedAt: 1, endedAt: 2, items: [{ exerciseId: 'curl-halteres', sets: [{ w: 14, r: 10, rir: 1 }] }] }];
    v5.notes = { [v5.profileId]: { 'curl-halteres': 'Prise neutre' } };
    const after = migrate(structuredClone(v5));
    const byId = Object.fromEntries(after.exercises.map((e) => [e.id, e]));
    expect(byId['curl-halteres'].pair).toBe(true);
    expect(byId['developpe-couche-halteres'].pair).toBe(true);
    expect(byId['rowing-haltere'].pair).toBeUndefined(); // un bras
    expect(byId['developpe-couche'].pair).toBeUndefined(); // barre
    expect(byId.perso.pair).toBeUndefined(); // exercice perso : à cocher soi-même
    for (const key of ['sessions', 'notes', 'templates', 'plans', 'profiles', 'drafts']) expect(after[key]).toEqual(v5[key]);
    expect(after.exercises.map(({ pair, ...e }) => e)).toEqual(v5.exercises); // eslint-disable-line no-unused-vars
  });

  it('un « non » choisi après la mise à jour reste', () => {
    const s = migrate(initialState());
    s.exercises = s.exercises.map((e) => (e.id === 'curl-halteres' ? { ...e, pair: false } : e));
    expect(migrate(s).exercises.find((e) => e.id === 'curl-halteres').pair).toBe(false);
  });

  it('sauvegarde : l’option est gardée, une valeur absurde refusée', () => {
    const s = initialState();
    expect(parseBackup(serializeBackup(s)).data.exercises.find((e) => e.id === 'curl-halteres').pair).toBe(true);
    s.exercises[0] = { ...s.exercises[0], pair: 'oui' };
    expect(parseBackup(serializeBackup(s)).error).toMatch(/2 haltères/);
  });
});

describe('Séance ouverte un jour, faite plus tard', async () => {
  const { startFromSets } = await import('../src/lib/session');
  const monday18 = new Date(2026, 10, 16, 18, 0).getTime();
  const tue1630 = new Date(2026, 10, 17, 16, 30).getTime();
  const late = { id: 'x', startedAt: monday18, endedAt: tue1630 + 70 * 60e3, items: [{ exerciseId: 'a', sets: [{ w: 50, r: 10, rir: 1, at: tue1630 }, { w: 50, r: 9, rir: 0, at: tue1630 + 60 * 60e3 }] }] };
  it('le début est recalé 5 min avant la 1re série : bon jour, vraie durée', () => {
    const s = startFromSets(late);
    expect(new Date(s.startedAt)).toEqual(new Date(2026, 10, 17, 16, 25));
    expect((s.endedAt - s.startedAt) / 60e3).toBe(75);
    expect(s.items).toBe(late.items);
  });
  it('une séance normale ne bouge pas (même objet)', () => {
    const ok = { ...late, startedAt: tue1630 - 10 * 60e3 };
    expect(startFromSets(ok)).toBe(ok);
    const noAt = { ...late, items: [{ exerciseId: 'a', sets: [{ w: 50, r: 10, rir: 1 }] }] };
    expect(startFromSets(noAt)).toBe(noAt);
  });
  it('mise à jour v6 → v7 : seule la séance mal datée est réparée, et l’historique reste trié', () => {
    const s = initialState();
    s.v = 6;
    const normal = { id: 'n', profileId: s.profileId, startedAt: monday18 - 864e5, endedAt: monday18 - 864e5 + 3600e3, items: [{ exerciseId: 'a', sets: [{ w: 1, r: 1, rir: 1, at: monday18 - 864e5 + 60e3 }] }] };
    s.sessions = [normal, { ...late, profileId: s.profileId }];
    s.notes = { [s.profileId]: { a: 'note' } };
    const after = migrate(structuredClone(s));
    expect(after.sessions[0]).toEqual(normal);
    expect(new Date(after.sessions[1].startedAt).getDate()).toBe(17);
    expect(after.notes).toEqual(s.notes);
    expect(after.templates).toEqual(s.templates);
  });
});

describe('Salles : les machines se comparent salle par salle', async () => {
  const { gymOf, currentGym, comparableSessions, splitsByGym, latestGymFor, gymsWithData } = await import('../src/lib/gyms');
  const { lastPerformances } = await import('../src/lib/training');
  const profile = { id: 'p', gyms: [{ id: 'a', name: 'Maison' }, { id: 'b', name: 'Basic' }], gymId: 'b' };
  const S = (id, gymId, w, at) => ({ id, profileId: 'p', startedAt: at, gymId, items: [{ exerciseId: 'leg-extension', sets: [{ w, r: 10, rir: 1 }] }, { exerciseId: 'curl-halteres', sets: [{ w: 14, r: 10, rir: 1 }] }] });
  const sessions = [S('s1', undefined, 80, 1), S('s2', 'b', 50, 2), S('s3', 'zzz', 82.5, 3)];
  const machine = { id: 'leg-extension', machine: true };
  const free = { id: 'curl-halteres', pair: true };

  it('une séance sans salle (ou d’une salle supprimée) appartient à la salle principale', () => {
    expect(sessions.map((s) => gymOf(s, profile))).toEqual(['a', 'b', 'a']);
    expect(currentGym(profile)).toBe('b');
    expect(currentGym({ gyms: profile.gyms, gymId: 'zzz' })).toBe('a');
  });
  it('machine : seules les séances de la même salle comptent', () => {
    expect(comparableSessions(sessions, machine, 'b', profile).map((s) => s.id)).toEqual(['s2']);
    expect(lastPerformances(comparableSessions(sessions, machine, 'a', profile), 'p')['leg-extension'].sets[0].w).toBe(82.5);
    expect(lastPerformances(comparableSessions(sessions, machine, 'b', profile), 'p')['leg-extension'].sets[0].w).toBe(50);
  });
  it('haltères, barres : comparés partout', () => expect(comparableSessions(sessions, free, 'b', profile)).toBe(sessions));
  it('une seule salle : rien n’est séparé', () => expect(splitsByGym(machine, { gyms: [profile.gyms[0]] })).toBe(false));
  it('courbes : salle de la dernière fois, et salles qui ont des données', () => {
    expect(latestGymFor(sessions, 'leg-extension', profile)).toBe('a');
    expect(gymsWithData(sessions, 'leg-extension', profile).map((g) => g.id)).toEqual(['a', 'b']);
  });
  it('mise à jour v7 → v8 : salle principale ajoutée, aucune séance réécrite, machines cochées', () => {
    const s = initialState();
    s.v = 7;
    s.profiles = s.profiles.map(({ gyms, gymId, ...p }) => p); // eslint-disable-line no-unused-vars
    s.exercises = s.exercises.map(({ machine, ...e }) => e); // eslint-disable-line no-unused-vars
    s.exercises.push({ id: 'perso', name: 'Ma machine', group: 'Perso', inc: 5, rest: 90, range: [8, 12], sec: [] });
    s.sessions = [{ id: 'x', profileId: s.profileId, startedAt: 1, endedAt: 2, items: [{ exerciseId: 'leg-extension', sets: [{ w: 80, r: 8, rir: 1 }] }] }];
    const after = migrate(structuredClone(s));
    expect(after.sessions).toEqual(s.sessions);
    expect(after.profiles[0].gyms).toEqual([{ id: 'salle-principale', name: 'Ma salle' }]);
    const byId = Object.fromEntries(after.exercises.map((e) => [e.id, e]));
    expect(byId['leg-extension'].machine).toBe(true);
    expect(byId['ecarte-poulie'].machine).toBe(true);
    expect(byId['developpe-couche'].machine).toBeUndefined();
    expect(byId['curl-halteres'].machine).toBeUndefined();
    expect(byId.perso.machine).toBeUndefined(); // perso : à cocher soi-même
  });
});

describe('Rapport pour coach / IA', async () => {
  const { buildReport, athleteLine, ageOf } = await import('../src/lib/report');
  const now = new Date(2026, 10, 26, 12).getTime();
  const at = (daysAgo, h = 18) => new Date(2026, 10, 26 - daysAgo, h).getTime();
  const state = () => {
    const s = migrate(initialState());
    s.profiles = s.profiles.map((p) => ({ ...p, name: 'Victor', sex: 'h', bw: 80, height: 180, birthYear: 1999, coachNote: 'Épaule droite sensible' }));
    const pid = s.profileId;
    const mk = (id, daysAgo, items) => ({ id, profileId: pid, templateId: null, name: 'Push', startedAt: at(daysAgo), endedAt: at(daysAgo) + 60 * 60e3, items });
    s.sessions = [
      mk('old', 120, [{ exerciseId: 'developpe-couche', sets: [{ w: 60, r: 8, rir: 2 }] }]), // hors période
      mk('a', 40, [{ exerciseId: 'developpe-couche', sets: [{ w: 40, r: 10, rir: null, wu: true }, { w: 80, r: 8, rir: 2 }, { w: 80, r: 7, rir: 1 }] }, { exerciseId: 'curl-halteres', sets: [{ w: 14, r: 10, rir: 1 }] }]),
      mk('b', 3, [{ exerciseId: 'developpe-couche', sets: [{ w: 85, r: 8, rir: 2 }, { w: 85, r: 6, rir: 0 }, { w: 65, r: 10, rir: 0, t: 'drop' }] }]),
    ];
    return s;
  };

  it('athlète : seulement ce qui est renseigné', () => {
    expect(athleteLine({ name: 'Victor', sex: 'h', bw: 80, height: 180, birthYear: 1999 }, now)).toBe('Victor · Homme · 27 ans · 1,80 m · 80 kg');
    expect(athleteLine({ name: 'Léa' })).toBe('Léa');
    expect(ageOf(null)).toBeNull();
  });
  it('contient profil, résumé, volume, progression, niveau et journal — sans échauffements ni séance hors période', () => {
    const r = buildReport(state(), { weeks: 8, now });
    expect(r).toContain('Athlète : Victor · Homme · 27 ans · 1,80 m · 80 kg');
    expect(r).toContain('Contexte : Épaule droite sensible');
    expect(r).toContain('- 2 séances sur 8 semaines ; 2 semaines entraînées, 1 séance par semaine entraînée');
    expect(r).toContain('- Pectoraux : 2,3\n'); // (2 + 2,5 séries dures) / 2 semaines entraînées — les semaines vides ne diluent pas
    expect(r).toContain('## Volume moyen par muscle');
    expect(r).toMatch(/### Développé couché — 2 séances · fourchette 5–8/);
    expect(r).toContain('- 1RM estimé : 106,5 → 113,5 kg (+7 %)'); // 80×8 RIR 2 → 85×8 RIR 2
    expect(r).toContain('Dernière séance (23 nov.) : 85×8 RIR 2 · 85×6 échec');
    expect(r).toMatch(/### Curl haltères — 1 séance · 2 haltères \(poids d’une\)/);
    expect(r).toContain('## Niveau de force');
    expect(r).toContain('drop 65×10 échec');
    expect(r).not.toContain('40×10'); // échauffement
    expect(r).not.toContain('60×8'); // hors période
  });
  it('options : sans journal, avec consigne pour une IA', () => {
    const r = buildReport(state(), { weeks: 8, now, journal: false, prompt: true });
    expect(r.startsWith('Tu es un coach expert')).toBe(true);
    expect(r).not.toContain('## Journal des séances');
  });
  it('période vide : un rapport clair, sans erreur', () => expect(buildReport(state(), { weeks: 1, now: at(-30) })).toContain('Aucune séance sur la période.'));
});
