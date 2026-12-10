import { jsPDF } from 'jspdf';

export type RgbColor = [number, number, number];

interface FontBinarySet {
  sansRegular: string;
  sansBold: string;
  monoRegular: string;
  monoBold: string;
}

let cachedFontsPromise: Promise<FontBinarySet> | null = null;
const glyphSpriteCache = new Map<string, string>();
let nativeTakaSupportedCache: boolean | null = null;

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

async function fetchFontBase64(urlPath: string): Promise<string> {
  if (typeof window !== 'undefined' && typeof fetch === 'function') {
    const cleanRel = urlPath.replace(/^\//, '');
    const targetUrl =
      typeof document !== 'undefined' && document.baseURI
        ? new URL(cleanRel, document.baseURI).toString()
        : urlPath;
    const res = await fetch(targetUrl);
    if (!res.ok) {
      throw new Error(`Failed to load PDF font asset: ${targetUrl} (${res.status})`);
    }
    const buf = await res.arrayBuffer();
    return arrayBufferToBase64(buf);
  }

  // Node.js fallback for headless automated verification
  const nodeFsModule = ['node', 'fs'].join(':');
  const nodePathModule = ['node', 'path'].join(':');
  const fs = await import(/* @vite-ignore */ nodeFsModule);
  const path = await import(/* @vite-ignore */ nodePathModule);
  const diskPath = path.resolve(process.cwd(), 'public', urlPath.replace(/^\//, ''));
  return fs.readFileSync(diskPath).toString('base64');
}

export async function loadPdfFontSet(): Promise<FontBinarySet> {
  if (!cachedFontsPromise) {
    cachedFontsPromise = Promise.all([
      fetchFontBase64('/fonts/LiberationSans-Regular.ttf'),
      fetchFontBase64('/fonts/LiberationSans-Bold.ttf'),
      fetchFontBase64('/fonts/JetBrainsMono-Regular.ttf'),
      fetchFontBase64('/fonts/JetBrainsMono-SemiBold.ttf'),
    ]).then(([sansRegular, sansBold, monoRegular, monoBold]) => ({
      sansRegular,
      sansBold,
      monoRegular,
      monoBold,
    }));
  }
  return cachedFontsPromise;
}

export async function ensurePdfFonts(doc: jsPDF): Promise<void> {
  const fonts = await loadPdfFontSet();

  doc.addFileToVFS('LiberationSans-Regular.ttf', fonts.sansRegular);
  doc.addFont('LiberationSans-Regular.ttf', 'InvoiceSans', 'normal', 'Identity-H');

  doc.addFileToVFS('LiberationSans-Bold.ttf', fonts.sansBold);
  doc.addFont('LiberationSans-Bold.ttf', 'InvoiceSans', 'bold', 'Identity-H');

  doc.addFileToVFS('JetBrainsMono-Regular.ttf', fonts.monoRegular);
  doc.addFont('JetBrainsMono-Regular.ttf', 'InvoiceMono', 'normal', 'Identity-H');

  doc.addFileToVFS('JetBrainsMono-SemiBold.ttf', fonts.monoBold);
  doc.addFont('JetBrainsMono-SemiBold.ttf', 'InvoiceMono', 'bold', 'Identity-H');

  doc.setFont('InvoiceSans', 'normal');
}

export function parseHexColor(
  hex?: string,
  fallback: RgbColor = [29, 78, 216]
): RgbColor {
  if (!hex || !/^#[0-9a-fA-F]{6}$/.test(hex.trim())) {
    return fallback;
  }
  const clean = hex.trim().slice(1);
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}

export function rgbToHex(rgb: RgbColor): string {
  return `#${rgb.map((c) => Math.max(0, Math.min(255, Math.round(c))).toString(16).padStart(2, '0')).join('')}`;
}

export function canFontEncodeAll(
  doc: jsPDF,
  fontName: string,
  style: 'normal' | 'bold',
  text: string
): boolean {
  if (!text) return true;
  doc.setFont(fontName, style);
  const font = doc.getFont();
  const codeMap = (
    font?.metadata as
      | { cmap?: { unicode?: { codeMap?: Record<number, number> } } }
      | undefined
  )?.cmap?.unicode?.codeMap;

  if (!codeMap) return false;

  for (const ch of text) {
    const cp = ch.codePointAt(0);
    if (cp === undefined) continue;
    if (cp <= 0x20 || cp === 0x0a || cp === 0x0d || cp === 0x09) continue;
    if (codeMap[cp] === undefined) {
      return false;
    }
  }
  return true;
}

function browserHasNativeTakaGlyph(): boolean {
  if (nativeTakaSupportedCache !== null) return nativeTakaSupportedCache;
  if (typeof document === 'undefined') {
    nativeTakaSupportedCache = false;
    return false;
  }
  try {
    const renderSample = (ch: string): Uint8ClampedArray => {
      const c = document.createElement('canvas');
      c.width = 28;
      c.height = 28;
      const ctx = c.getContext('2d');
      if (!ctx) return new Uint8ClampedArray(0);
      ctx.fillStyle = '#000000';
      ctx.font = '20px "Noto Sans Bengali", "Public Sans", sans-serif';
      ctx.textBaseline = 'middle';
      ctx.fillText(ch, 4, 14);
      return ctx.getImageData(0, 0, 28, 28).data;
    };
    const a = renderSample('৳');
    const b = renderSample('\uFFFF');
    if (a.length === 0 || a.length !== b.length) {
      nativeTakaSupportedCache = false;
      return false;
    }
    let diff = 0;
    for (let i = 3; i < a.length; i += 4) {
      if (Math.abs(a[i] - b[i]) > 20) diff += 1;
    }
    nativeTakaSupportedCache = diff > 6;
    return nativeTakaSupportedCache;
  } catch {
    nativeTakaSupportedCache = false;
    return false;
  }
}

function renderTakaCanvasSprite(colorHex: string, bold: boolean): string | null {
  if (typeof document === 'undefined') return null;
  const key = `taka:${colorHex}:${bold ? 'b' : 'r'}`;
  const cached = glyphSpriteCache.get(key);
  if (cached) return cached;

  const canvas = document.createElement('canvas');
  canvas.width = 96;
  canvas.height = 112;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = colorHex;
  ctx.font = `${bold ? '600' : '500'} 78px "Noto Sans Bengali", "Public Sans", sans-serif`;
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'center';
  ctx.fillText('৳', 48, 86);

  const url = canvas.toDataURL('image/png');
  glyphSpriteCache.set(key, url);
  return url;
}

/**
 * Geometric vector fallback for the Bengali Taka sign (৳, U+09F3) so it renders
 * crisply at any zoom level even on headless Linux systems lacking Bengali TTFs.
 */
function drawVectorTakaSymbol(
  doc: jsPDF,
  x: number,
  yBaseline: number,
  heightMm: number,
  color: RgbColor,
  bold: boolean
) {
  const w = heightMm * 0.78;
  const topY = yBaseline - heightMm;
  doc.setDrawColor(color[0], color[1], color[2]);
  doc.setLineWidth(Math.max(0.24, heightMm * (bold ? 0.125 : 0.1)));
  doc.setLineCap('round');
  doc.setLineJoin('round');

  // Top-left small curl & vertical stem
  doc.lines(
    [
      [-0.12 * w, -0.08 * heightMm],
      [0.06 * w, -0.1 * heightMm],
      [0.14 * w, 0.04 * heightMm],
      [0.02 * w, 0.56 * heightMm],
    ],
    x + 0.28 * w,
    topY + 0.2 * heightMm,
    [1, 1],
    'S'
  );

  // Upper flag sweeping right-top from stem
  doc.lines(
    [
      [0.24 * w, -0.09 * heightMm],
      [0.22 * w, 0.05 * heightMm],
      [0.06 * w, 0.09 * heightMm],
    ],
    x + 0.32 * w,
    topY + 0.16 * heightMm,
    [1, 1],
    'S'
  );

  // Horizontal middle cross-bar
  doc.line(
    x + 0.16 * w,
    topY + 0.44 * heightMm,
    x + 0.54 * w,
    topY + 0.44 * heightMm
  );

  // Lower Taka bowl
  doc.lines(
    [
      [0.06 * w, 0.18 * heightMm],
      [0.2 * w, 0.08 * heightMm],
      [0.22 * w, -0.08 * heightMm],
      [0.06 * w, -0.2 * heightMm],
      [-0.1 * w, -0.14 * heightMm],
      [-0.18 * w, 0.02 * heightMm],
    ],
    x + 0.3 * w,
    topY + 0.62 * heightMm,
    [1, 1],
    'S'
  );
}

export function getPdfMoneyWidth(
  doc: jsPDF,
  formattedAmount: string,
  fontSizePt: number,
  bold: boolean
): number {
  doc.setFont('InvoiceMono', bold ? 'bold' : 'normal');
  doc.setFontSize(fontSizePt);
  if (!formattedAmount.includes('৳')) {
    return doc.getTextWidth(formattedAmount);
  }
  const rest = formattedAmount.replace(/৳/g, '');
  const glyphW = fontSizePt * 0.28;
  return glyphW + 0.35 + doc.getTextWidth(rest);
}

export function drawPdfMoney(
  doc: jsPDF,
  formattedAmount: string,
  x: number,
  yBaseline: number,
  options: {
    align?: 'left' | 'right';
    fontSize?: number;
    bold?: boolean;
    color?: RgbColor;
  } = {}
) {
  const fontSize = options.fontSize ?? 9.5;
  const bold = options.bold ?? false;
  const align = options.align ?? 'right';
  const color: RgbColor = options.color ?? [15, 23, 42];

  doc.setFont('InvoiceMono', bold ? 'bold' : 'normal');
  doc.setFontSize(fontSize);
  doc.setTextColor(color[0], color[1], color[2]);

  if (!formattedAmount.includes('৳')) {
    doc.text(formattedAmount, x, yBaseline, { align });
    return;
  }

  // Handle negative prefix cleanly if ever present (e.g., "-৳22,500")
  const hasNeg = formattedAmount.startsWith('-');
  const numericOnly = formattedAmount.replace(/^-/, '').replace(/৳/g, '');
  const numericText = hasNeg ? `-${numericOnly}` : numericOnly;

  const glyphH = fontSize * 0.3527 * 0.86; // Cap-height in mm
  const glyphW = fontSize * 0.27;
  const gap = 0.35;
  const restWidth = doc.getTextWidth(numericText);
  const totalWidth = glyphW + gap + restWidth;
  const startX = align === 'right' ? x - totalWidth : x;

  if (browserHasNativeTakaGlyph()) {
    const sprite = renderTakaCanvasSprite(rgbToHex(color), bold);
    if (sprite) {
      doc.addImage(
        sprite,
        'PNG',
        startX - 0.15,
        yBaseline - glyphH * 0.98,
        glyphW * 1.15,
        glyphH * 1.32
      );
    } else {
      drawVectorTakaSymbol(doc, startX, yBaseline, glyphH, color, bold);
    }
  } else {
    drawVectorTakaSymbol(doc, startX, yBaseline, glyphH, color, bold);
  }

  doc.setFont('InvoiceMono', bold ? 'bold' : 'normal');
  doc.setFontSize(fontSize);
  doc.setTextColor(color[0], color[1], color[2]);
  doc.text(numericText, startX + glyphW + gap, yBaseline, { align: 'left' });
}

function drawCanvasUnicodeLine(
  doc: jsPDF,
  text: string,
  x: number,
  yBaseline: number,
  options: {
    align?: 'left' | 'right';
    fontSize: number;
    bold: boolean;
    color: RgbColor;
    maxWidthMm: number;
  }
) {
  if (typeof document === 'undefined') {
    doc.text(text, x, yBaseline, { align: options.align });
    return;
  }
  const pxPerMm = 12; // ~305 DPI crispness
  const fontPx = (options.fontSize * 0.3527) * pxPerMm;
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    doc.text(text, x, yBaseline, { align: options.align });
    return;
  }

  const fontSpec = `${options.bold ? '600' : '400'} ${fontPx.toFixed(1)}px "Public Sans", "Noto Sans Bengali", system-ui, sans-serif`;
  ctx.font = fontSpec;
  const measuredW = Math.min(options.maxWidthMm * pxPerMm, Math.max(20, Math.ceil(ctx.measureText(text).width) + 12));
  const canvasH = Math.ceil(fontPx * 1.45);
  canvas.width = Math.ceil(measuredW);
  canvas.height = canvasH;

  const drawCtx = canvas.getContext('2d');
  if (!drawCtx) return;
  drawCtx.clearRect(0, 0, canvas.width, canvas.height);
  drawCtx.font = fontSpec;
  drawCtx.fillStyle = rgbToHex(options.color);
  drawCtx.textBaseline = 'alphabetic';
  drawCtx.fillText(text, 2, Math.round(fontPx * 1.05), canvas.width - 4);

  const widthMm = canvas.width / pxPerMm;
  const heightMm = canvas.height / pxPerMm;
  const drawX = options.align === 'right' ? x - widthMm : x;
  const drawY = yBaseline - (fontPx * 1.05) / pxPerMm;

  doc.addImage(canvas.toDataURL('image/png'), 'PNG', drawX, drawY, widthMm, heightMm);
}

export function drawPdfText(
  doc: jsPDF,
  text: string,
  x: number,
  yBaseline: number,
  options: {
    font?: 'InvoiceSans' | 'InvoiceMono';
    style?: 'normal' | 'bold';
    fontSize?: number;
    color?: RgbColor;
    align?: 'left' | 'right' | 'center';
    maxWidthMm?: number;
  } = {}
) {
  const font = options.font ?? 'InvoiceSans';
  const style = options.style ?? 'normal';
  const fontSize = options.fontSize ?? 9.5;
  const color = options.color ?? [15, 23, 42];
  const align = options.align ?? 'left';

  doc.setFont(font, style);
  doc.setFontSize(fontSize);
  doc.setTextColor(color[0], color[1], color[2]);

  if (canFontEncodeAll(doc, font, style, text)) {
    doc.text(text, x, yBaseline, { align });
    return;
  }

  // Fallback for strings containing ৳ or non-Latin international scripts
  if (text.includes('৳') && !/[^\u0000-\u024F৳—·₹€£$,.\s0-9A-Za-z()-]/.test(text)) {
    drawPdfMoney(doc, text, x, yBaseline, {
      align: align === 'right' ? 'right' : 'left',
      fontSize,
      bold: style === 'bold',
      color,
    });
    return;
  }

  drawCanvasUnicodeLine(doc, text, x, yBaseline, {
    align: align === 'right' ? 'right' : 'left',
    fontSize,
    bold: style === 'bold',
    color,
    maxWidthMm: options.maxWidthMm ?? 170,
  });
}
