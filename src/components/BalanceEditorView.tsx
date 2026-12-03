import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  KeyRound,
  Loader2,
  Plus,
  RefreshCw,
  Rocket,
  Sparkles,
  FlaskConical,
  X,
} from 'lucide-react';
import {
  AdminApiError,
  forgetToken,
  loadCatalog,
  loadSavedToken,
  saveToken,
  verifyToken,
  type CatalogRow,
} from '../utils/ninjaReleaseAdmin';
import {
  MOVES,
  NATURES,
  PASSIVES,
  REPORT_PATH,
  ROLES,
  SHAPES,
  STATUSES,
  TABLE_PATH,
  defaultsOf,
  findSimulationRun,
  autoMoveDescription,
  latestAutoRun,
  readRepoJson,
  readSimulation,
  startSimulation,
  rowFromDefaults,
  rowProblems,
  tableToText,
  writeRepoText,
  type AutoRun,
  type BalanceReport,
  type BalanceTableJson,
  type Defaults,
  type MoveKey,
  type NinjaRow,
  type RepoFile,
  type SimulationResult,
} from '../utils/balanceTableApi';

/**
 * Aba Equilíbrio: edita a tabela de equilíbrio do jogo sem digitar código.
 * Salvar grava na dev (o app DEV usa na hora e o ajuste automático roda em seguida);
 * Promover leva a tabela da dev para o jogo oficial (main).
 */

interface Props {
  catalogNames: Record<string, string>;
}

type Section = 'ninjas' | 'padroes' | 'regras';

interface Simulation {
  pedido: string;
  label: string;
  focusId?: string;
  startedAt: number;
  status: 'rodando' | 'pronto' | 'falhou';
  result?: SimulationResult;
  url?: string;
  error?: string;
}

interface Editing {
  id: string;
  row: NinjaRow;
  isNew: boolean;
}

const card = 'rounded-xl border border-white/10 bg-[#0D0F15] p-3';
const input =
  'w-full rounded-lg border border-white/10 bg-[#090B10] px-2.5 py-2 text-xs text-slate-100 outline-none focus:border-amber-400/60';
const label = 'grid gap-1 text-[11px] text-slate-400';

const natureLabel = (k?: string) => NATURES.find((n) => n.key === k)?.label ?? 'Sem elemento';
const passiveLabel = (k?: string | null) => PASSIVES.find((p) => p.key === k)?.label ?? 'Nenhuma';
const statusLabel = (k: string) => STATUSES.find((s) => s.key === k)?.label ?? k;
const shapeLabel = (k?: string) => SHAPES.find((s) => s.key === k)?.label ?? 'Um alvo';

const NATURE_COLOR: Record<string, string> = {
  fogo: 'bg-orange-500/20 text-orange-200 border-orange-400/30',
  agua: 'bg-sky-500/20 text-sky-200 border-sky-400/30',
  vento: 'bg-lime-500/20 text-lime-200 border-lime-400/30',
  relampago: 'bg-cyan-500/20 text-cyan-200 border-cyan-400/30',
  terra: 'bg-amber-700/30 text-amber-200 border-amber-500/30',
};

/** Campos numéricos das regras: mesmos nomes, padrões e limites que o jogo aceita. */
interface NumField {
  key: string;
  label: string;
  def: number;
  min: number;
  max: number;
  int?: boolean;
  hint?: string;
}

