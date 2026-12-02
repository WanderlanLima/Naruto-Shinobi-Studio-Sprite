import publisherSource from '../../termux/publicar_ninjas.py?raw';

/** Pasta onde o navegador do Android salva os ZIPs baixados (acessível pelo Termux após `termux-setup-storage`). */
const TERMUX_DOWNLOADS_DIR = '~/storage/downloads';
const TERMUX_SCRIPT_PATH = '~/publicar_ninjas.py';
const TERMUX_TOKEN_PATH = '~/.config/shinobi/github_token';

/** Codifica texto UTF-8 em base64 sem depender de `btoa` com caracteres fora do latim-1. */
function toBase64Utf8(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(binary);
}

/** Protege um valor para uso entre aspas simples no shell. */
function shellSingleQuote(value: string): string {
  return `'${value.replace(/'/g, `'\\''`)}'`;
}

/** Nome do ZIP completo que o Studio gera para o ninja (igual ao usado em completeCharacterExporter). */
export function termuxZipFilename(ninjaId: string): string {
  const safe = ninjaId.replace(/[^A-Za-z0-9_.-]+/g, '_').replace(/^_+|_+$/g, '') || 'ninja';
  return `${safe}_completo.zip`;
}

export interface TermuxReleaseCommandInput {
  ninjaId: string;
  /** Chave do GitHub digitada no Studio. Vazia = usa o token já salvo no Termux. */
  token: string;
  /** Release de destino. Padrão: dev (só o app Shinobi DEV recebe). */
  destino?: 'dev' | 'producao';
}

/**
 * Gera o bloco único para colar no Termux: grava o token (se informado),
 * grava o script de publicação e envia o ZIP do ninja ao release do jogo.
 */
export function buildTermuxReleaseCommand({
  ninjaId,
  token,
  destino = 'dev',
}: TermuxReleaseCommandInput): string {
  const zipPath = `${TERMUX_DOWNLOADS_DIR}/${termuxZipFilename(ninjaId)}`;
  const lines: string[] = [];

  const key = token.trim();
  if (key) {
    lines.push(
      `mkdir -p ~/.config/shinobi && printf '%s\\n' ${shellSingleQuote(key)} > ${TERMUX_TOKEN_PATH} && chmod 600 ${TERMUX_TOKEN_PATH}`,
    );
  }
  lines.push(`echo '${toBase64Utf8(publisherSource)}' | base64 -d > ${TERMUX_SCRIPT_PATH}`);
  // sem aspas: o ~ precisa ser expandido pelo shell (o nome do zip só tem caracteres seguros)
  // Produção: o script ainda pede para digitar "sim" no Termux antes de enviar.
  lines.push(`python3 ${TERMUX_SCRIPT_PATH} --destino ${destino} ${zipPath}`);

  return lines.join('\n');
}
