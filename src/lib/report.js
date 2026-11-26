import { CUSTOM_GROUP } from './defaults';
import { comparableSessions, gymOf, gymsOf, gymsWithData, splitsByGym } from './gyms';
import { mondayOf, muscleOrder, sessionKcal, strengthLevel, weeklyVolume, WEEK_MS } from './stats';
import { fmtW, isStalling, main, seriesFor } from './training';

/**
 * Rapport d'entraînement en texte (Markdown léger) : lisible dans WhatsApp ou un mail pour un coach,
 * et prêt à coller dans une IA. Fabriqué sur le téléphone, avec les seules données de l'app.
 */

const DAY_FMT = { day: 'numeric', month: 'short' };
const day = (ts) => new Date(ts).toLocaleDateString('fr-FR', DAY_FMT);
const pct = (a, b) => (b > 0 ? Math.round(((a - b) / b) * 100) : null);
const signed = (n) => (n > 0 ? `+${n}` : `${n}`);
const rir = (s) => (s.rir == null ? '' : s.rir === 0 ? ' échec' : ` RIR ${s.rir >= 4 ? '4+' : s.rir}`);
const setText = (s, unit = 'kg') => (s.w > 0 ? `${fmtW(s.w)}×${s.r}${rir(s)}` : `${s.r} reps${unit === 'reps' ? '' : ' (PDC)'}${rir(s)}`);
const SEX = { h: 'Homme', f: 'Femme' };

export const AI_PROMPT =
  'Tu es un coach expert en hypertrophie musculaire et en biomécanique. Analyse le rapport ci-dessous : régularité, volume par muscle, ' +
  'progression exercice par exercice, intensité (reps en réserve), déséquilibres et stagnations. Donne mes points forts, mes points faibles, ' +
  'et des ajustements concrets et chiffrés pour les 4 prochaines semaines (exercices, séries, fourchettes de reps, charges). Pose-moi des questions si une information te manque.';

/** Âge à partir de l'année de naissance. */
export const ageOf = (birthYear, now = Date.now()) => (birthYear ? new Date(now).getFullYear() - birthYear : null);

/** Ligne « Athlète » : seulement ce qui est renseigné. */
export function athleteLine(profile, now = Date.now()) {
  const parts = [profile.name];
  if (profile.sex) parts.push(SEX[profile.sex]);
  if (ageOf(profile.birthYear, now)) parts.push(`${ageOf(profile.birthYear, now)} ans`);
  if (profile.height) parts.push(`${(profile.height / 100).toFixed(2).replace('.', ',')} m`);
  if (profile.bw) parts.push(`${fmtW(profile.bw)} kg`);
  return parts.join(' · ');
}