const RULE_GROUPS: Array<{ section: 'regras' | 'efeitos' | 'passivas' | 'elementos'; title: string; fields: NumField[] }> = [
  {
    section: 'regras',
    title: 'Chakra e golpes',
    fields: [
      { key: 'chakraPorTurno', label: 'Chakra por turno', def: 15, min: 0, max: 100 },
      { key: 'chakraAoAcertar', label: 'Chakra ao acertar', def: 20, min: 0, max: 100 },
      { key: 'chakraAoErrar', label: 'Chakra ao errar', def: 10, min: 0, max: 100 },
      { key: 'custoHabilidade', label: 'Custo do jutsu', def: 40, min: 1, max: 100, int: true },
      { key: 'multHabilidade', label: 'Força do jutsu (×)', def: 1.38, min: 0.5, max: 5 },
      { key: 'multOgi', label: 'Força do Ôgi (×)', def: 2.05, min: 0.5, max: 5 },
      { key: 'multCritico', label: 'Crítico na cabeça (×)', def: 1.3, min: 1, max: 3 },
      { key: 'fatorExplosao', label: 'Dano de raspão/área (fração)', def: 0.38, min: 0, max: 2 },
      { key: 'fatorPerseguicao', label: 'Dano da perseguição (fração)', def: 0.55, min: 0, max: 2 },
      { key: 'toqueBonus', label: 'Toque certo: dano extra (fração)', def: 0.15, min: 0, max: 1 },
      { key: 'toqueDuracao', label: 'Toque certo: tempo do anel (s)', def: 0.8, min: 0.3, max: 3 },
      { key: 'toqueJanela', label: 'Toque certo: janela final (fração)', def: 0.3, min: 0.05, max: 1 },
    ],
  },
  {
    section: 'regras',
    title: 'Lava e dano por turno',
    fields: [
      { key: 'danoChamas', label: 'Dano das Chamas por turno', def: 5, min: 0, max: 50, int: true },
      { key: 'danoVeneno', label: 'Dano do Veneno por turno', def: 4, min: 0, max: 50, int: true },
      { key: 'lavaRodadaInicio', label: 'Turno em que a lava começa', def: 15, min: 1, max: 200, int: true },
      { key: 'lavaSubidaPorTurno', label: 'Quanto a lava sobe por turno', def: 30, min: 0, max: 200 },
      { key: 'lavaDano', label: 'Dano de quem está na lava', def: 25, min: 0, max: 200, int: true },
    ],
  },
  {
    section: 'efeitos',
    title: 'Efeitos (turnos)',
    fields: [
      { key: 'paralisiaTurnos', label: 'Paralisia', def: 1, min: 1, max: 3, int: true },
      { key: 'imunidadeParalisiaTurnos', label: 'Imunidade depois da paralisia', def: 2, min: 0, max: 5, int: true },
      { key: 'selamentoTurnos', label: 'Selamento', def: 1, min: 1, max: 5, int: true },
      { key: 'lentidaoTurnos', label: 'Lentidão', def: 2, min: 1, max: 5, int: true },
      { key: 'chamasTurnos', label: 'Chamas', def: 2, min: 1, max: 5, int: true },
      { key: 'venenoTurnos', label: 'Veneno', def: 3, min: 1, max: 5, int: true },
      { key: 'suprimidoTurnos', label: 'Suprimido', def: 2, min: 1, max: 5, int: true },
      { key: 'suprimidoDanoExtra', label: 'Suprimido: dano extra (fração)', def: 0.15, min: 0, max: 1 },
    ],
  },
  {
    section: 'passivas',
    title: 'Passivas',
    fields: [
      { key: 'olhoCerteiroCriticoExtra', label: 'Olho Certeiro: crítico extra', def: 0.2, min: 0, max: 1 },
      { key: 'passosRapidosMovimentoExtra', label: 'Passos Rápidos: movimento extra', def: 0.3, min: 0, max: 1 },
      { key: 'focoChakraAoErrar', label: 'Foco de Chakra: chakra ao errar', def: 5, min: 0, max: 50 },
      { key: 'barreiraEscudo', label: 'Barreira: escudo inicial', def: 15, min: 0, max: 100, int: true },
    ],
  },
  {
    section: 'elementos',
    title: 'Elementos',
    fields: [
      { key: 'vantagem', label: 'Vantagem de elemento (fração)', def: 0.1, min: 0, max: 0.5 },
      { key: 'ventoSenteVento', label: 'Vento: quanto sente o vento', def: 0.5, min: 0, max: 1 },
      { key: 'relampagoVelocidade', label: 'Relâmpago: velocidade', def: 1.12, min: 0.5, max: 2 },
      { key: 'relampagoGravidade', label: 'Relâmpago: gravidade', def: 0.85, min: 0.2, max: 1.5 },
      { key: 'aguaQuiques', label: 'Água: quiques', def: 1, min: 0, max: 3, int: true },
      { key: 'aguaForcaQuique', label: 'Água: força do quique', def: 0.55, min: 0.1, max: 1 },
      { key: 'fogoTurnos', label: 'Fogo: turnos do chão em chamas', def: 2, min: 0, max: 5, int: true },
      { key: 'fogoDano', label: 'Fogo: dano do chão em chamas', def: 4, min: 0, max: 50, int: true },
      { key: 'fogoRaio', label: 'Fogo: tamanho do chão em chamas', def: 80, min: 20, max: 300 },
      { key: 'terraCratera', label: 'Terra: tamanho da cratera (×)', def: 1.5, min: 0.5, max: 3 },
    ],
  },
];

function clone<T>(v: T): T {
  return JSON.parse(JSON.stringify(v)) as T;
}

