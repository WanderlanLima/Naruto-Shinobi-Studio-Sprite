import { AdminApiError, GAME_REPO, request } from './ninjaReleaseAdmin';

/**
 * Tabela de equilíbrio do jogo (balance/equilibrio.json) para a aba Equilíbrio.
 *
 * Lê e grava pelo endereço de conteúdo da API do GitHub (que libera o navegador). Salvar
 * grava na branch dev: o app DEV usa na hora, e o workflow "Equilíbrio automático" roda o
 * simulador e ajusta os ninjas marcados. Promover copia a tabela da dev para a main.
 */

export const TABLE_PATH = 'balance/equilibrio.json';
export const REPORT_PATH = 'balance/relatorio.json';
export const AUTO_WORKFLOW_NAME = 'Equilíbrio automático';

export const NATURES = [
  { key: 'fogo', label: 'Fogo' },
  { key: 'agua', label: 'Água' },
  { key: 'vento', label: 'Vento' },
  { key: 'relampago', label: 'Relâmpago' },
  { key: 'terra', label: 'Terra' },
] as const;

export const SHAPES = [
  { key: 'unico', label: 'Um alvo' },
  { key: 'linha', label: 'Atravessa' },
  { key: 'area', label: 'Área' },
] as const;

export const STATUSES = [
  { key: 'chamas', label: 'Chamas' },
  { key: 'veneno', label: 'Veneno' },
  { key: 'lentidao', label: 'Lentidão' },
  { key: 'selamento', label: 'Selamento' },
  { key: 'suprimido', label: 'Suprimido' },
  { key: 'paralisia', label: 'Paralisia' },
] as const;

export const PASSIVES = [
  { key: 'vontade_de_ferro', label: 'Vontade de Ferro', desc: 'Ignora o primeiro efeito negativo da partida.' },
  { key: 'olho_certeiro', label: 'Olho Certeiro', desc: 'Crítico mais forte.' },
  { key: 'passos_rapidos', label: 'Passos Rápidos', desc: 'Anda mais longe a cada turno.' },
  { key: 'foco_de_chakra', label: 'Foco de Chakra', desc: 'Ganha chakra extra quando erra.' },
  { key: 'barreira', label: 'Barreira', desc: 'Começa com um escudo.' },
] as const;

export const MOVES = [
  { key: 'ataque', label: 'Ataque' },
  { key: 'habilidade', label: 'Jutsu' },
  { key: 'ogi', label: 'Ôgi' },
] as const;

export const ROLES = [
  { key: 'dano', label: 'Dano' },
  { key: 'tanque', label: 'Tanque' },
  { key: 'suporte', label: 'Suporte' },
] as const;

export type MoveKey = (typeof MOVES)[number]['key'];

export interface NinjaRow {
  nome?: string;
  elemento?: string;
  vida?: number;
  dano?: number;
  formatos?: Partial<Record<MoveKey, string>>;
  efeitos?: Partial<Record<MoveKey, string[]>>;
  passiva?: string;
  ajusteAutomatico?: boolean;
  /** Texto próprio de cada golpe; vazio = descrição automática. */
  descricoes?: Partial<Record<MoveKey, string>>;
  [extra: string]: unknown;
}

export interface Defaults {
  funcoes: Record<string, { vida: number; dano: number; passiva?: string | null }>;
  formatos: Record<MoveKey, string>;
  efeitoPorElemento: Record<string, { golpe: MoveKey; efeito: string } | null>;
}

export interface BalanceTableJson {
  versaoFormato: number;
  regras?: Record<string, number>;
  elementos?: Record<string, number>;
  efeitos?: Record<string, number>;
  passivas?: Record<string, number>;
  padroes?: Partial<Defaults>;
  ninjas: Record<string, NinjaRow>;
  [extra: string]: unknown;
}