export function buildReport(state, { weeks = 8, now = Date.now(), journal = true, prompt = false } = {}) {
  const profile = state.profiles.find((p) => p.id === state.profileId) ?? state.profiles[0];
  const byId = Object.fromEntries(state.exercises.map((e) => [e.id, e]));
  const all = state.sessions.filter((s) => s.profileId === profile.id);
  const firstMonday = mondayOf(now) - (weeks - 1) * WEEK_MS;
  const inPeriod = all.filter((s) => s.startedAt >= firstMonday && s.startedAt <= now);
  const gyms = gymsOf(profile);
  const gymName = (s) => gyms.find((g) => g.id === gymOf(s, profile))?.name;
  const L = [];

  if (prompt) L.push(AI_PROMPT, '', '---', '');
  L.push(`# Rapport d’entraînement — ${weeks} semaines`);
  L.push(`Période : ${day(firstMonday)} → ${day(now)} ${new Date(now).getFullYear()}`);
  L.push(`Athlète : ${athleteLine(profile, now)}`);
  if (profile.coachNote?.trim()) L.push(`Contexte : ${profile.coachNote.trim()}`);
  L.push('Conventions : charges en kg ; aux haltères, poids d’UNE haltère. RIR = reps en réserve (0 = échec). 1RM estimé = Epley sur reps + RIR.');

  if (!inPeriod.length) {
    L.push('', 'Aucune séance sur la période.');
    return L.join('\n');
  }

  // ── Résumé
  const perWeek = Array.from({ length: weeks }, (_, k) => {
    const start = firstMonday + k * WEEK_MS;
    return new Set(inPeriod.filter((s) => s.startedAt >= start && s.startedAt < start + WEEK_MS).map((s) => new Date(s.startedAt).toDateString())).size;
  });
  const minutes = inPeriod.map((s) => Math.max(1, Math.round(((s.endedAt ?? s.startedAt) - s.startedAt) / 60e3)));
  const kcal = inPeriod.map((s) => sessionKcal(s, profile.bw).kcal);
  const avg = (xs) => Math.round(xs.reduce((a, b) => a + b, 0) / xs.length);
  L.push('', '## Résumé');
  const trained = perWeek.filter((n) => n > 0).length;
  L.push(`- ${inPeriod.length} séances sur ${weeks} semaines ; ${trained} semaine${trained > 1 ? 's' : ''} entraînée${trained > 1 ? 's' : ''}, ${(inPeriod.length / trained).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} séance${inPeriod.length / trained >= 2 ? 's' : ''} par semaine entraînée`);
  L.push(`- Séances par semaine : ${perWeek.join(' · ')}`);
  L.push(`- Durée moyenne : ${avg(minutes)} min · ≈ ${avg(kcal)} kcal actives par séance (estimation)`);
  if (gyms.length > 1) {
    const counts = gyms.map((g) => [g.name, inPeriod.filter((s) => gymOf(s, profile) === g.id).length]).filter(([, n]) => n);
    L.push(`- Salles : ${counts.map(([n, c]) => `${n} (${c})`).join(', ')} — machines et poulies comparées salle par salle`);
  }

  // ── Volume : séries dures (RIR ≤ 3) par muscle et par semaine, en moyenne
  const sums = {};
  for (let k = 0; k < weeks; k++) {
    if (!perWeek[k]) continue; // moyenne sur les semaines entraînées (sinon les semaines d'avant le début faussent tout)
    const v = weeklyVolume(inPeriod, byId, firstMonday + k * WEEK_MS);
    for (const [g, n] of Object.entries(v.byGroup)) sums[g] = (sums[g] ?? 0) + n;
  }
  const groups = muscleOrder(sums);
  if (groups.length) {
    L.push('', '## Volume moyen par muscle (séries dures par semaine entraînée ; ½ pour les muscles secondaires et les drop sets ; repère 10–20)');
    for (const g of groups) L.push(`- ${g} : ${(sums[g] / trained).toLocaleString('fr-FR', { maximumFractionDigits: 1 })}`);
  }

  // ── Progression par exercice (une ligne par salle pour les machines)
  const used = {};
  for (const s of inPeriod) for (const it of s.items) if (main(it.sets).length) used[it.exerciseId] = (used[it.exerciseId] ?? 0) + 1;
  const ids = Object.keys(used).sort((a, b) => used[b] - used[a]);
  L.push('', '## Progression par exercice (début → fin de période)');
  for (const id of ids) {
    const ex = byId[id];
    const places = splitsByGym(ex, profile) ? gymsWithData(inPeriod, id, profile) : [null];
    for (const place of places) {
      const histPool = place ? comparableSessions(all, ex, place.id, profile) : all;
      const pool = histPool.filter((s) => s.startedAt >= firstMonday && s.startedAt <= now);
      const series = seriesFor(pool, id);
      if (!series.points.length) continue;
      const a = series.points[0];
      const b = series.points.at(-1);
      const unit = series.unit;
      const tags = [ex?.pair && '2 haltères (poids d’une)', ex?.range && `fourchette ${ex.range[0]}–${ex.range[1]}`, place && `salle : ${place.name}`, ex?.group === CUSTOM_GROUP && 'exercice perso'].filter(Boolean);
      L.push('', `### ${ex?.name ?? 'Exercice supprimé'} — ${series.points.length} séance${series.points.length > 1 ? 's' : ''}${tags.length ? ` · ${tags.join(' · ')}` : ''}`);
      const change = pct(b.value, a.value);
      L.push(`- ${series.bw ? 'Reps max' : '1RM estimé'} : ${fmtW(a.value)} → ${fmtW(b.value)} ${unit}${change != null && series.points.length > 1 ? ` (${signed(change)} %)` : ''}`);
      L.push(`- Meilleure série : ${setText(a.best, unit)} (${day(a.at)}) → ${setText(b.best, unit)} (${day(b.at)})`);
      L.push(`- Dernière séance (${day(b.at)}) : ${b.sets.map((s) => setText(s, unit)).join(' · ')}`);
      if (isStalling(seriesFor(histPool, id).points.map((p) => p.value))) L.push('- ⚠ Stagne depuis 3 séances');
    }
  }

  // ── Niveau de force (mouvements de référence, si le poids de corps est connu)
  if (profile.bw) {
    const ref = [['squat', 'Squat'], ['developpe-couche', 'Développé couché'], ['souleve-de-terre', 'Soulevé de terre'], ['developpe-militaire', 'Développé militaire']];
    const rows = ref.flatMap(([id, name]) => {
      const pts = seriesFor(inPeriod, id).points;
      if (!pts.length || seriesFor(inPeriod, id).bw) return [];
      const best = Math.max(...pts.map((p) => p.value));
      const lvl = strengthLevel(best, profile.bw, id, profile.sex ?? 'h');
      return lvl ? [`- ${name} : ${fmtW(best)} kg estimés = ${lvl.ratio.toLocaleString('fr-FR', { maximumFractionDigits: 2 })}× le poids de corps → ${lvl.level}`] : [];
    });
    if (rows.length) L.push('', '## Niveau de force (1RM estimé ÷ poids de corps, repères indicatifs)', ...rows);
  }

  // ── Journal détaillé
  if (journal) {
    L.push('', '## Journal des séances');
    for (const s of [...inPeriod].reverse()) {
      const mins = Math.max(1, Math.round(((s.endedAt ?? s.startedAt) - s.startedAt) / 60e3));
      L.push('', `**${new Date(s.startedAt).toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' })} — ${s.name}**${gyms.length > 1 ? ` (${gymName(s)})` : ''} · ${mins} min`);
      for (const it of s.items) {
        const sets = it.sets.filter((x) => !x.wu);
        if (!sets.length) continue;
        L.push(`- ${byId[it.exerciseId]?.name ?? 'Exercice supprimé'} : ${sets.map((x) => (x.t === 'drop' ? `drop ${setText(x)}` : setText(x))).join(' · ')}`);
      }
    }
  }
  L.push('', '— Généré par GymLog');
  return L.join('\n');
}
