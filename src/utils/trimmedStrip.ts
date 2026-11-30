import type { GameEngineAnchorMetrics } from './gameEngineExportMeta';

/**
 * Sheets de animação em escala fixa (1 px por unidade do Spine) e recortados por frame.
 *
 * Antes, cada animação era ajustada ao tamanho da célula. Animações com efeitos grandes
 * (poeira, ondas, charge) ficavam com a célula enorme e o ninja era reduzido dentro dela.
 * Agora todas as animações usam a mesma escala; quando a célula passa do limite, a escala
 * cai uniformemente para a animação inteira. Cada frame é recortado pela área opaca e
 * empacotado em páginas menores, por isso o peso do sheet não depende dos efeitos.
 */

/** Maior lado de uma célula renderizada antes de reduzir a escala. */
export const STRIP_CELL_MAX_SIDE = 4096;
/** Lado máximo de uma página do sheet (cabe no limite de textura dos aparelhos). */
export const STRIP_PAGE_MAX_SIDE = 2048;
/** Espaço entre recortes, para o filtro de amostragem não puxar cor da vizinha. */
const PACK_PAD = 2;

export interface FixedCellSpec {
  cellW: number;
  cellH: number;
  /** Pixels de canvas por unidade do Spine. 1 quando a célula cabe no limite. */
  scale: number;
}

/** Célula com folga de 16% em volta da área da animação, na escala fixa. */
export function computeFixedCellSpec(
  bounds: { width: number; height: number },
  maxSide = STRIP_CELL_MAX_SIDE
): FixedCellSpec {
  let cellW = Math.max(160, Math.ceil(bounds.width * 1.16));
  let cellH = Math.max(160, Math.ceil(bounds.height * 1.16));
  let scale = 1;
  const side = Math.max(cellW, cellH);
  if (side > maxSide) {
    scale = maxSide / side;
    cellW = Math.max(64, Math.floor(cellW * scale));
    cellH = Math.max(64, Math.floor(cellH * scale));
  }
  return { cellW, cellH, scale };
}

/** Âncora dos pés para uma célula com escala fixa (mesma convenção do jogo). */
export function computeFixedAnchorMetrics(
  bounds: { centerX: number; centerY: number },
  cellW: number,
  cellH: number,
  scale: number
): GameEngineAnchorMetrics {
  const pivotPxX = cellW / 2 - bounds.centerX * scale;
  const pivotPxY = cellH / 2 + bounds.centerY * scale;
  const anchorY = pivotPxY / cellH;
  return {
    anchorX: Number((pivotPxX / cellW).toFixed(5)),
    anchorY: Number(anchorY.toFixed(5)),
    anchorYBottom: Number((1 - anchorY).toFixed(5)),
    pivotPxX: Number(pivotPxX.toFixed(2)),
    pivotPxY: Number(pivotPxY.toFixed(2)),
    worldToPixelScale: Number(scale.toFixed(5)),
  };
}

export interface TrimmedFrame {
  filename: string;
  canvas: HTMLCanvasElement;
  /** Posição do recorte dentro da célula original. */
  sx: number;
  sy: number;
  sw: number;
  sh: number;
}

export interface TrimmedPage {
  image: string;
  width: number;
  height: number;
  blob: Blob;
}

export interface TrimmedSheet {
  pages: TrimmedPage[];
  frames: Array<{
    filename: string;
    page: number;
    x: number;
    y: number;
    w: number;
    h: number;
    sx: number;
    sy: number;
    sw: number;
    sh: number;
  }>;
}