export interface ReportNinja {
  id: string;
  nome: string;
  vitorias: number;
  vida: number;
  dano: number;
  ajusteAutomatico: boolean;
  situacao: 'ok' | 'forte' | 'fraco';
}

export interface BalanceReport {
  geradoEm?: string;
  faixa?: { min: number; max: number };
  ninjas: ReportNinja[];
  mudancas?: Array<{ id: string; nome: string; tipo: 'novo' | 'ajuste'; vida?: number[]; dano?: number[] }>;
}

/** Iguais aos padrões do jogo (BalanceDefaults), usados quando a tabela não traz a seção. */
export const BUILTIN_DEFAULTS: Defaults = {
  funcoes: {
    dano: { vida: 96, dano: 24, passiva: 'olho_certeiro' },
    tanque: { vida: 110, dano: 21, passiva: 'vontade_de_ferro' },
    suporte: { vida: 100, dano: 22, passiva: 'foco_de_chakra' },
  },
  formatos: { ataque: 'unico', habilidade: 'unico', ogi: 'area' },
  efeitoPorElemento: {
    fogo: { golpe: 'habilidade', efeito: 'chamas' },
    agua: { golpe: 'habilidade', efeito: 'lentidao' },
    relampago: { golpe: 'ogi', efeito: 'paralisia' },
    vento: { golpe: 'ogi', efeito: 'suprimido' },
    terra: { golpe: 'ogi', efeito: 'selamento' },
  },
};

export function defaultsOf(table: BalanceTableJson): Defaults {
  const p = table.padroes ?? {};
  return {
    funcoes: { ...BUILTIN_DEFAULTS.funcoes, ...(p.funcoes ?? {}) },
    formatos: { ...BUILTIN_DEFAULTS.formatos, ...(p.formatos ?? {}) },
    efeitoPorElemento: { ...BUILTIN_DEFAULTS.efeitoPorElemento, ...(p.efeitoPorElemento ?? {}) },
  };
}

/** "dps"/"dano" → dano; "tank"/"tanque" → tanque; "support"/"suporte" → suporte (como no jogo). */
export function roleKey(raw?: string | null): string {
  const s = (raw ?? '').trim().toLowerCase();
  if (s.startsWith('tan')) return 'tanque';
  if (s.startsWith('sup')) return 'suporte';
  return 'dano';
}

