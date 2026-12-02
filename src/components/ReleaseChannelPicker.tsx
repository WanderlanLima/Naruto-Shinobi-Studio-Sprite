import { FlaskConical, Rocket } from 'lucide-react';

export type ReleaseChannel = 'dev' | 'producao';

interface ReleaseChannelPickerProps {
  value: ReleaseChannel;
  onChange: (value: ReleaseChannel) => void;
  disabled?: boolean;
}

const OPTIONS: Array<{
  value: ReleaseChannel;
  label: string;
  hint: string;
  Icon: typeof FlaskConical;
}> = [
  {
    value: 'dev',
    label: 'Teste (Shinobi DEV)',
    hint: 'Só o app de desenvolvimento recebe. Use sempre primeiro.',
    Icon: FlaskConical,
  },
  {
    value: 'producao',
    label: 'Produção',
    hint: 'Todos os jogadores do app principal recebem.',
    Icon: Rocket,
  },
];

/** Escolha do canal de publicação: teste (ninjas-dev) ou produção (ninjas). */
export function ReleaseChannelPicker({ value, onChange, disabled }: ReleaseChannelPickerProps) {
  return (
    <div className="grid gap-1 text-xs text-slate-300">
      <span>Destino</span>
      <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Destino da publicação">
        {OPTIONS.map(({ value: v, label, Icon }) => {
          const active = v === value;
          const danger = v === 'producao';
          return (
            <button
              key={v}
              type="button"
              role="radio"
              aria-checked={active}
              disabled={disabled}
              onClick={() => onChange(v)}
              className={[
                'flex items-center gap-2 rounded-lg border px-3 py-2 text-left font-semibold disabled:opacity-40 cursor-pointer',
                active
                  ? danger
                    ? 'border-rose-400/70 bg-rose-950/40 text-rose-100'
                    : 'border-sky-400/70 bg-sky-950/40 text-sky-100'
                  : 'border-white/10 bg-[#090B10] text-slate-400 hover:border-white/25',
              ].join(' ')}
            >
              <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              {label}
            </button>
          );
        })}
      </div>
      <span className={value === 'producao' ? 'text-rose-300' : 'text-slate-500'}>
        {OPTIONS.find((o) => o.value === value)?.hint}
      </span>
    </div>
  );
}
