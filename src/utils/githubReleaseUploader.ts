import { parseGitHubRepoSlug } from './githubGitDataUploader';

/**
 * Publica pacotes completos de ninjas em um GitHub Release.
 *
 * Cada ninja vai como `<id>_v<versão>.zip` e o catálogo fica em `manifest.json`, no mesmo release.
 * O app do jogo lê esse manifesto e baixa só o que está novo ou atualizado.
 *
 * Ordem segura: sobe o zip novo → troca o manifesto → remove o zip antigo.
 * Assim o jogo nunca lê um manifesto que aponta para um arquivo que ainda não existe.
 */

const API_BASE = 'https://api.github.com';
const RELEASE_ASSET_RELAY = '/api/github-release-asset';
const API_VERSION = '2022-11-28';

/** Release de produção: lido pelo app principal do jogo. */
export const NINJA_RELEASE_PROD_TAG = 'ninjas';
/** Release de testes: lido só pelo app Shinobi DEV (que também usa produção para o que faltar). */
export const NINJA_RELEASE_DEV_TAG = 'ninjas-dev';
/** Publicar vai para o canal de testes, a menos que produção seja escolhida de propósito. */
export const NINJA_RELEASE_DEFAULT_TAG = NINJA_RELEASE_DEV_TAG;
export const NINJA_MANIFEST_FILE = 'manifest.json';

export interface NinjaReleaseTarget {
  /** Repositório no formato dono/nome (ou URL do GitHub). */
  repo: string;
  /** Tag do release que guarda o catálogo. */
  tag: string;
  token: string;
}

export interface NinjaManifestEntry {
  id: string;
  name: string;
  file: string;
  version: number;
  size: number;
  sha256: string;
  updatedAt: string;
  /** Elemento do ninja (do perfil de combate), para o equilíbrio automático. */
  nature?: string;
  /** Função do ninja (dps, tank, support), para o equilíbrio automático. */
  role?: string;
}

export interface NinjaManifest {
  schemaVersion: 1;
  generatedAt: string;
  ninjas: NinjaManifestEntry[];
}

export interface PublishNinjaParams {
  target: NinjaReleaseTarget;
  ninjaId: string;
  ninjaName: string;
  zipBlob: Blob;
  nature?: string;
  role?: string;
  onProgress?: (message: string) => void;
  signal?: AbortSignal;
}

export interface PublishNinjaResult {
  releaseUrl: string;
  manifestUrl: string;
  entry: NinjaManifestEntry;
}

interface GitHubRelease {
  id: number;
  html_url: string;
}

interface GitHubReleaseAsset {
  id: number;
  name: string;
  size: number;
  url: string;
  browser_download_url: string;
}

class ReleaseApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.name = 'ReleaseApiError';
    this.status = status;
  }
}

async function githubRequest(
  url: string,
  token: string,
  init: {
    method?: string;
    body?: BodyInit | null;
    headers?: Record<string, string>;
    signal?: AbortSignal;
  } = {}
): Promise<Response> {
  const resp = await fetch(url, {
    method: init.method || 'GET',
    headers: {
      Accept: 'application/vnd.github+json',
      Authorization: `Bearer ${token}`,
      'X-GitHub-Api-Version': API_VERSION,
      ...(init.headers || {}),
    },
    body: init.body ?? null,
    signal: init.signal,
  });

  if (!resp.ok) {
    let message = `HTTP ${resp.status}`;
    try {
      const data = (await resp.json()) as { message?: string };
      if (data?.message) message = `${data.message} (HTTP ${resp.status})`;
    } catch {
      // corpo sem JSON: mantém a mensagem genérica
    }
    throw new ReleaseApiError(resp.status, message);
  }
  return resp;
}

function splitRepo(repo: string): { owner: string; name: string } {
  const parsed = parseGitHubRepoSlug(repo);
  if (!parsed) throw new Error('Repositório inválido. Use o formato dono/nome.');
  return { owner: parsed.owner, name: parsed.repo };
}