export function BalanceEditorView({ catalogNames }: Props) {
  const [token, setToken] = useState<string>(() => loadSavedToken());
  const [tokenDraft, setTokenDraft] = useState('');
  const [remember, setRemember] = useState(true);
  const [tokenError, setTokenError] = useState<string | null>(null);
  const [checkingToken, setCheckingToken] = useState(false);

  const [dev, setDev] = useState<RepoFile<BalanceTableJson> | null>(null);
  const [mainText, setMainText] = useState<string | null>(null);
  const [mainSha, setMainSha] = useState<string | undefined>(undefined);
  const [report, setReport] = useState<BalanceReport | null>(null);
  const [published, setPublished] = useState<CatalogRow[]>([]);
  const [autoRun, setAutoRun] = useState<AutoRun | null>(null);

  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [section, setSection] = useState<Section>('ninjas');
  const [editing, setEditing] = useState<Editing | null>(null);
  const [simulation, setSimulation] = useState<Simulation | null>(null);

  const table = dev?.data ?? null;
  const defaults = useMemo(() => (table ? defaultsOf(table) : null), [table]);

  const reload = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [d, m, r, cat, run] = await Promise.all([
        readRepoJson<BalanceTableJson>(TABLE_PATH, 'dev', token),
        readRepoJson<BalanceTableJson>(TABLE_PATH, 'main', token),
        readRepoJson<BalanceReport>(REPORT_PATH, 'dev', token),
        loadCatalog(token, catalogNames).catch(() => null),
        token ? latestAutoRun(token).catch(() => null) : Promise.resolve(null),
      ]);
      if (!d) throw new Error('A tabela de equilíbrio não foi encontrada na branch dev.');
      setDev(d);
      setMainText(m?.text ?? null);
      setMainSha(m?.sha);
      setReport(r?.data ?? null);
      if (cat) setPublished(cat.rows);
      setAutoRun(run);
    } catch (err) {
      if (err instanceof AdminApiError && err.status === 401) {
        forgetToken();
        setToken('');
      }
      setError(err instanceof Error ? err.message : 'Falha ao ler a tabela.');
    } finally {
      setLoading(false);
    }
  }, [token, catalogNames]);

  useEffect(() => {
    void reload();
  }, [reload]);

  // Acompanha o ajuste automático; quando termina, recarrega a tabela e o relatório.
  const wasRunning = useRef(false);
  useEffect(() => {
    if (!token) return;
    const running = autoRun && autoRun.status !== 'completed';
    if (!running && wasRunning.current) {
      wasRunning.current = false;
      void reload();
      setNotice('Ajuste automático terminou. Tabela e relatório atualizados.');
      return;
    }
    if (!running) return;
    wasRunning.current = true;
    const id = window.setTimeout(async () => {
      try {
        setAutoRun(await latestAutoRun(token));
      } catch {
        // tenta de novo na próxima volta
      }
    }, 12000);
    return () => window.clearTimeout(id);
  }, [autoRun, token, reload]);

  const submitToken = async () => {
    const t = tokenDraft.trim();
    if (!t) return;
    setCheckingToken(true);
    setTokenError(null);
    try {
      await verifyToken(t);
      if (remember) saveToken(t);
      setToken(t);
      setTokenDraft('');
    } catch (err) {
      setTokenError(err instanceof Error ? err.message : 'Token recusado.');
    } finally {
      setCheckingToken(false);
    }
  };

  /** Grava a tabela inteira na dev. */
  const saveTable = async (next: BalanceTableJson, message: string) => {
    if (!dev || !token) return false;
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const text = tableToText(next);
      const sha = await writeRepoText(TABLE_PATH, 'dev', text, dev.sha, message, token);
      setDev({ data: next, sha, text });
      setNotice('Salvo na dev. O app DEV já usa a tabela nova; o ajuste automático roda em seguida (cerca de 2 minutos).');
      window.setTimeout(async () => {
        try {
          setAutoRun(await latestAutoRun(token));
        } catch {
          // sem problema
        }
      }, 8000);
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Falha ao salvar.');
      return false;
    } finally {
      setSaving(false);
    }
  };

  const promote = async () => {
    if (!dev || !token) return;
    if (autoRun && autoRun.status !== 'completed') {
      if (!window.confirm('O ajuste automático ainda está rodando e pode mudar a tabela. Promover mesmo assim?')) return;
    }
    if (!window.confirm('Levar a tabela da dev para o jogo oficial? Todos os jogadores do app principal recebem os novos valores.')) return;
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const fresh = await readRepoJson<BalanceTableJson>(TABLE_PATH, 'dev', token);
      if (!fresh) throw new Error('Tabela da dev não encontrada.');
      const sha = await writeRepoText(TABLE_PATH, 'main', fresh.text, mainSha, 'Equilíbrio: promove a tabela da dev', token);
      setMainText(fresh.text);
      setMainSha(sha);
      setDev(fresh);
      setNotice('Tabela promovida. O app principal passa a usar os novos valores ao abrir.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Falha ao promover.');
    } finally {
      setSaving(false);
    }
  };

  /** Simula uma tabela em rascunho no GitHub, sem salvar. */
  const simulate = async (draft: BalanceTableJson, label: string, focusId?: string) => {
    if (!token) return;
    setError(null);
    try {
      const pedido = await startSimulation(token, draft);
      setSimulation({ pedido, label, focusId, startedAt: Date.now(), status: 'rodando' });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Falha ao pedir a simulação.');
    }
  };

  useEffect(() => {
    if (!token || !simulation || simulation.status !== 'rodando') return;
    const id = window.setTimeout(async () => {
      try {
        const result = await readSimulation(token, simulation.pedido);
        if (result) {
          setSimulation((s) => (s && s.pedido === simulation.pedido ? { ...s, status: 'pronto', result } : s));
          return;
        }
        const run = await findSimulationRun(token, simulation.pedido);
        if (run?.status === 'completed' && run.conclusion !== 'success') {
          setSimulation((s) =>
            s && s.pedido === simulation.pedido
              ? { ...s, status: 'falhou', url: run.url, error: 'A simulação falhou no GitHub. Veja o registro.' }
              : s
          );
          return;
        }
        if (Date.now() - simulation.startedAt > 12 * 60 * 1000) {
          setSimulation((s) => (s && s.pedido === simulation.pedido ? { ...s, status: 'falhou', url: run?.url, error: 'A simulação demorou demais.' } : s));
          return;
        }
        setSimulation((s) => (s && s.pedido === simulation.pedido ? { ...s, url: run?.url ?? s.url, startedAt: s.startedAt } : s));
      } catch {
        // tenta de novo na próxima volta
        setSimulation((s) => (s ? { ...s } : s));
      }
    }, 10000);
    return () => window.clearTimeout(id);
  }, [simulation, token]);

  const reportById = useMemo(() => {
    const m = new Map<string, BalanceReport['ninjas'][number]>();
    for (const n of report?.ninjas ?? []) m.set(n.id, n);
    return m;
  }, [report]);

  const rows = useMemo(() => {
    const out: Array<{ id: string; name: string; row: NinjaRow | null; published: CatalogRow | null }> = [];
    const pub = new Map(published.map((p) => [p.id, p]));
    for (const [id, row] of Object.entries(table?.ninjas ?? {})) {
      out.push({ id, name: row.nome || pub.get(id)?.name || id, row, published: pub.get(id) ?? null });
    }
    for (const p of published) {
      if (!table?.ninjas[p.id]) out.push({ id: p.id, name: p.name, row: null, published: p });
    }
    return out.sort((a, b) => Number(!!a.row) - Number(!!b.row) || a.name.localeCompare(b.name, 'pt-BR'));
  }, [table, published]);

  const devDiffersFromMain = !!dev && mainText !== null && dev.text !== mainText;
  const running = !!autoRun && autoRun.status !== 'completed';

  return (
    <div className="mx-auto w-full max-w-3xl px-4 py-5 sm:px-6">
      <div className="mb-4 flex items-start justify-between gap-3">
        <div>
          <h1 className="text-base font-semibold text-slate-100">Equilíbrio do jogo</h1>
          <p className="mt-1 text-xs text-slate-400">
            Vida, dano, elemento, formatos, efeitos e passiva de cada ninja, e as regras gerais. Salvar
            grava em <span className="text-sky-300">teste (dev)</span>; promover leva ao{' '}
            <span className="text-emerald-300">jogo oficial</span>.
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

      {!token && (
        <section className={`${card} mb-4 grid gap-2 text-xs text-slate-300`}>
          <span className="flex items-center gap-2 font-medium">
            <KeyRound className="h-3.5 w-3.5 text-amber-300" aria-hidden="true" />
            Para salvar e promover, informe o token do GitHub (o mesmo da aba Release)
          </span>
          <div className="flex gap-2">
            <input
              type="password"
              autoComplete="off"
              spellCheck={false}
              value={tokenDraft}
              onChange={(e) => setTokenDraft(e.target.value)}
              placeholder="github_pat_…"
              className={`${input} min-w-0 flex-1 font-mono`}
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
            <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} />
            Lembrar neste aparelho
          </label>
          {tokenError && <span className="text-red-300">{tokenError}</span>}
        </section>
      )}

      {/* Situação: ajuste automático e promoção */}
      {dev && (
        <section className={`${card} mb-4 grid gap-2 text-xs`}>
          <div className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-2 text-slate-300">
              {running ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin text-amber-300" aria-hidden="true" />
              ) : autoRun?.conclusion === 'failure' ? (
                <AlertTriangle className="h-3.5 w-3.5 text-red-300" aria-hidden="true" />
              ) : (
                <Sparkles className="h-3.5 w-3.5 text-violet-300" aria-hidden="true" />
              )}
              {running
                ? 'Ajuste automático rodando…'
                : autoRun?.conclusion === 'failure'
                ? 'O último ajuste automático falhou. Confira o registro.'
                : report?.geradoEm
                ? `Simulador: ${new Date(report.geradoEm).toLocaleString('pt-BR')}`
                : 'Simulador ainda não rodou.'}
            </span>
            {autoRun && (
              <a href={autoRun.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-slate-400 hover:text-slate-200">
                Registro <ExternalLink className="h-3 w-3" aria-hidden="true" />
              </a>
            )}
          </div>
          {!!report?.mudancas?.length && (
            <ul className="grid gap-0.5 text-[11px] text-slate-400">
              {report.mudancas.map((m) => (
                <li key={m.id}>
                  {m.tipo === 'novo'
                    ? `• ${m.nome} entrou na tabela pelos padrões`
                    : `• ${m.nome}: vida ${m.vida?.[0]} → ${m.vida?.[1]}, dano ${m.dano?.[0]} → ${m.dano?.[1]}`}
                </li>
              ))}
            </ul>
          )}
          <div className="flex items-center justify-between gap-2 border-t border-white/5 pt-2">
            <span className={devDiffersFromMain ? 'text-amber-200' : 'text-slate-500'}>
              {devDiffersFromMain ? 'A dev tem mudanças que o jogo oficial ainda não recebeu.' : 'Jogo oficial igual à dev.'}
            </span>
            <button
              type="button"
              onClick={() => void promote()}
              disabled={!token || saving || !devDiffersFromMain}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 font-semibold text-white hover:bg-emerald-500 disabled:opacity-40 cursor-pointer"
            >
              <Rocket className="h-3.5 w-3.5" aria-hidden="true" /> Promover
            </button>
          </div>
        </section>
      )}

      {notice && (
        <div role="status" className="mb-4 flex items-start gap-2 rounded-lg border border-emerald-500/30 bg-emerald-950/25 px-3 py-2 text-xs text-emerald-200">
          <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" /> {notice}
        </div>
      )}
      {error && (
        <div role="alert" className="mb-4 rounded-lg border border-red-500/30 bg-red-950/25 px-3 py-2 text-xs text-red-200">
          {error}
        </div>
      )}

      {simulation && !editing && (
        <SimulationPanel simulation={simulation} reportById={reportById} onClose={() => setSimulation(null)} />
      )}

      {/* Seções */}
      <div className="mb-3 flex gap-1 rounded-lg border border-white/10 bg-[#0D0F15] p-1 text-xs">
        {(
          [
            ['ninjas', 'Ninjas'],
            ['padroes', 'Padrões'],
            ['regras', 'Regras'],
          ] as Array<[Section, string]>
        ).map(([k, t]) => (
          <button
            key={k}
            type="button"
            onClick={() => setSection(k)}
            className={`flex-1 rounded-md px-3 py-1.5 cursor-pointer ${section === k ? 'bg-amber-600 text-white' : 'text-slate-300 hover:bg-white/5'}`}
          >
            {t}
          </button>
        ))}
      </div>

      {loading && !table && (
        <div className="flex items-center gap-2 text-xs text-slate-400">
          <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> Lendo a tabela…
        </div>
      )}

      {table && defaults && section === 'ninjas' && (
        <div className="grid gap-2">
          {rows.map((r) => {
            const rep = reportById.get(r.id);
            if (!r.row) {
              return (
                <div key={r.id} className={`${card} flex items-center justify-between gap-3 border-violet-400/30`}>
                  <div className="min-w-0">
                    <div className="truncate text-sm font-medium text-slate-100">{r.name}</div>
                    <div className="mt-0.5 text-[11px] text-violet-300">Novo · padrão automático</div>
                    <div className="text-[11px] text-slate-500">
                      Já joga pelos padrões. O ajuste automático coloca na tabela na próxima execução.
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setEditing({ id: r.id, isNew: true, row: rowFromDefaults(defaults, r.name, undefined, 'dano') })
                    }
                    className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-violet-400/40 px-2.5 py-1.5 text-xs text-violet-200 hover:bg-violet-500/10 cursor-pointer"
                  >
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" /> Adicionar
                  </button>
                </div>
              );
            }
            const row = r.row;
            const effects = MOVES.flatMap((m) => (row.efeitos?.[m.key] ?? []).map((e) => `${statusLabel(e)} (${m.label})`));
            return (
              <button
                key={r.id}
                type="button"
                onClick={() => setEditing({ id: r.id, isNew: false, row: clone(row) })}
                className={`${card} text-left hover:border-white/25 cursor-pointer`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="truncate text-sm font-medium text-slate-100">{r.name}</div>
                    <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px]">
                      <span className={`rounded border px-1.5 py-0.5 ${NATURE_COLOR[row.elemento ?? ''] ?? 'border-white/10 text-slate-400'}`}>
                        {natureLabel(row.elemento)}
                      </span>
                      <span className="text-slate-300">
                        Vida {row.vida ?? '—'} · Dano {row.dano ?? '—'}
                      </span>
                      {row.ajusteAutomatico && (
                        <span className="rounded border border-violet-400/30 bg-violet-500/10 px-1.5 py-0.5 text-violet-200">
                          ajuste automático
                        </span>
                      )}
                    </div>
                    <div className="mt-1 text-[11px] text-slate-500">
                      {passiveLabel(row.passiva)} · Ôgi: {shapeLabel(row.formatos?.ogi)}
                      {effects.length ? ` · ${effects.join(', ')}` : ''}
                    </div>
                  </div>
                  {rep && (
                    <span
                      className={`shrink-0 rounded-md px-2 py-1 text-xs font-semibold ${
                        rep.situacao === 'ok'
                          ? 'bg-emerald-500/15 text-emerald-200'
                          : rep.situacao === 'forte'
                          ? 'bg-red-500/15 text-red-200'
                          : 'bg-sky-500/15 text-sky-200'
                      }`}
                      title="Vitórias no simulador"
                    >
                      {rep.vitorias.toFixed(0)}%{rep.situacao === 'forte' ? ' ⬆' : rep.situacao === 'fraco' ? ' ⬇' : ''}
                    </span>
                  )}
                </div>
              </button>
            );
          })}
          <p className="mt-1 text-[11px] text-slate-500">
            Porcentagem = vitórias no simulador. Faixa equilibrada: {Math.round((report?.faixa?.min ?? 0.44) * 100)}% a{' '}
            {Math.round((report?.faixa?.max ?? 0.57) * 100)}%.
          </p>
        </div>
      )}

      {table && defaults && section === 'padroes' && (
        <DefaultsEditor
          defaults={defaults}
          disabled={!token || saving}
          onSave={(d) => {
            const next = clone(table);
            next.padroes = d;
            return saveTable(next, 'Equilíbrio: padrões para ninja novo (Studio)');
          }}
        />
      )}

      {table && section === 'regras' && (
        <RulesEditor
          table={table}
          disabled={!token || saving}
          onSave={(next) => saveTable(next, 'Equilíbrio: regras gerais (Studio)')}
          onSimulate={(next) => void simulate(next, 'regras em rascunho')}
          simulating={simulation?.status === 'rodando'}
        />
      )}

      {editing && table && defaults && (
        <NinjaEditor
          editing={editing}
          defaults={defaults}
          table={table}
          saving={saving}
          canSave={!!token}
          onClose={() => setEditing(null)}
          simulation={simulation}
          reportById={reportById}
          onSimulate={(row) => {
            const next = clone(table);
            next.ninjas = { ...next.ninjas, [editing.id]: row };
            void simulate(next, row.nome || editing.id, editing.id);
          }}
          onCloseSimulation={() => setSimulation(null)}
          onSave={async (row) => {
            const next = clone(table);
            next.ninjas = { ...next.ninjas, [editing.id]: row };
            const ok = await saveTable(next, `Equilíbrio: ${row.nome || editing.id} (Studio)`);
            if (ok) setEditing(null);
          }}
        />
      )}
    </div>
  );
}

