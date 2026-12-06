import { useCallback, useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  ExternalLink,
  FlaskConical,
  KeyRound,
  Loader2,
  RefreshCw,
  Rocket,
  Trash2,
  XCircle,
} from 'lucide-react';
import {
  AdminApiError,
  forgetToken,
  formatDate,
  formatMb,
  loadCatalog,
  loadSavedToken,
  refreshJobs,
  saveToken,
  startJob,
  verifyToken,
  type AdminJob,
  type CatalogRow,
  type PublishedNinja,
  type ReleaseChannelKey,
} from '../utils/ninjaReleaseAdmin';

const POLL_MS = 5000;

function statusOf(row: CatalogRow): { label: string; tone: string } {
  if (row.dev && !row.prod) return { label: 'Só em teste', tone: 'text-sky-300' };
  if (!row.dev && row.prod) return { label: 'Em produção', tone: 'text-emerald-300' };
  if (row.dev && row.prod && row.dev.version > row.prod.version) {
    return { label: 'Teste mais novo que produção', tone: 'text-amber-300' };
  }
  return { label: 'Em teste e produção', tone: 'text-slate-300' };
}

function VersionCell({ title, item }: { title: string; item: PublishedNinja | null }) {
  return (
    <div className="min-w-0 rounded-md bg-[#090B10] px-2.5 py-1.5">
      <div className="text-[10px] uppercase tracking-wide text-slate-500">{title}</div>
      {item ? (
        <div className="font-mono text-[11px] tabular-nums text-slate-200">
          v{item.version} · {formatMb(item.size)}
          {item.updatedAt ? ` · ${formatDate(item.updatedAt)}` : ''}
        </div>
      ) : (
        <div className="text-[11px] text-slate-600">—</div>
      )}
    </div>
  );
}

function jobText(job: AdminJob): string {
  const what =
    job.acao === 'promover'
      ? `Promover ${job.ninjaName}`
      : `Tirar ${job.ninjaName} ${job.canal === 'dev' ? 'do teste' : 'da produção'}`;
  const state = {
    enviando: 'pedido enviado',
    na_fila: 'na fila',
    rodando: 'em andamento',
    ok: 'concluído',
    falhou: 'falhou',
  }[job.status];
  return `${what} · ${state}`;
}

/**
 * Aba Release: o que está publicado em teste (ninjas-dev) e em produção (ninjas),
 * com promover e remover. As mudanças rodam no GitHub (workflow "Gerenciar ninjas").
 */
