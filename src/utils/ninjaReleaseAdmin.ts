import {
  NINJA_RELEASE_DEV_TAG,
  NINJA_RELEASE_PROD_TAG,
} from './githubReleaseUploader';

/**
 * Leitura e gestão dos ninjas publicados nos releases do jogo, para a aba Release.
 *
 * Ler usa só a lista de arquivos do release, pela API do GitHub: o conteúdo dos arquivos
 * (inclusive o manifest.json) é servido por outro endereço que não libera o navegador (CORS),
 * então versão, tamanho e data saem do nome e dos dados de cada pacote `<id>_v<versão>.zip`.
 * O nome de exibição vem do catálogo do Studio (ou de nomes já vistos neste aparelho).
 * Promover e remover
 * mexem em arquivos grandes do release, que o navegador não consegue enviar, então o Studio
 * dispara o workflow "Gerenciar ninjas" do repositório do jogo, que faz o trabalho nos
 * servidores do GitHub, e acompanha a execução até terminar.
 */

export const GAME_REPO = 'WanderlanLima/Shinobi';
const API = 'https://api.github.com';
const WORKFLOW_FILE = 'ninjas.yml';
const WORKFLOW_REF = 'main';
const TOKEN_STORAGE_KEY = 'shinobi_release_admin_token_v1';
const NAMES_STORAGE_KEY = 'shinobi_release_admin_names_v1';
const PACKAGE_RE = /^(.+)_v(\d+)\.zip$/;

export type ReleaseChannelKey = 'dev' | 'producao';

export interface PublishedNinja {
  id: string;
  name: string;
  file: string;
  version: number;
  size: number;
  updatedAt: string;
  thumbUrl: string | null;
}

export interface ChannelState {
  /** false = o release ainda não existe (nenhum ninja foi publicado nesse canal). */
  exists: boolean;
  ninjas: PublishedNinja[];
}

export interface CatalogRow {
  id: string;
  name: string;
  thumbUrl: string | null;
  dev: PublishedNinja | null;
  prod: PublishedNinja | null;
}

export interface AdminJob {
  pedido: string;
  acao: 'promover' | 'remover';
  ninjaId: string;
  ninjaName: string;
  canal: ReleaseChannelKey;
  startedAt: number;
  status: 'enviando' | 'na_fila' | 'rodando' | 'ok' | 'falhou';
  url?: string;
  message?: string;
}

interface GitHubAsset {
  name: string;
  size: number;
  updated_at: string;
  browser_download_url: string;
}

interface GitHubRelease {
  assets: GitHubAsset[];
}

interface GitHubRun {
  name: string;
  status: string;
  conclusion: string | null;
  html_url: string;
}

export class AdminApiError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

// ── token ─────────────────────────────────────────────────────────────

export function loadSavedToken(): string {
  try {
    return localStorage.getItem(TOKEN_STORAGE_KEY) ?? '';
  } catch {
    return '';
  }
}

export function saveToken(token: string): void {
  try {
    localStorage.setItem(TOKEN_STORAGE_KEY, token);
  } catch {
    // armazenamento indisponível: o token vale só nesta sessão
  }
}

export function forgetToken(): void {
  try {
    localStorage.removeItem(TOKEN_STORAGE_KEY);
  } catch {
    // nada a fazer
  }
}

// ── chamadas ──────────────────────────────────────────────────────────

export async function request(path: string, token: string, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers);
  if (!headers.has('Accept')) headers.set('Accept', 'application/vnd.github+json');
  headers.set('X-GitHub-Api-Version', '2022-11-28');
  if (token) headers.set('Authorization', `Bearer ${token}`);
  let resp: Response;
  try {
    resp = await fetch(path.startsWith('http') ? path : `${API}${path}`, { ...init, headers });
  } catch {
    throw new AdminApiError('Sem conexão com o GitHub.', 0);
  }
  if (!resp.ok) {
    let detail = '';
    try {
      detail = ((await resp.json()) as { message?: string }).message ?? '';
    } catch {
      // corpo vazio
    }
    throw new AdminApiError(explain(resp.status, detail), resp.status);
  }
  return resp;
}

function explain(status: number, detail: string): string {
  if (status === 401) return 'Token inválido ou expirado. Gere outro no GitHub.';
  if (status === 403 && /rate limit/i.test(detail)) {
    return 'Limite de consultas do GitHub atingido. Informe o token ou aguarde alguns minutos.';
  }
  if (status === 403) {
    return 'O token não tem permissão para isso. Ele precisa de acesso ao repositório Shinobi com "Contents" e "Actions" em leitura e escrita.';
  }
  return detail ? `GitHub: ${detail} (HTTP ${status})` : `GitHub respondeu HTTP ${status}.`;
}

async function fetchChannel(tag: string, token: string): Promise<ChannelState> {
  let release: GitHubRelease;
  try {
    const resp = await request(`/repos/${GAME_REPO}/releases/tags/${tag}`, token, {
      cache: 'no-store',
    });
    release = (await resp.json()) as GitHubRelease;
  } catch (err) {
    if (err instanceof AdminApiError && err.status === 404) return { exists: false, ninjas: [] };
    throw err;
  }
  const byName = new Map(release.assets.map((a) => [a.name, a]));
  const latest = new Map<string, PublishedNinja>();
  for (const asset of release.assets) {
    const match = PACKAGE_RE.exec(asset.name);
    if (!match) continue;
    const [, id, versionText] = match;
    const version = Number(versionText);
    // Sobra de um envio interrompido: fica a versão mais alta.
    if ((latest.get(id)?.version ?? -1) >= version) continue;
    const thumb = byName.get(`${id}_v${version}_miniatura.png`);
    latest.set(id, {
      id,
      name: id,
      file: asset.name,
      version,
      size: asset.size,
      updatedAt: asset.updated_at,
      thumbUrl: thumb?.browser_download_url ?? null,
    });
  }
  return { exists: true, ninjas: [...latest.values()] };
}