/** Coleta os frames de uma animação: recorta, empacota e codifica as páginas. */
export function createTrimmedStrip(safeAnim: string, cellW: number, cellH: number) {
  const frames: TrimmedFrame[] = [];

  return {
    /** Lê o canvas da célula, recorta pela área opaca e guarda uma cópia. */
    addFrame(source: HTMLCanvasElement) {
      const index = frames.length;
      const filename = `${safeAnim}_${String(index).padStart(3, '0')}.png`;
      const ctx = source.getContext('2d', { willReadFrequently: true });
      let sx = 0;
      let sy = 0;
      let sw = 1;
      let sh = 1;
      if (ctx) {
        const { data } = ctx.getImageData(0, 0, cellW, cellH);
        let minX = cellW;
        let minY = cellH;
        let maxX = -1;
        let maxY = -1;
        for (let y = 0; y < cellH; y++) {
          const row = y * cellW * 4 + 3;
          for (let x = 0; x < cellW; x++) {
            if (data[row + x * 4] > 0) {
              if (x < minX) minX = x;
              if (x > maxX) maxX = x;
              if (y < minY) minY = y;
              maxY = y;
            }
          }
        }
        if (maxX >= 0) {
          // uma folga de 1 px evita serrilhado na borda ao desenhar em escala
          sx = Math.max(0, minX - 1);
          sy = Math.max(0, minY - 1);
          sw = Math.min(cellW, maxX + 2) - sx;
          sh = Math.min(cellH, maxY + 2) - sy;
        }
      }
      const canvas = document.createElement('canvas');
      canvas.width = sw;
      canvas.height = sh;
      const cctx = canvas.getContext('2d');
      if (cctx) cctx.drawImage(source, sx, sy, sw, sh, 0, 0, sw, sh);
      frames.push({ filename, canvas, sx, sy, sw, sh });
    },

    /** Empacota os recortes em páginas e codifica cada uma como PNG. */
    async finish(encode: (canvas: HTMLCanvasElement) => Promise<Blob | null>): Promise<TrimmedSheet> {
      const biggest = frames.reduce((m, f) => Math.max(m, f.sw, f.sh), 1);
      const pageSide = Math.max(STRIP_PAGE_MAX_SIDE, biggest + PACK_PAD * 2);

      // prateleiras: ordena pela altura para desperdiçar pouco espaço
      const order = frames
        .map((f, i) => ({ f, i }))
        .sort((a, b) => b.f.sh - a.f.sh || a.i - b.i);

      const placements = new Array<{ page: number; x: number; y: number }>(frames.length);
      const pageHeights: number[] = [];
      let page = 0;
      let cursorX = PACK_PAD;
      let shelfY = PACK_PAD;
      let shelfH = 0;
      pageHeights[0] = 0;
      for (const { f, i } of order) {
        if (cursorX + f.sw + PACK_PAD > pageSide) {
          shelfY += shelfH + PACK_PAD;
          cursorX = PACK_PAD;
          shelfH = 0;
        }
        if (shelfY + f.sh + PACK_PAD > pageSide) {
          pageHeights[page] = shelfY + shelfH + PACK_PAD;
          page += 1;
          pageHeights[page] = 0;
          shelfY = PACK_PAD;
          cursorX = PACK_PAD;
          shelfH = 0;
        }
        placements[i] = { page, x: cursorX, y: shelfY };
        cursorX += f.sw + PACK_PAD;
        shelfH = Math.max(shelfH, f.sh);
      }
      pageHeights[page] = shelfY + shelfH + PACK_PAD;

      const pages: TrimmedPage[] = [];
      for (let p = 0; p < pageHeights.length; p++) {
        const width = pageSide;
        const height = Math.max(1, pageHeights[p]);
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.clearRect(0, 0, width, height);
          frames.forEach((f, i) => {
            if (placements[i].page !== p) return;
            ctx.drawImage(f.canvas, placements[i].x, placements[i].y);
          });
        }
        const blob = await encode(canvas);
        if (!blob) throw new Error(`Falha ao codificar a página ${p} de ${safeAnim}`);
        const image = pageHeights.length > 1 ? `${safeAnim}_spritesheet_p${p}.png` : `${safeAnim}_spritesheet.png`;
        pages.push({ image, width, height, blob });
      }

      return {
        pages,
        frames: frames.map((f, i) => ({
          filename: f.filename,
          page: placements[i].page,
          x: placements[i].x,
          y: placements[i].y,
          w: f.sw,
          h: f.sh,
          sx: f.sx,
          sy: f.sy,
          sw: f.sw,
          sh: f.sh,
        })),
      };
    },
  };
}