/** Elemento no formato da tabela, a partir do perfil de combate (como no jogo). */
export function natureKey(raw?: string | null): string | undefined {
  const s = (raw ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  if (s.includes('wind') || s.includes('vento')) return 'vento';
  if (['thunder', 'relampago', 'trovao', 'raio', 'lightning'].some((k) => s.includes(k))) return 'relampago';
  if (s.includes('water') || s.includes('agua')) return 'agua';
  if (['fire', 'fogo', 'chama'].some((k) => s.includes(k))) return 'fogo';
  if (s.includes('earth') || s.includes('terra')) return 'terra';
  return undefined;
}

/** Linha montada pelos padrões (mesma regra do jogo). */
export function rowFromDefaults(d: Defaults, nome: string, elemento: string | undefined, funcao: string): NinjaRow {
  const r = d.funcoes[funcao] ?? d.funcoes.dano;
  const sig = elemento ? d.efeitoPorElemento[elemento] : null;
  const efeitos: NinjaRow['efeitos'] = {};
  if (sig) efeitos[sig.golpe] = [sig.efeito];
  return {
    nome,
    ...(elemento ? { elemento } : {}),
    vida: r.vida,
    dano: r.dano,
    formatos: { ...d.formatos },
    efeitos,
    ...(r.passiva ? { passiva: r.passiva } : {}),
    ajusteAutomatico: true,
  };
}

/** Problemas da linha, com os mesmos limites que o jogo aceita. */
export function rowProblems(row: NinjaRow): string[] {
  const out: string[] = [];
  const int = (v: unknown) => typeof v === 'number' && Number.isInteger(v);
  if (!int(row.vida) || (row.vida as number) < 50 || (row.vida as number) > 300) out.push('Vida precisa ser um número inteiro de 50 a 300.');
  if (!int(row.dano) || (row.dano as number) < 5 || (row.dano as number) > 80) out.push('Dano precisa ser um número inteiro de 5 a 80.');
  for (const m of ['ataque', 'habilidade'] as const) {
    if (row.efeitos?.[m]?.includes('paralisia')) out.push('Paralisia só pode estar no Ôgi.');
  }
  for (const [m, t] of Object.entries(row.descricoes ?? {})) {
    if ((t ?? '').trim().length > 240) out.push(`A descrição do ${m === 'ogi' ? 'Ôgi' : m === 'habilidade' ? 'jutsu' : 'ataque'} passa de 240 letras.`);
  }
  return out;
}

// ── GitHub ────────────────────────────────────────────────────────────

function decodeBase64Utf8(b64: string): string {
  const bin = atob(b64.replace(/\n/g, ''));
  const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
  return new TextDecoder('utf-8').decode(bytes);
}

function encodeBase64Utf8(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

export interface RepoFile<T> {
  data: T;
  sha: string;
  text: string;
}

export async function readRepoJson<T>(path: string, branch: string, token: string): Promise<RepoFile<T> | null> {
  try {
    const resp = await request(
      `/repos/${GAME_REPO}/contents/${path}?ref=${encodeURIComponent(branch)}&t=${Date.now()}`,
      token,
      { cache: 'no-store' }
    );
    const body = (await resp.json()) as { content: string; sha: string };
    const text = decodeBase64Utf8(body.content);
    return { data: JSON.parse(text) as T, sha: body.sha, text };
  } catch (err) {
    if (err instanceof AdminApiError && err.status === 404) return null;
    throw err;
  }
}

export function tableToText(table: BalanceTableJson): string {
  return JSON.stringify(table, null, 2) + '\n';
}

/** Grava o arquivo. [sha] = versão lida; se a tabela mudou desde então, o GitHub recusa (409). */
export async function writeRepoText(
  path: string,
  branch: string,
  text: string,
  sha: string | undefined,
  message: string,
  token: string
): Promise<string> {
  try {
    const resp = await request(`/repos/${GAME_REPO}/contents/${path}`, token, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message, content: encodeBase64Utf8(text), branch, ...(sha ? { sha } : {}) }),
    });
    const body = (await resp.json()) as { content: { sha: string } };
    return body.content.sha;
  } catch (err) {
    if (err instanceof AdminApiError && (err.status === 409 || err.status === 422)) {
      throw new AdminApiError(
        'A tabela mudou no GitHub desde que você abriu (talvez pelo ajuste automático). Toque em Atualizar e refaça a mudança.',
        err.status
      );
    }
    throw err;
  }
}

export interface AutoRun {
  status: string;
  conclusion: string | null;
  url: string;
  createdAt: string;
}

/** Última execução do "Equilíbrio automático" (ela sempre trabalha na dev, venha da dev ou do agendamento). */
export async function latestAutoRun(token: string): Promise<AutoRun | null> {
  const resp = await request(`/repos/${GAME_REPO}/actions/runs?per_page=20&t=${Date.now()}`, token, {
    cache: 'no-store',
  });
  const body = (await resp.json()) as {
    workflow_runs: Array<{ name: string; status: string; conclusion: string | null; html_url: string; created_at: string }>;
  };
  const run = body.workflow_runs.find((r) => r.name === AUTO_WORKFLOW_NAME);
  return run ? { status: run.status, conclusion: run.conclusion, url: run.html_url, createdAt: run.created_at } : null;
}

// ── simulação sem salvar ──────────────────────────────────────────────

export const SIMULATION_BRANCH = 'simulacoes';
const SIMULATION_WORKFLOW = 'simular.yml';

export interface SimulationResult extends Partial<BalanceReport> {
  erros?: string[];
}

