import { useEffect, useState } from 'react';
import {
  NINJA_RELEASE_DEV_TAG,
  NINJA_RELEASE_PROD_TAG,
  type NinjaReleaseTarget,
  type PublishNinjaResult,
} from '../utils/githubReleaseUploader';
import { ReleaseChannelPicker, type ReleaseChannel } from './ReleaseChannelPicker';

const REPO_STORAGE_KEY = 'shinobi_release_repo_v1';
const DEFAULT_REPO = 'WanderlanLima/Shinobi';

export interface NinjaReleasePublishModalProps {
  open: boolean;
  ninjaName: string;
  /** Mensagem de andamento vinda do empacotamento/envio; null quando ocioso. */
  progressMessage: string | null;
  onClose: () => void;
  onCancel: () => void;
  onPublish: (target: NinjaReleaseTarget) => Promise<PublishNinjaResult>;
}

/**
 * Envia o pacote completo do ninja ao GitHub Release que o jogo baixa automaticamente.
 * O token nunca é salvo: fica só na memória enquanto a aba estiver aberta.
 */
export function NinjaReleasePublishModal({
  open,
  ninjaName,
  progressMessage,
  onClose,
  onCancel,
  onPublish,
}: NinjaReleasePublishModalProps) {
  const [repo, setRepo] = useState(DEFAULT_REPO);
  const [channel, setChannel] = useState<ReleaseChannel>('dev');
  const [confirmProd, setConfirmProd] = useState(false);
  const [token, setToken] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<PublishNinjaResult | null>(null);

  useEffect(() => {
    if (!open) return;
    let savedRepo: string | null = null;
    try {
      savedRepo = localStorage.getItem(REPO_STORAGE_KEY);
    } catch {
      // armazenamento indisponível: usa o padrão
    }
    setRepo(savedRepo || DEFAULT_REPO);
    // Toda abertura volta para teste: produção precisa ser escolhida de propósito.
    setChannel('dev');
    setConfirmProd(false);
    setError(null);
    setResult(null);
  }, [open]);

  if (!open) return null;

  const close = () => {
    if (busy) return;
    setToken('');
    onClose();
  };

  const submit = async () => {
    const target: NinjaReleaseTarget = {
      repo: repo.trim(),
      tag: channel === 'producao' ? NINJA_RELEASE_PROD_TAG : NINJA_RELEASE_DEV_TAG,
      token: token.trim(),
    };
    try {
      localStorage.setItem(REPO_STORAGE_KEY, target.repo);
    } catch {
      // sem persistência: segue normalmente
    }
    setBusy(true);
    setError(null);
    setResult(null);
    try {
      setResult(await onPublish(target));
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        setError('Publicação cancelada.');
      } else {
        setError(err instanceof Error ? err.message : 'Falha ao publicar no release.');
      }
    } finally {
      setBusy(false);
    }
  };

  const canSubmit =
    !busy &&
    repo.trim().length > 0 &&
    token.trim().length > 0 &&
    (channel === 'dev' || confirmProd);

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/70 p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="release-publish-title"
        className="w-full max-w-lg rounded-2xl border border-white/10 bg-[#0B0E16] p-5 shadow-2xl"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 id="release-publish-title" className="text-base font-semibold text-slate-100">
              Publicar ninja no release
            </h2>
            <p className="mt-1 text-xs text-slate-400">
              Envia o pacote completo de <span className="text-slate-200">{ninjaName}</span> para o
              GitHub Release. O jogo baixa e atualiza sozinho na próxima abertura.
            </p>
          </div>
          <button
            type="button"
            onClick={close}
            disabled={busy}
            className="rounded-lg border border-white/10 px-2.5 py-1 text-xs text-slate-300 hover:border-white/25 disabled:opacity-40 cursor-pointer"
          >
            Fechar
          </button>
        </div>

        <div className="mt-4 grid gap-3">
          <label className="grid gap-1 text-xs text-slate-300">
            Repositório (dono/nome)
            <input
              value={repo}
              onChange={(e) => setRepo(e.target.value)}
              disabled={busy}
              className="rounded-lg border border-white/10 bg-[#090B10] px-3 py-2 font-mono text-xs text-slate-100 outline-none focus:border-amber-400/60"
            />
          </label>
          <ReleaseChannelPicker
            value={channel}
            onChange={(v) => {
              setChannel(v);
              setConfirmProd(false);
            }}
            disabled={busy}
          />
          {channel === 'producao' && (
            <label className="flex items-start gap-2 text-xs text-rose-200">
              <input
                type="checkbox"
                checked={confirmProd}
                onChange={(e) => setConfirmProd(e.target.checked)}
                disabled={busy}
                className="mt-0.5"
              />
              Já testei este ninja no Shinobi DEV e quero enviar para todos os jogadores.
            </label>
          )}
          <label className="grid gap-1 text-xs text-slate-300">
            Token do GitHub (permissão de escrita em Contents)
            <input
              type="password"
              autoComplete="off"
              value={token}
              onChange={(e) => setToken(e.target.value)}
              disabled={busy}
              className="rounded-lg border border-white/10 bg-[#090B10] px-3 py-2 font-mono text-xs text-slate-100 outline-none focus:border-amber-400/60"
            />
            <span className="text-[11px] text-slate-500">
              Só fica na memória desta aba; não é salvo.
            </span>
          </label>
        </div>

        {busy && (
          <div
            role="status"
            className="mt-4 flex items-center justify-between gap-3 rounded-lg border border-amber-500/30 bg-amber-950/20 px-3 py-2 text-xs text-amber-200"
          >
            <span>{progressMessage ?? 'Publicando...'}</span>
            <button
              type="button"
              onClick={onCancel}
              className="rounded-md border border-red-500/40 px-2.5 py-1 text-red-200 hover:bg-red-950/60 cursor-pointer"
            >
              Cancelar
            </button>
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="mt-4 rounded-lg border border-red-500/30 bg-red-950/25 px-3 py-2 text-xs text-red-200"
          >
            {error}
          </div>
        )}

        {result && (
          <div className="mt-4 rounded-lg border border-emerald-500/30 bg-emerald-950/20 px-3 py-2 text-xs text-emerald-200">
            <p>
              Publicado: <span className="font-mono">{result.entry.file}</span> (versão{' '}
              {result.entry.version}, {(result.entry.size / (1024 * 1024)).toFixed(1)} MB).
            </p>
            <a
              href={result.releaseUrl}
              target="_blank"
              rel="noreferrer"
              className="mt-1 inline-block text-emerald-300 underline underline-offset-2"
            >
              Abrir release no GitHub
            </a>
          </div>
        )}

        <div className="mt-5 flex justify-end">
          <button
            type="button"
            onClick={() => void submit()}
            disabled={!canSubmit}
            className="rounded-lg bg-amber-600 px-4 py-2 text-xs font-semibold text-white hover:bg-amber-500 disabled:opacity-40 cursor-pointer"
          >
            {busy ? 'Publicando...' : 'Publicar'}
          </button>
        </div>
      </div>
    </div>
  );
}