async function getOrCreateRelease(
  owner: string,
  name: string,
  tag: string,
  token: string,
  signal?: AbortSignal
): Promise<GitHubRelease> {
  try {
    const resp = await githubRequest(
      `${API_BASE}/repos/${owner}/${name}/releases/tags/${encodeURIComponent(tag)}`,
      token,
      { signal }
    );
    return (await resp.json()) as GitHubRelease;
  } catch (err) {
    if (!(err instanceof ReleaseApiError) || err.status !== 404) throw err;
  }

  const isProd = tag === NINJA_RELEASE_PROD_TAG;
  const resp = await githubRequest(`${API_BASE}/repos/${owner}/${name}/releases`, token, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      tag_name: tag,
      name: isProd ? 'Ninjas do jogo' : 'Ninjas do jogo (DEV)',
      body: isProd
        ? 'Catálogo de ninjas publicado pelo Studio. Os arquivos são baixados automaticamente pelo jogo.'
        : 'Ninjas em teste. Lido só pelo app Shinobi DEV; o app principal não usa este release.',
      draft: false,
      // Pré-release nunca vira "latest": o atualizador do app principal não a enxerga.
      prerelease: !isProd,
      make_latest: 'false',
    }),
    signal,
  });
  return (await resp.json()) as GitHubRelease;
}

/** Versão do ninja no release de produção (0 se não houver release, catálogo ou ninja). */
async function readProdVersion(
  owner: string,
  name: string,
  ninjaId: string,
  token: string,
  signal?: AbortSignal
): Promise<number> {
  let release: GitHubRelease;
  try {
    const resp = await githubRequest(
      `${API_BASE}/repos/${owner}/${name}/releases/tags/${NINJA_RELEASE_PROD_TAG}`,
      token,
      { signal }
    );
    release = (await resp.json()) as GitHubRelease;
  } catch (err) {
    if (err instanceof ReleaseApiError && err.status === 404) return 0;
    throw err;
  }
  const assets = await listAssets(owner, name, release.id, token, signal);
  const manifest = await readManifest(assets, token, signal);
  return manifest.ninjas.find((n) => n.id === ninjaId)?.version ?? 0;
}

async function listAssets(
  owner: string,
  name: string,
  releaseId: number,
  token: string,
  signal?: AbortSignal
): Promise<GitHubReleaseAsset[]> {
  const resp = await githubRequest(
    `${API_BASE}/repos/${owner}/${name}/releases/${releaseId}/assets?per_page=100`,
    token,
    { signal }
  );
  return (await resp.json()) as GitHubReleaseAsset[];
}

async function readManifest(
  assets: GitHubReleaseAsset[],
  token: string,
  signal?: AbortSignal
): Promise<NinjaManifest> {
  const current = assets.find((a) => a.name === NINJA_MANIFEST_FILE);
  if (!current) {
    return { schemaVersion: 1, generatedAt: '', ninjas: [] };
  }
  // Se o catálogo existe mas não pode ser lido, não seguimos: sobrescrevê-lo apagaria os outros ninjas.
  const resp = await githubRequest(current.url, token, {
    headers: { Accept: 'application/octet-stream' },
    signal,
  });
  const data = (await resp.json()) as Partial<NinjaManifest>;
  return {
    schemaVersion: 1,
    generatedAt: data.generatedAt ?? '',
    ninjas: Array.isArray(data.ninjas) ? data.ninjas : [],
  };
}

async function deleteAssetNamed(
  owner: string,
  name: string,
  assets: GitHubReleaseAsset[],
  assetName: string,
  token: string,
  signal?: AbortSignal
): Promise<void> {
  const asset = assets.find((a) => a.name === assetName);
  if (!asset) return;
  await githubRequest(`${API_BASE}/repos/${owner}/${name}/releases/assets/${asset.id}`, token, {
    method: 'DELETE',
    signal,
  });
}