export interface SimulationRun {
  status: string;
  conclusion: string | null;
  url: string;
}

/** Pede ao GitHub para simular a tabela em rascunho (workflow da dev). Devolve o identificador do pedido. */
export async function startSimulation(token: string, draft: BalanceTableJson): Promise<string> {
  const pedido = `${Date.now()}-${Math.random().toString(36).slice(2, 8).padEnd(6, '0')}`;
  await request(`/repos/${GAME_REPO}/actions/workflows/${SIMULATION_WORKFLOW}/dispatches`, token, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ref: 'dev', inputs: { pedido, tabela: encodeBase64Utf8(JSON.stringify(draft)) } }),
  });
  return pedido;
}

/** Resultado do pedido, ou null enquanto ainda não terminou. */
export async function readSimulation(token: string, pedido: string): Promise<SimulationResult | null> {
  const file = await readRepoJson<SimulationResult>(`resultados/${pedido}.json`, SIMULATION_BRANCH, token);
  return file?.data ?? null;
}

/** Execução do pedido (para mostrar falha e o link do registro). */
export async function findSimulationRun(token: string, pedido: string): Promise<SimulationRun | null> {
  const resp = await request(`/repos/${GAME_REPO}/actions/runs?event=workflow_dispatch&per_page=20&t=${Date.now()}`, token, {
    cache: 'no-store',
  });
  const body = (await resp.json()) as {
    workflow_runs: Array<{ name: string; display_title: string; status: string; conclusion: string | null; html_url: string }>;
  };
  const run = body.workflow_runs.find((r) => r.display_title === `Simulação ${pedido}`);
  return run ? { status: run.status, conclusion: run.conclusion, url: run.html_url } : null;
}

// ── descrição automática dos golpes (mesma regra do jogo: MoveDescriptions) ──

const STATUS_TURN_KEYS: Record<string, [string, number]> = {
  paralisia: ['paralisiaTurnos', 1],
  selamento: ['selamentoTurnos', 1],
  lentidao: ['lentidaoTurnos', 2],
  chamas: ['chamasTurnos', 2],
  veneno: ['venenoTurnos', 3],
  suprimido: ['suprimidoTurnos', 2],
};

function multText(v: number): string {
  return v.toFixed(2).replace(/0+$/, '').replace(/\.$/, '').replace('.', ',');
}

/** Texto que o jogo mostra quando o golpe não tem descrição própria. */
export function autoMoveDescription(table: BalanceTableJson, move: MoveKey, row: NinjaRow): string {
  const shape = row.formatos?.[move] ?? 'unico';
  const parts: string[] = [
    shape === 'linha'
      ? 'Tiro que atravessa: acerta em cheio o primeiro inimigo e de raspão quem estiver no caminho.'
      : shape === 'area'
      ? 'Explosão grande: acerta em cheio o alvo e de raspão quem estiver perto.'
      : 'Tiro normal.',
  ];
  if (move === 'habilidade') parts.push(`Dano ×${multText(table.regras?.multHabilidade ?? 1.38)}.`);
  else if (move === 'ogi') parts.push(`Golpe supremo: dano ×${multText(table.regras?.multOgi ?? 2.05)}.`);
  else parts.push('Dano normal; acertar enche mais chakra.');
  const effects = (row.efeitos?.[move] ?? []).map((k) => {
    const [key, def] = STATUS_TURN_KEYS[k] ?? ['', 1];
    const n = (key && table.efeitos?.[key]) || def;
    const label = STATUSES.find((s) => s.key === k)?.label ?? k;
    return `${label} (${n === 1 ? '1 turno' : `${n} turnos`})`;
  });
  if (effects.length) {
    parts.push(
      `Aplica ${effects.length === 1 ? effects[0] : `${effects.slice(0, -1).join(', ')} e ${effects[effects.length - 1]}`}.`
    );
  }
  return parts.join(' ');
}