// ── ficha do ninja ────────────────────────────────────────────────────

function NinjaEditor({
  editing,
  defaults,
  table,
  saving,
  canSave,
  onClose,
  onSave,
  simulation,
  reportById,
  onSimulate,
  onCloseSimulation,
}: {
  editing: Editing;
  defaults: Defaults;
  table: BalanceTableJson;
  saving: boolean;
  canSave: boolean;
  onClose: () => void;
  onSave: (row: NinjaRow) => void;
  simulation: Simulation | null;
  reportById: Map<string, BalanceReport['ninjas'][number]>;
  onSimulate: (row: NinjaRow) => void;
  onCloseSimulation: () => void;
}) {
  const [row, setRow] = useState<NinjaRow>(editing.row);
  const [role, setRole] = useState('dano');
  const problems = rowProblems(row);
  const set = (patch: Partial<NinjaRow>) => setRow((r) => ({ ...r, ...patch }));

  const toggleEffect = (move: MoveKey, key: string) => {
    const list = row.efeitos?.[move] ?? [];
    const next = list.includes(key) ? list.filter((k) => k !== key) : [...list, key];
    set({ efeitos: { ...(row.efeitos ?? {}), [move]: next } });
  };

  const applyDefaults = (nature = row.elemento, r = role) => {
    const base = rowFromDefaults(defaults, row.nome || editing.id, nature, r);
    setRow((cur) => ({ ...cur, ...base, ajusteAutomatico: true }));
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 sm:items-center" role="dialog" aria-modal="true">
      <div className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-t-2xl border border-white/10 bg-[#0B0D12] p-4 sm:rounded-2xl">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-100">
            {editing.isNew ? 'Adicionar à tabela: ' : ''}
            {row.nome || editing.id}
          </h2>
          <button type="button" onClick={onClose} className="text-slate-400 hover:text-slate-200 cursor-pointer" aria-label="Fechar">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="grid gap-3">
          <div className="grid grid-cols-2 gap-2">
            <label className={label}>
              Elemento
              <select
                className={input}
                value={row.elemento ?? ''}
                onChange={(e) => {
                  const v = e.target.value || undefined;
                  if (editing.isNew) applyDefaults(v, role);
                  else set({ elemento: v });
                }}
              >
                <option value="">Sem elemento</option>
                {NATURES.map((n) => (
                  <option key={n.key} value={n.key}>
                    {n.label}
                  </option>
                ))}
              </select>
            </label>
            <label className={label}>
              Função (para os padrões)
              <select
                className={input}
                value={role}
                onChange={(e) => {
                  setRole(e.target.value);
                  if (editing.isNew) applyDefaults(row.elemento, e.target.value);
                }}
              >
                {ROLES.map((r) => (
                  <option key={r.key} value={r.key}>
                    {r.label}
                  </option>
                ))}
              </select>
            </label>
            <label className={label}>
              Vida
              <input
                type="number"
                inputMode="numeric"
                className={input}
                value={row.vida ?? ''}
                onChange={(e) => set({ vida: e.target.value === '' ? undefined : Number(e.target.value) })}
              />
            </label>
            <label className={label}>
              Dano
              <input
                type="number"
                inputMode="numeric"
                className={input}
                value={row.dano ?? ''}
                onChange={(e) => set({ dano: e.target.value === '' ? undefined : Number(e.target.value) })}
              />
            </label>
          </div>

          <label className="flex items-start gap-2 rounded-lg border border-violet-400/30 bg-violet-500/5 p-2.5 text-xs text-slate-200">
            <input
              type="checkbox"
              className="mt-0.5"
              checked={!!row.ajusteAutomatico}
              onChange={(e) => set({ ajusteAutomatico: e.target.checked })}
            />
            <span>
              <span className="font-medium">Ajuste automático</span>
              <span className="block text-[11px] text-slate-400">
                O GitHub corrige vida e dano pelo simulador até o ninja ficar na faixa equilibrada. Desligue para manter
                os números que você escolheu.
              </span>
            </span>
          </label>

          {MOVES.map((m) => (
            <div key={m.key} className="rounded-lg border border-white/10 p-2.5">
              <div className="mb-2 flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-slate-200">{m.label}</span>
                <select
                  className={`${input} w-32`}
                  value={row.formatos?.[m.key] ?? 'unico'}
                  onChange={(e) => set({ formatos: { ...(row.formatos ?? {}), [m.key]: e.target.value } })}
                  aria-label={`Formato do ${m.label}`}
                >
                  {SHAPES.map((s) => (
                    <option key={s.key} value={s.key}>
                      {s.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {STATUSES.map((s) => {
                  const on = (row.efeitos?.[m.key] ?? []).includes(s.key);
                  const blocked = s.key === 'paralisia' && m.key !== 'ogi';
                  return (
                    <button
                      key={s.key}
                      type="button"
                      disabled={blocked && !on}
                      onClick={() => toggleEffect(m.key, s.key)}
                      className={`rounded-full border px-2.5 py-1 text-[11px] cursor-pointer disabled:cursor-not-allowed disabled:opacity-30 ${
                        on ? 'border-amber-400/60 bg-amber-500/20 text-amber-100' : 'border-white/10 text-slate-400 hover:border-white/25'
                      }`}
                    >
                      {s.label}
                    </button>
                  );
                })}
              </div>
              <label className={`${label} mt-2`}>
                Descrição (vazio = automática)
                <textarea
                  rows={2}
                  maxLength={240}
                  className={`${input} resize-y`}
                  value={row.descricoes?.[m.key] ?? ''}
                  placeholder={autoMoveDescription(table, m.key, row)}
                  onChange={(e) => set({ descricoes: { ...(row.descricoes ?? {}), [m.key]: e.target.value } })}
                />
              </label>
            </div>
          ))}

          <label className={label}>
            Passiva
            <select className={input} value={row.passiva ?? ''} onChange={(e) => set({ passiva: e.target.value || undefined })}>
              <option value="">Nenhuma</option>
              {PASSIVES.map((p) => (
                <option key={p.key} value={p.key}>
                  {p.label} — {p.desc}
                </option>
              ))}
            </select>
          </label>

          {problems.length > 0 && (
            <ul className="grid gap-0.5 text-[11px] text-red-300">
              {problems.map((p) => (
                <li key={p}>• {p}</li>
              ))}
            </ul>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <button
              type="button"
              onClick={() => applyDefaults()}
              className="text-[11px] text-slate-400 underline underline-offset-2 hover:text-slate-200 cursor-pointer"
            >
              Usar os padrões (elemento + função)
            </button>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg border border-white/10 px-3 py-2 text-xs text-slate-300 hover:border-white/25 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={!canSave || saving || problems.length > 0}
                onClick={() => onSave(cleanRow(row))}
                className="rounded-lg bg-amber-600 px-3 py-2 text-xs font-semibold text-white hover:bg-amber-500 disabled:opacity-40 cursor-pointer"
              >
                {saving ? 'Salvando…' : 'Salvar na dev'}
              </button>
            </div>
          </div>
          <button
            type="button"
            disabled={!canSave || problems.length > 0 || simulation?.status === 'rodando'}
            onClick={() => onSimulate(cleanRow(row))}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-violet-400/40 px-3 py-2 text-xs text-violet-100 hover:bg-violet-500/10 disabled:opacity-40 cursor-pointer"
          >
            {simulation?.status === 'rodando' ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <FlaskConical className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            Simular sem salvar
          </button>
          {simulation && (
            <SimulationPanel simulation={simulation} reportById={reportById} onClose={onCloseSimulation} />
          )}
          {!canSave && <p className="text-[11px] text-amber-200">Informe o token do GitHub para salvar ou simular.</p>}
        </div>
      </div>
    </div>
  );
}

// ── padrões ───────────────────────────────────────────────────────────

function DefaultsEditor({
  defaults,
  disabled,
  onSave,
}: {
  defaults: Defaults;
  disabled: boolean;
  onSave: (d: Defaults) => Promise<boolean>;
}) {
  const [d, setD] = useState<Defaults>(() => clone(defaults));
  useEffect(() => setD(clone(defaults)), [defaults]);
  const invalid = ROLES.some(
    (r) =>
      !Number.isInteger(d.funcoes[r.key]?.vida) ||
      d.funcoes[r.key].vida < 50 ||
      d.funcoes[r.key].vida > 300 ||
      !Number.isInteger(d.funcoes[r.key]?.dano) ||
      d.funcoes[r.key].dano < 5 ||
      d.funcoes[r.key].dano > 80
  );

  return (
    <div className="grid gap-3">
      <p className="text-[11px] text-slate-400">
        Um ninja publicado sem linha na tabela entra com estes valores, pela função e pelo elemento do pacote dele, e
        já vem com o ajuste automático ligado.
      </p>
      <section className={`${card} grid gap-2`}>
        <h3 className="text-xs font-semibold text-slate-200">Por função</h3>
        {ROLES.map((r) => {
          const f = d.funcoes[r.key];
          const upd = (patch: Partial<typeof f>) => setD((x) => ({ ...x, funcoes: { ...x.funcoes, [r.key]: { ...f, ...patch } } }));
          return (
            <div key={r.key} className="grid grid-cols-[1fr_1fr_2fr] items-end gap-2 border-t border-white/5 pt-2 first-of-type:border-0 first-of-type:pt-0">
              <span className="col-span-3 text-xs font-medium text-slate-300">{r.label}</span>
              <label className={label}>
                Vida
                <input type="number" className={input} value={f.vida} onChange={(e) => upd({ vida: Number(e.target.value) })} />
              </label>
              <label className={label}>
                Dano
                <input type="number" className={input} value={f.dano} onChange={(e) => upd({ dano: Number(e.target.value) })} />
              </label>
              <label className={label}>
                Passiva
                <select className={input} value={f.passiva ?? ''} onChange={(e) => upd({ passiva: e.target.value || null })}>
                  <option value="">Nenhuma</option>
                  {PASSIVES.map((p) => (
                    <option key={p.key} value={p.key}>
                      {p.label}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          );
        })}
      </section>

      <section className={`${card} grid gap-2`}>
        <h3 className="text-xs font-semibold text-slate-200">Formato do tiro</h3>
        <div className="grid grid-cols-3 gap-2">
          {MOVES.map((m) => (
            <label key={m.key} className={label}>
              {m.label}
              <select
                className={input}
                value={d.formatos[m.key]}
                onChange={(e) => setD((x) => ({ ...x, formatos: { ...x.formatos, [m.key]: e.target.value } }))}
              >
                {SHAPES.map((s) => (
                  <option key={s.key} value={s.key}>
                    {s.label}
                  </option>
                ))}
              </select>
            </label>
          ))}
        </div>
      </section>

      <section className={`${card} grid gap-2`}>
        <h3 className="text-xs font-semibold text-slate-200">Efeito de cada elemento</h3>
        {NATURES.map((n) => {
          const sig = d.efeitoPorElemento[n.key];
          const upd = (v: { golpe: MoveKey; efeito: string } | null) =>
            setD((x) => ({ ...x, efeitoPorElemento: { ...x.efeitoPorElemento, [n.key]: v } }));
          return (
            <div key={n.key} className="grid grid-cols-[80px_1fr_1fr] items-center gap-2">
              <span className="text-xs text-slate-300">{n.label}</span>
              <select
                className={input}
                value={sig?.efeito ?? ''}
                aria-label={`Efeito do ${n.label}`}
                onChange={(e) => {
                  const efeito = e.target.value;
                  if (!efeito) return upd(null);
                  upd({ golpe: efeito === 'paralisia' ? 'ogi' : sig?.golpe ?? 'habilidade', efeito });
                }}
              >
                <option value="">Nenhum</option>
                {STATUSES.map((s) => (
                  <option key={s.key} value={s.key}>
                    {s.label}
                  </option>
                ))}
              </select>
              <select
                className={input}
                value={sig?.golpe ?? 'habilidade'}
                disabled={!sig}
                aria-label={`Golpe do efeito do ${n.label}`}
                onChange={(e) => sig && upd({ ...sig, golpe: e.target.value as MoveKey })}
              >
                {MOVES.map((m) => (
                  <option key={m.key} value={m.key} disabled={sig?.efeito === 'paralisia' && m.key !== 'ogi'}>
                    no {m.label}
                  </option>
                ))}
              </select>
            </div>
          );
        })}
      </section>

      {invalid && <p className="text-[11px] text-red-300">Vida de 50 a 300 e dano de 5 a 80, números inteiros.</p>}
      <div className="flex justify-end">
        <button
          type="button"
          disabled={disabled || invalid}
          onClick={() => void onSave(d)}
          className="rounded-lg bg-amber-600 px-3 py-2 text-xs font-semibold text-white hover:bg-amber-500 disabled:opacity-40 cursor-pointer"
        >
          Salvar padrões na dev
        </button>
      </div>
    </div>
  );
}

// ── regras ────────────────────────────────────────────────────────────

function RulesEditor({
  table,
  disabled,
  onSave,
  onSimulate,
  simulating,
}: {
  table: BalanceTableJson;
  disabled: boolean;
  onSave: (next: BalanceTableJson) => Promise<boolean>;
  onSimulate: (next: BalanceTableJson) => void;
  simulating: boolean;
}) {
  const [draft, setDraft] = useState<BalanceTableJson>(() => clone(table));
  useEffect(() => setDraft(clone(table)), [table]);

  const problems: string[] = [];
  for (const g of RULE_GROUPS) {
    for (const f of g.fields) {
      const v = draft[g.section]?.[f.key];
      if (v === undefined) continue;
      if (typeof v !== 'number' || Number.isNaN(v) || v < f.min || v > f.max || (f.int && !Number.isInteger(v))) {
        problems.push(`${f.label}: ${f.int ? 'inteiro ' : ''}de ${f.min} a ${f.max}`);
      }
    }
  }

  return (
    <div className="grid gap-3">
      {RULE_GROUPS.map((g) => (
        <section key={g.title} className={`${card} grid gap-2`}>
          <h3 className="text-xs font-semibold text-slate-200">{g.title}</h3>
          <div className="grid grid-cols-2 gap-2">
            {g.fields.map((f) => (
              <label key={f.key} className={label}>
                {f.label}
                <input
                  type="number"
                  step={f.int ? 1 : 0.01}
                  inputMode="decimal"
                  className={input}
                  value={draft[g.section]?.[f.key] ?? f.def}
                  onChange={(e) =>
                    setDraft((x) => ({
                      ...x,
                      [g.section]: { ...(x[g.section] ?? {}), [f.key]: e.target.value === '' ? Number.NaN : Number(e.target.value) },
                    }))
                  }
                />
              </label>
            ))}
          </div>
        </section>
      ))}
      {problems.length > 0 && (
        <ul className="grid gap-0.5 text-[11px] text-red-300">
          {problems.map((p) => (
            <li key={p}>• {p}</li>
          ))}
        </ul>
      )}
      <div className="flex justify-end gap-2">
        <button
          type="button"
          disabled={disabled || problems.length > 0 || simulating}
          onClick={() => onSimulate(draft)}
          className="inline-flex items-center gap-1.5 rounded-lg border border-violet-400/40 px-3 py-2 text-xs text-violet-100 hover:bg-violet-500/10 disabled:opacity-40 cursor-pointer"
        >
          <FlaskConical className="h-3.5 w-3.5" aria-hidden="true" /> Simular sem salvar
        </button>
        <button
          type="button"
          disabled={disabled || problems.length > 0}
          onClick={() => void onSave(draft)}
          className="rounded-lg bg-amber-600 px-3 py-2 text-xs font-semibold text-white hover:bg-amber-500 disabled:opacity-40 cursor-pointer"
        >
          Salvar regras na dev
        </button>
      </div>
    </div>
  );
}

function cleanRow(row: NinjaRow): NinjaRow {
  const clean: NinjaRow = { ...row };
  if (!clean.passiva) delete clean.passiva;
  if (!clean.elemento) delete clean.elemento;
  const ef: NinjaRow['efeitos'] = {};
  for (const m of MOVES) if (row.efeitos?.[m.key]?.length) ef[m.key] = row.efeitos[m.key];
  clean.efeitos = ef;
  const desc: NinjaRow['descricoes'] = {};
  for (const m of MOVES) {
    const t = row.descricoes?.[m.key]?.trim();
    if (t) desc[m.key] = t;
  }
  if (Object.keys(desc).length) clean.descricoes = desc;
  else delete clean.descricoes;
  return clean;
}

// ── resultado da simulação ────────────────────────────────────────────

function SimulationPanel({
  simulation,
  reportById,
  onClose,
}: {
  simulation: Simulation;
  reportById: Map<string, BalanceReport['ninjas'][number]>;
  onClose: () => void;
}) {
  const r = simulation.result;
  const min = r?.faixa?.min ?? 0.44;
  const max = r?.faixa?.max ?? 0.57;
  return (
    <section className="mb-4 grid gap-2 rounded-xl border border-violet-400/30 bg-violet-950/20 p-3 text-xs" role="status">
      <div className="flex items-center justify-between gap-2">
        <span className="flex items-center gap-2 font-medium text-violet-100">
          {simulation.status === 'rodando' ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
          ) : simulation.status === 'falhou' ? (
            <AlertTriangle className="h-3.5 w-3.5 text-red-300" aria-hidden="true" />
          ) : (
            <FlaskConical className="h-3.5 w-3.5" aria-hidden="true" />
          )}
          {simulation.status === 'rodando'
            ? `Simulando ${simulation.label}… (cerca de 2 a 3 minutos; nada foi salvo)`
            : simulation.status === 'falhou'
            ? simulation.error
            : `Simulação de ${simulation.label} (nada foi salvo)`}
        </span>
        <span className="flex shrink-0 items-center gap-2">
          {simulation.url && (
            <a href={simulation.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-slate-400 hover:text-slate-200">
              Registro <ExternalLink className="h-3 w-3" aria-hidden="true" />
            </a>
          )}
          <button type="button" onClick={onClose} className="text-slate-400 hover:text-slate-200 cursor-pointer" aria-label="Fechar simulação">
            <X className="h-3.5 w-3.5" />
          </button>
        </span>
      </div>
      {r?.erros && (
        <ul className="grid gap-0.5 text-red-300">
          {r.erros.map((e) => (
            <li key={e}>• {e}</li>
          ))}
        </ul>
      )}
      {r?.ninjas && (
        <>
          <ul className="grid gap-1">
            {r.ninjas.map((n) => {
              const before = reportById.get(n.id)?.vitorias;
              const delta = before === undefined ? null : n.vitorias - before;
              const focus = n.id === simulation.focusId;
              return (
                <li
                  key={n.id}
                  className={`flex items-center justify-between gap-2 rounded-md px-2 py-1 ${focus ? 'bg-violet-500/20 ring-1 ring-violet-400/50' : ''}`}
                >
                  <span className={`truncate ${focus ? 'font-semibold text-white' : 'text-slate-300'}`}>{n.nome}</span>
                  <span className="flex shrink-0 items-center gap-2">
                    {delta !== null && Math.abs(delta) >= 0.5 && (
                      <span className="text-[10px] text-slate-500">
                        antes {before!.toFixed(0)}%
                      </span>
                    )}
                    <span
                      className={`rounded px-1.5 py-0.5 font-semibold ${
                        n.situacao === 'ok' ? 'text-emerald-200' : n.situacao === 'forte' ? 'text-red-200' : 'text-sky-200'
                      }`}
                    >
                      {n.vitorias.toFixed(0)}%{n.situacao === 'forte' ? ' ⬆' : n.situacao === 'fraco' ? ' ⬇' : ''}
                    </span>
                  </span>
                </li>
              );
            })}
          </ul>
          <p className="text-[11px] text-slate-500">
            Faixa equilibrada: {Math.round(min * 100)}% a {Math.round(max * 100)}%. ⬆ forte demais, ⬇ fraco demais.
          </p>
        </>
      )}
    </section>
  );
}