function loadKnownNames(): Record<string, string> {
  try {
    return JSON.parse(localStorage.getItem(NAMES_STORAGE_KEY) || '{}') as Record<string, string>;
  } catch {
    return {};
  }
}

function saveKnownNames(names: Record<string, string>): void {
  try {
    localStorage.setItem(NAMES_STORAGE_KEY, JSON.stringify(names));
  } catch {
    // sem persistência: os nomes valem só nesta sessão
  }
}

/** Lê os dois canais e junta por ninja, em ordem alfabética. */
export async function loadCatalog(
  token: string,
  catalogNames: Record<string, string> = {}
): Promise<{
  rows: CatalogRow[];
  devExists: boolean;
  prodExists: boolean;
}> {
  const [dev, prod] = await Promise.all([
    fetchChannel(NINJA_RELEASE_DEV_TAG, token),
    fetchChannel(NINJA_RELEASE_PROD_TAG, token),
  ]);
  const names = { ...loadKnownNames(), ...catalogNames };
  if (Object.keys(catalogNames).length) saveKnownNames(names);
  for (const n of [...dev.ninjas, ...prod.ninjas]) n.name = names[n.id] || n.id;
  const rows = new Map<string, CatalogRow>();
  const row = (n: PublishedNinja) => {
    const existing = rows.get(n.id);
    if (existing) return existing;
    const created: CatalogRow = { id: n.id, name: n.name, thumbUrl: n.thumbUrl, dev: null, prod: null };
    rows.set(n.id, created);
    return created;
  };
  for (const n of prod.ninjas) row(n).prod = n;
  for (const n of dev.ninjas) {
    const r = row(n);
    r.dev = n;
    // a miniatura de teste é a mais recente
    r.thumbUrl = n.thumbUrl ?? r.thumbUrl;
  }
  return {
    rows: [...rows.values()].sort((a, b) => a.name.localeCompare(b.name, 'pt-BR')),
    devExists: dev.exists,
    prodExists: prod.exists,
  };
}

/** Confere se o token funciona e alcança o repositório do jogo. */
export async function verifyToken(token: string): Promise<void> {
  const resp = await request(`/repos/${GAME_REPO}`, token);
  const repo = (await resp.json()) as { permissions?: { push?: boolean } };
  if (repo.permissions && !repo.permissions.push) {
    throw new AdminApiError('Este token só tem leitura. Ele precisa de escrita em "Contents" e "Actions".', 403);
  }
}

// ── workflow ──────────────────────────────────────────────────────────

function newPedido(): string {
  return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

export async function startJob(
  token: string,
  acao: AdminJob['acao'],
  ninja: { id: string; name: string },
  canal: ReleaseChannelKey
): Promise<AdminJob> {
  const pedido = newPedido();
  try {
    await request(`/repos/${GAME_REPO}/actions/workflows/${WORKFLOW_FILE}/dispatches`, token, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ref: WORKFLOW_REF,
        inputs: { acao, ninja_id: ninja.id, canal, pedido },
      }),
    });
  } catch (err) {
    if (err instanceof AdminApiError && err.status === 404) {
      throw new AdminApiError(
        'O workflow "Gerenciar ninjas" não foi encontrado na branch main do jogo.',
        404
      );
    }
    throw err;
  }
  return {
    pedido,
    acao,
    ninjaId: ninja.id,
    ninjaName: ninja.name,
    canal,
    startedAt: Date.now(),
    status: 'enviando',
  };
}

/** Atualiza a situação dos pedidos em andamento a partir das execuções recentes do workflow. */
export async function refreshJobs(token: string, jobs: AdminJob[]): Promise<AdminJob[]> {
  const pending = jobs.filter((j) => j.status !== 'ok' && j.status !== 'falhou');
  if (!pending.length) return jobs;
  const resp = await request(
    `/repos/${GAME_REPO}/actions/workflows/${WORKFLOW_FILE}/runs?event=workflow_dispatch&per_page=20`,
    token,
    { cache: 'no-store' }
  );
  const runs = ((await resp.json()) as { workflow_runs?: GitHubRun[] }).workflow_runs ?? [];
  return jobs.map((job) => {
    if (job.status === 'ok' || job.status === 'falhou') return job;
    const run = runs.find((r) => r.name.includes(`[${job.pedido}]`));
    if (!run) {
      // o GitHub leva alguns segundos para listar a execução nova
      return Date.now() - job.startedAt > 3 * 60 * 1000
        ? { ...job, status: 'falhou', message: 'O GitHub não iniciou a execução.' }
        : job;
    }
    if (run.status !== 'completed') {
      return { ...job, status: run.status === 'in_progress' ? 'rodando' : 'na_fila', url: run.html_url };
    }
    return run.conclusion === 'success'
      ? { ...job, status: 'ok', url: run.html_url }
      : {
          ...job,
          status: 'falhou',
          url: run.html_url,
          message: 'A execução falhou. Abra o registro no GitHub para ver o motivo.',
        };
  });
}

export function formatMb(bytes: number): string {
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function formatDate(iso: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
}
