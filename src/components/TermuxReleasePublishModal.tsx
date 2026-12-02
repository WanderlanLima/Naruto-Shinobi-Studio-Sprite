import { useMemo, useState } from 'react';
import { Check, Copy, Terminal, X } from 'lucide-react';
import { buildTermuxReleaseCommand, termuxZipFilename } from '../utils/termuxReleasePublish';
import { ReleaseChannelPicker, type ReleaseChannel } from './ReleaseChannelPicker';

const SETUP_PACKAGES_COMMAND = 'pkg install python curl';
const SETUP_STORAGE_COMMAND = 'termux-setup-storage';

/** Um comando em destaque com botão de copiar. */
function CopyBlock({ text, label }: { text: string; label: string }) {
  const [copied, setCopied] = useState(false);
  const copy = () => {
    navigator.clipboard?.writeText(text);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };
  return (
    <div className="flex items-center justify-between gap-2 rounded-md bg-[#090B10] px-3 py-2">
      <div className="min-w-0">
        <div className="text-[10px] uppercase tracking-wide text-slate-500">{label}</div>
        <code className="font-mono text-[11px] text-slate-200">{text}</code>
      </div>
      <button
        type="button"
        onClick={copy}
        className="inline-flex shrink-0 items-center gap-1.5 rounded-md border border-sky-500/40 bg-sky-950/40 px-2.5 py-1 text-[11px] font-semibold text-sky-200 hover:border-sky-400/70 cursor-pointer"
      >
        {copied ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
        {copied ? 'Copiado' : 'Copiar'}
      </button>
    </div>
  );
}

interface TermuxReleasePublishModalProps {
  open: boolean;
  ninjaId: string;
  ninjaName: string;
  onClose: () => void;
}

/**
 * Envia o ZIP completo do ninja ao release do jogo pelo Termux.
 * O Studio monta um único comando; a chave digitada entra só nesse comando e não é salva.
 */
export function TermuxReleasePublishModal({
  open,
  ninjaId,
  ninjaName,
  onClose,
}: TermuxReleasePublishModalProps) {
  const [token, setToken] = useState('');
  const [channel, setChannel] = useState<ReleaseChannel>('dev');
  const [copied, setCopied] = useState(false);

  const command = useMemo(
    () => (ninjaId ? buildTermuxReleaseCommand({ ninjaId, token, destino: channel }) : ''),
    [ninjaId, token, channel],
  );

  if (!open) return null;

  const copy = () => {
    if (!command) return;
    navigator.clipboard?.writeText(command);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-black/70 p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Publicar no release pelo Termux"
    >
      <div className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-2xl border border-white/10 bg-[#0D0F15] p-5 shadow-2xl">
        <div className="mb-4 flex items-start justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-2 text-base font-semibold text-slate-100">
              <Terminal className="h-4 w-4 text-sky-300" aria-hidden="true" />
              Publicar no release pelo Termux
            </h2>
            <p className="mt-1 text-xs text-slate-400">
              Ninja: <span className="text-slate-200">{ninjaName}</span>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md p-1 text-slate-400 hover:text-slate-100 cursor-pointer"
            aria-label="Fechar"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <ol className="mb-4 list-decimal space-y-3 pl-5 text-xs text-slate-300">
          <li>
            Baixe o ZIP completo do ninja (botão <span className="font-semibold">Baixar ZIP</span>). Ele precisa estar na pasta Downloads do celular.
          </li>
          <li>
            Na primeira vez, cole no Termux cada comando abaixo e aperte Enter:
            <div className="mt-2 space-y-2">
              <CopyBlock text={SETUP_PACKAGES_COMMAND} label="Instalar Python e curl" />
              <CopyBlock text={SETUP_STORAGE_COMMAND} label="Liberar acesso ao armazenamento" />
            </div>
          </li>
          <li>Cole o comando de envio abaixo no Termux e aperte Enter.</li>
        </ol>

        <div className="mb-4">
          <ReleaseChannelPicker value={channel} onChange={setChannel} />
          {channel === 'producao' && (
            <p className="mt-1 text-[11px] text-rose-300">
              O Termux vai pedir para digitar <span className="font-mono">sim</span> antes de enviar.
            </p>
          )}
        </div>

        <label className="mb-1 block text-xs font-medium text-slate-300" htmlFor="termux-release-key">
          Chave do GitHub (token)
        </label>
        <input
          id="termux-release-key"
          type="password"
          autoComplete="off"
          spellCheck={false}
          value={token}
          onChange={(e) => setToken(e.target.value)}
          placeholder="ghp_… (deixe vazio se o Termux já tiver o token salvo)"
          className="mb-1 w-full rounded-lg border border-white/10 bg-[#090B10] px-3 py-2 font-mono text-xs text-slate-100 placeholder:text-slate-600 focus:border-sky-400/60 focus:outline-none"
        />
        <p className="mb-4 text-[11px] text-slate-500">
          A chave só aparece no comando gerado. O Studio não a salva. Ela fica gravada no Termux, em um arquivo com permissão restrita.
        </p>

        <div className="mb-2 flex items-center justify-between">
          <span className="text-xs text-slate-400">
            ZIP esperado: <span className="font-mono text-slate-300">{termuxZipFilename(ninjaId)}</span>
          </span>
          <button
            type="button"
            onClick={copy}
            disabled={!command}
            className="inline-flex items-center gap-1.5 rounded-md border border-sky-500/40 bg-sky-950/40 px-2.5 py-1 text-[11px] font-semibold text-sky-200 hover:border-sky-400/70 disabled:opacity-40 cursor-pointer"
          >
            {copied ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
            {copied ? 'Copiado' : 'Copiar comando'}
          </button>
        </div>
        <pre className="max-h-48 overflow-auto rounded-md bg-[#090B10] px-3 py-2 font-mono text-[11px] text-slate-200 whitespace-pre-wrap break-all">
          {command}
        </pre>
      </div>
    </div>
  );
}