export function ReleaseManagerView({
  catalogNames = {},
  onOpenBackup,
}: {
  /** Nomes de exibição por id, vindos do catálogo carregado no Studio. */
  catalogNames?: Record<string, string>;
  /** Abre a aba Backup, onde o script do Termux é gerado. */
  onOpenBackup?: () => void;
}) {
  const [token, setToken] = useState(() => loadSavedToken());
  const [tokenDraft, setTokenDraft] = useState('');
  const [remember, setRemember] = useState(true);
  const [tokenError, setTokenError] = useState<string | null>(null);
  const [checkingToken, setCheckingToken] = useState(false);

  const [rows, setRows] = useState<CatalogRow[]>([]);
  const [devExists, setDevExists] = useState(true);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [jobs, setJobs] = useState<AdminJob[]>([]);
  const [actionError, setActionError] = useState<string | null>(null);
  const catalogNamesRef = useRef(catalogNames);
  catalogNamesRef.current = catalogNames;
  const jobsRef = useRef(jobs);
  jobsRef.current = jobs;

  const reload = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const result = await loadCatalog(token, catalogNamesRef.current);
      setRows(result.rows);
      setDevExists(result.devExists);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Falha ao ler os releases.');
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    void reload();
  }, [reload]);

  // Acompanha os pedidos até terminarem; ao concluir um, recarrega a lista.
  const hasPending = jobs.some((j) => j.status !== 'ok' && j.status !== 'falhou');
  useEffect(() => {
    if (!hasPending || !token) return;
    const timer = window.setInterval(async () => {
      try {
        const before = jobsRef.current;
        const after = await refreshJobs(token, before);
        setJobs(after);
        const wasOk = new Set(before.filter((j) => j.status === 'ok').map((j) => j.pedido));
        const finishedNow = after.some((j) => j.status === 'ok' && !wasOk.has(j.pedido));
        if (finishedNow) void reload();
      } catch {
        // falha momentânea: tenta de novo no próximo ciclo
      }
    }, POLL_MS);
    return () => window.clearInterval(timer);
  }, [hasPending, token, reload]);

  const submitToken = async () => {
    const value = tokenDraft.trim();
    if (!value) return;
    setCheckingToken(true);
    setTokenError(null);
    try {
      await verifyToken(value);
      if (remember) saveToken(value);
      setToken(value);
      setTokenDraft('');
    } catch (err) {
      setTokenError(err instanceof Error ? err.message : 'Não foi possível validar o token.');
    } finally {
      setCheckingToken(false);
    }
  };

  const dropToken = () => {
    forgetToken();
    setToken('');
    setJobs([]);
  };

  const run = async (
    acao: AdminJob['acao'],
    row: CatalogRow,
    canal: ReleaseChannelKey
  ) => {
    if (!token) return;
    if (canal === 'producao' && acao === 'remover') {
      const ok = window.confirm(
        `Tirar ${row.name} da produção? Os jogadores do app principal deixam de receber este ninja.`
      );
      if (!ok) return;
    }
    if (acao === 'promover') {
      const ok = window.confirm(
        `Enviar ${row.name} (v${row.dev?.version}) para todos os jogadores do app principal?`
      );
      if (!ok) return;
    }
    setActionError(null);
    try {
      const job = await startJob(token, acao, row, canal);
      setJobs((list) => [job, ...list]);
    } catch (err) {
      if (err instanceof AdminApiError && err.status === 401) dropToken();
      setActionError(err instanceof Error ? err.message : 'Falha ao iniciar a ação.');
    }
  };

  const busyIds = new Set(
    jobs.filter((j) => j.status !== 'ok' && j.status !== 'falhou').map((j) => j.ninjaId)
  );

  return (
    <div className="mx-auto w-full max-w-3xl px-4 py-5 sm:px-6">
      <div className="mb-4 flex items-start justify-between gap-3">
        <div>
          <h1 className="text-base font-semibold text-slate-100">Release do jogo</h1>
          <p className="mt-1 text-xs text-slate-400">
            Ninjas publicados em <span className="text-sky-300">teste</span> (só o Shinobi DEV
            recebe) e em <span className="text-emerald-300">produção</span> (app principal).
          </p>
        </div>
        <button
          type="button"
          onClick={() => void reload()}
          disabled={loading}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-white/10 px-2.5 py-1.5 text-xs text-slate-300 hover:border-white/25 disabled:opacity-40 cursor-pointer"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
          Atualizar
        </button>
      </div>

      {/* Guia: backup completo no Android (Termux) */}
      <section className="mb-4 rounded-xl border border-white/10 bg-[#0D0F15] p-3">
        <h2 className="text-sm font-semibold text-slate-100">Backup completo no Android (Termux)</h2>
        <ol className="mt-2 list-decimal space-y-3 pl-5 text-xs text-slate-300">
          <li>
            Instale o Termux pelo F-Droid. A versão da Play Store não é a recomendada.
            <div className="mt-1.5">
              <a
                href="https://f-droid.org/packages/com.termux/"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 px-2.5 py-1.5 text-sky-300 hover:border-white/25"
              >
                <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                Abrir a página do Termux no F-Droid
              </a>
            </div>
          </li>
          <li>
            Gere o script do Termux na aba Backup (opção Android Termux .sh).
            {onOpenBackup && (
              <div className="mt-1.5">
                <button
                  type="button"
                  onClick={onOpenBackup}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 px-2.5 py-1.5 text-slate-200 hover:border-white/25"
                >
                  Ir para a aba Backup
                </button>
              </div>
            )}
          </li>
          <li>
            No Termux, cole o comando que aparece na aba Backup e aperte Enter. O script baixa tudo e
            apaga a si mesmo quando termina sem falhas.
          </li>
        </ol>
      </section>

      {/* Token */}
      <section className="mb-4 rounded-xl border border-white/10 bg-[#0D0F15] p-3">
        {token ? (
          <div className="flex items-center justify-between gap-3 text-xs">
            <span className="flex items-center gap-2 text-slate-300">
              <KeyRound className="h-3.5 w-3.5 text-emerald-300" aria-hidden="true" />
              Token do GitHub ativo{loadSavedToken() ? ' (salvo neste aparelho)' : ' (só nesta sessão)'}
            </span>
            <button
              type="button"
              onClick={dropToken}
              className="text-slate-400 underline underline-offset-2 hover:text-slate-200 cursor-pointer"
            >
              Esquecer
            </button>
          </div>
        ) : (
          <div className="grid gap-2 text-xs text-slate-300">
            <span className="flex items-center gap-2 font-medium">
              <KeyRound className="h-3.5 w-3.5 text-amber-300" aria-hidden="true" />
              Para promover e remover, informe um token do GitHub
            </span>
            <span className="text-[11px] text-slate-500">
              Crie um token "fine-grained" só para o repositório Shinobi, com "Contents" e
              "Actions" em leitura e escrita. Ver a lista não precisa de token.
            </span>
            <div className="flex gap-2">
              <input
                type="password"
                autoComplete="off"
                spellCheck={false}
                value={tokenDraft}
                onChange={(e) => setTokenDraft(e.target.value)}
                placeholder="github_pat_…"
                className="min-w-0 flex-1 rounded-lg border border-white/10 bg-[#090B10] px-3 py-2 font-mono text-xs text-slate-100 outline-none focus:border-amber-400/60"
              />
              <button
                type="button"
                onClick={() => void submitToken()}
                disabled={checkingToken || !tokenDraft.trim()}
                className="rounded-lg bg-amber-600 px-3 py-2 font-semibold text-white hover:bg-amber-500 disabled:opacity-40 cursor-pointer"
              >
                {checkingToken ? 'Verificando…' : 'Usar'}
              </button>
            </div>
            <label className="flex items-center gap-2 text-[11px] text-slate-400">
              <input
                type="checkbox"
                checked={remember}
                onChange={(e) => setRemember(e.target.checked)}
              />
              Lembrar neste aparelho (não pede de novo)
            </label>
            {tokenError && <span className="text-red-300">{tokenError}</span>}
          </div>
        )}
      </section>

      {/* Pedidos em andamento */}
      {jobs.length > 0 && (
        <section className="mb-4 grid gap-1.5">
          {jobs.slice(0, 5).map((job) => (
            <div
              key={job.pedido}
              role="status"
              className="flex items-center justify-between gap-2 rounded-lg border border-white/10 bg-[#0D0F15] px-3 py-2 text-xs"
            >
              <span className="flex min-w-0 items-center gap-2 text-slate-300">
                {job.status === 'ok' ? (
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-300" aria-hidden="true" />
                ) : job.status === 'falhou' ? (
                  <XCircle className="h-3.5 w-3.5 shrink-0 text-red-300" aria-hidden="true" />
                ) : (
                  <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-amber-300" aria-hidden="true" />
                )}
                <span className="truncate">
                  {jobText(job)}
                  {job.message ? ` · ${job.message}` : ''}
                </span>
              </span>
              {job.url && (
                <a
                  href={job.url}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex shrink-0 items-center gap-1 text-slate-400 hover:text-slate-200"
                >
                  Registro <ExternalLink className="h-3 w-3" aria-hidden="true" />
                </a>
              )}
            </div>
          ))}
        </section>
      )}

      {actionError && (
        <div role="alert" className="mb-4 rounded-lg border border-red-500/30 bg-red-950/25 px-3 py-2 text-xs text-red-200">
          {actionError}
        </div>
      )}
      {loadError && (
        <div role="alert" className="mb-4 rounded-lg border border-red-500/30 bg-red-950/25 px-3 py-2 text-xs text-red-200">
          {loadError}
        </div>
      )}
      {!devExists && !loading && !loadError && (
        <p className="mb-4 text-xs text-slate-500">
          O canal de teste ainda não existe. Ele é criado na primeira publicação em "Teste".
        </p>
      )}

      {/* Lista */}
      <div className="grid gap-2">
        {loading && rows.length === 0 && (
          <div className="flex items-center gap-2 text-xs text-slate-400">
            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> Lendo os releases…
          </div>
        )}
        {!loading && !loadError && rows.length === 0 && (
          <p className="text-xs text-slate-500">Nenhum ninja publicado ainda.</p>
        )}
        {rows.map((row) => {
          const status = statusOf(row);
          const busy = busyIds.has(row.id);
          const disabled = !token || busy;
          return (
            <article key={row.id} className="rounded-xl border border-white/10 bg-[#0D0F15] p-3">
              <div className="flex items-center gap-3">
                {row.thumbUrl ? (
                  <img
                    src={row.thumbUrl}
                    alt=""
                    loading="lazy"
                    className="h-11 w-11 shrink-0 rounded-lg bg-[#090B10] object-cover"
                  />
                ) : (
                  <div className="h-11 w-11 shrink-0 rounded-lg bg-[#090B10]" />
                )}
                <div className="min-w-0">
                  <div className="truncate text-sm font-semibold text-slate-100">{row.name}</div>
                  <div className="truncate font-mono text-[11px] text-slate-500">
                    {row.id} · <span className={status.tone}>{status.label}</span>
                  </div>
                </div>
              </div>

              <div className="mt-2 grid grid-cols-2 gap-2">
                <VersionCell title="Teste" item={row.dev} />
                <VersionCell title="Produção" item={row.prod} />
              </div>

              <div className="mt-2 flex flex-wrap gap-2">
                {row.dev && (
                  <button
                    type="button"
                    onClick={() => void run('promover', row, 'dev')}
                    disabled={disabled}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-500 disabled:opacity-40 cursor-pointer"
                  >
                    <Rocket className="h-3.5 w-3.5" aria-hidden="true" />
                    Promover para produção
                  </button>
                )}
                {row.dev && (
                  <button
                    type="button"
                    onClick={() => void run('remover', row, 'dev')}
                    disabled={disabled}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 px-3 py-1.5 text-xs text-slate-300 hover:border-white/25 disabled:opacity-40 cursor-pointer"
                  >
                    <FlaskConical className="h-3.5 w-3.5" aria-hidden="true" />
                    Tirar do teste
                  </button>
                )}
                {row.prod && (
                  <button
                    type="button"
                    onClick={() => void run('remover', row, 'producao')}
                    disabled={disabled}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-red-500/30 px-3 py-1.5 text-xs text-red-200 hover:border-red-400/60 disabled:opacity-40 cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    Tirar da produção
                  </button>
                )}
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
}