async function uploadAsset(
  owner: string,
  name: string,
  releaseId: number,
  assetName: string,
  body: Blob,
  contentType: string,
  token: string,
  signal?: AbortSignal
): Promise<GitHubReleaseAsset> {
  // uploads.github.com não aceita chamadas do navegador (sem CORS), então o envio passa pelo
  // relay do servidor do Studio (/api/github-release-asset), que repassa ao GitHub.
  const url =
    `${RELEASE_ASSET_RELAY}?owner=${encodeURIComponent(owner)}` +
    `&repo=${encodeURIComponent(name)}&releaseId=${releaseId}` +
    `&name=${encodeURIComponent(assetName)}`;
  let resp: Response;
  try {
    resp = await githubRequest(url, token, {
      method: 'POST',
      headers: { 'Content-Type': contentType },
      body,
      signal,
    });
  } catch (err) {
    if (err instanceof ReleaseApiError && err.status === 404) {
      throw new Error(
        'O envio precisa do servidor do Studio (npm run dev). A versão do GitHub Pages não consegue enviar ao release.'
      );
    }
    throw err;
  }
  return (await resp.json()) as GitHubReleaseAsset;
}

async function sha256Hex(blob: Blob): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', await blob.arrayBuffer());
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function safeNinjaId(id: string): string {
  return id.replace(/[^A-Za-z0-9_-]/g, '_');
}

function formatMb(bytes: number): string {
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export async function publishNinjaToRelease(
  params: PublishNinjaParams
): Promise<PublishNinjaResult> {
  const { target, ninjaId, ninjaName, zipBlob, nature, role, onProgress, signal } = params;
  const token = target.token.trim();
  if (!token) throw new Error('Informe um token do GitHub com permissão de escrita no repositório.');
  const tag = target.tag.trim() || NINJA_RELEASE_DEFAULT_TAG;
  const { owner, name } = splitRepo(target.repo);

  onProgress?.('Conectando ao release...');
  const release = await getOrCreateRelease(owner, name, tag, token, signal);
  const assets = await listAssets(owner, name, release.id, token, signal);

  onProgress?.('Lendo catálogo atual...');
  const manifest = await readManifest(assets, token, signal);
  const previous = manifest.ninjas.find((n) => n.id === ninjaId);
  // Fora de produção, a versão continua a partir da de produção, para nunca "voltar" ao promover.
  const prodVersion =
    tag === NINJA_RELEASE_PROD_TAG
      ? 0
      : await readProdVersion(owner, name, ninjaId, token, signal);
  const version = Math.max(previous?.version ?? 0, prodVersion) + 1;

  onProgress?.('Calculando SHA-256...');
  const sha256 = await sha256Hex(zipBlob);

  const file = `${safeNinjaId(ninjaId)}_v${version}.zip`;
  onProgress?.(`Enviando ${file} (${formatMb(zipBlob.size)})...`);
  await uploadAsset(owner, name, release.id, file, zipBlob, 'application/zip', token, signal);

  const entry: NinjaManifestEntry = {
    id: ninjaId,
    name: ninjaName,
    file,
    version,
    size: zipBlob.size,
    sha256,
    updatedAt: new Date().toISOString(),
    ...(nature ? { nature } : {}),
    ...(role ? { role } : {}),
  };
  const nextManifest: NinjaManifest = {
    schemaVersion: 1,
    generatedAt: new Date().toISOString(),
    ninjas: [...manifest.ninjas.filter((n) => n.id !== ninjaId), entry],
  };

  onProgress?.('Atualizando catálogo...');
  await deleteAssetNamed(owner, name, assets, NINJA_MANIFEST_FILE, token, signal);
  await uploadAsset(
    owner,
    name,
    release.id,
    NINJA_MANIFEST_FILE,
    new Blob([JSON.stringify(nextManifest, null, 2)], { type: 'application/json' }),
    'application/json',
    token,
    signal
  );

  if (previous && previous.file !== file) {
    onProgress?.('Removendo versão anterior...');
    await deleteAssetNamed(owner, name, assets, previous.file, token, signal);
  }

  return {
    releaseUrl: release.html_url,
    manifestUrl: `https://github.com/${owner}/${name}/releases/download/${encodeURIComponent(tag)}/${NINJA_MANIFEST_FILE}`,
    entry,
  };
}
