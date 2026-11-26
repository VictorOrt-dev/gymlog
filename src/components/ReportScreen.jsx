import { useMemo, useState } from 'react';
import { athleteLine, buildReport } from '../lib/report';
import { useStore } from '../lib/store';
import { Segmented } from './Charts';
import { Back } from './Icons';
import SettingsSheet from './SettingsSheet';
import { useToast } from './Toast';

/** Interrupteur iOS sur une ligne entière (44 px et plus). */
const Toggle = ({ label, hint, on, onChange }) => (
  <button type="button" role="switch" aria-checked={on} onClick={() => onChange(!on)} className="sep flex min-h-14 w-full items-center gap-3 py-2 pl-4 pr-3 text-left active:bg-fill-hi">
    <span className="min-w-0 flex-1">
      <span className="block text-[17px]">{label}</span>
      {hint && <span className="block text-[13px] leading-snug text-muted">{hint}</span>}
    </span>
    <span className={`relative h-[31px] w-[51px] shrink-0 rounded-full transition-colors ${on ? 'bg-pink' : 'bg-fill-hi'}`} aria-hidden="true">
      <span className={`absolute top-[2px] h-[27px] w-[27px] rounded-full bg-white shadow transition-transform ${on ? 'translate-x-[22px]' : 'translate-x-[2px]'}`} />
    </span>
  </button>
);

/**
 * Rapport pour un coach ou une IA : profil, régularité, volume par muscle, progression de chaque exercice, journal.
 * Texte simple (lisible dans WhatsApp, un mail, ou collé dans une IA). Fabriqué ici, envoyé seulement si tu le décides.
 */
export default function ReportScreen({ open, onClose }) {
  const { state, setProfileInfo } = useStore();
  const notify = useToast();
  const [weeks, setWeeks] = useState(8);
  const [journal, setJournal] = useState(true);
  const [prompt, setPrompt] = useState(false);
  const [settings, setSettings] = useState(false);
  const profile = state.profiles.find((p) => p.id === state.profileId) ?? state.profiles[0];
  const text = useMemo(() => (open ? buildReport(state, { weeks, journal, prompt }) : ''), [open, state, weeks, journal, prompt]);
  if (!open) return null;

  const missing = [!profile.sex && 'sexe', !profile.bw && 'poids', !profile.height && 'taille', !profile.birthYear && 'âge'].filter(Boolean);
  const fileName = `gymlog-rapport-${new Date().toISOString().slice(0, 10)}.txt`;

  const share = async () => {
    const file = new File([text], fileName, { type: 'text/plain' });
    try {
      if (navigator.canShare?.({ files: [file] })) await navigator.share({ files: [file], title: 'Rapport d’entraînement' });
      else if (navigator.share) await navigator.share({ title: 'Rapport d’entraînement', text });
      else {
        const a = document.createElement('a');
        a.href = URL.createObjectURL(file);
        a.download = fileName;
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 1000);
      }
    } catch {
      /* partage annulé */
    }
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      notify('Rapport copié : colle-le dans un message ou une IA');
    } catch {
      notify('Copie impossible : utilise « Envoyer »');
    }
  };

  return (
    <>
    <div role="dialog" aria-modal="true" aria-label="Rapport pour ton coach" className="fixed inset-0 z-50 animate-sheet overflow-y-auto overscroll-contain bg-black">
      <header className="sticky top-0 z-10 border-b-[0.5px] border-line/70 bg-black/80 pt-[env(safe-area-inset-top)] backdrop-blur-xl">
        <div className="mx-auto flex h-14 max-w-md items-center px-2">
          <button onClick={onClose} className="flex h-11 items-center pr-2 text-[17px] text-pink active:opacity-50">
            <Back className="h-6 w-6" strokeWidth={2.5} />
            Progrès
          </button>
        </div>
      </header>

      <div className="mx-auto max-w-md px-4 pb-44 pt-2">
        <p className="text-[15px] font-medium text-muted">Pour un coach ou une IA</p>
        <h1 className="text-[30px] font-bold leading-tight tracking-tight">Rapport d’entraînement</h1>

        <div className="mt-4">
          <Segmented
            label="Période"
            options={[
              [4, '4 semaines'],
              [8, '8 semaines'],
              [12, '12 semaines'],
            ]}
            value={weeks}
            onChange={setWeeks}
            size="h-11 text-[13px]"
          />
        </div>

        <div className="mt-4 rounded-2xl bg-card px-4 py-3">
          <p className="text-[13px] font-medium text-muted">Athlète</p>
          <p className="mt-0.5 text-[17px] font-semibold">{athleteLine(profile)}</p>
          {missing.length > 0 && (
            <button onClick={() => setSettings(true)} className="mt-1 flex min-h-11 w-full items-center text-left text-[15px] text-pink active:opacity-60">
              Ajouter {missing.join(', ')} pour une analyse plus fine →
            </button>
          )}
        </div>

        <label className="mt-3 block">
          <span className="mb-1.5 block px-1 text-[13px] font-medium text-muted">Contexte pour le coach (facultatif)</span>
          <textarea
            defaultValue={profile.coachNote ?? ''}
            maxLength={600}
            rows={3}
            onBlur={(e) => e.target.value.trim() !== (profile.coachNote ?? '') && setProfileInfo({ coachNote: e.target.value.trim() || null })}
            placeholder="Objectif, blessure, matériel, sommeil… Ex. : prise de muscle, épaule droite sensible, 3 séances par semaine."
            className="w-full resize-none rounded-xl bg-card px-4 py-3 text-[16px] leading-snug outline-none placeholder:text-muted focus:ring-1 focus:ring-pink"
          />
        </label>

        <div className="mt-3 overflow-hidden rounded-2xl bg-card">
          <Toggle label="Journal détaillé" hint="Chaque séance, chaque série" on={journal} onChange={setJournal} />
          <Toggle label="Consigne pour une IA" hint="Une demande d’analyse en tête du rapport" on={prompt} onChange={setPrompt} />
        </div>

        <h2 className="mb-2 mt-7 px-1 text-[20px] font-bold tracking-tight">Aperçu</h2>
        <pre aria-label="Aperçu du rapport" className="whitespace-pre-wrap break-words rounded-2xl bg-card px-4 py-3 font-sans text-[13px] leading-relaxed text-white/85">
          {text}
        </pre>
      </div>

      <div className="fixed inset-x-0 bottom-0 z-20 border-t-[0.5px] border-line/70 bg-black/90 backdrop-blur-xl">
        <div className="mx-auto grid max-w-md grid-cols-2 gap-2 px-4 pb-[max(.75rem,env(safe-area-inset-bottom))] pt-3">
          <button onClick={share} className="h-[52px] rounded-full bg-pink text-[17px] font-semibold text-white active:opacity-80">
            Envoyer
          </button>
          <button onClick={copy} className="h-[52px] rounded-full bg-fill text-[17px] font-semibold active:bg-fill-hi">
            Copier
          </button>
        </div>
        <p className="mx-auto max-w-md px-4 pb-[max(.5rem,env(safe-area-inset-bottom))] text-center text-[13px] text-muted">Ton rapport reste sur ce téléphone tant que tu ne l’envoies pas.</p>
      </div>

    </div>
    <SettingsSheet open={settings} onClose={() => setSettings(false)} />{/* après le rapport : par-dessus */}
    </>
  );
}
