const MAX_LOGO_BYTES = 1.5 * 1024 * 1024; // 1.5 MB

export interface ProcessedLogoResult {
  dataUrl: string;
  mimeType: 'image/png' | 'image/jpeg' | 'image/svg+xml';
}

export function sanitizeSvgContent(rawSvg: string): string {
  const trimmed = rawSvg.trim();
  const svgStart = trimmed.search(/<svg[\s>]/i);
  const svgEnd = trimmed.search(/<\/svg>/i);
  if (svgStart === -1 || svgEnd === -1 || svgEnd < svgStart) {
    throw new Error('Invalid SVG file: missing <svg> root element.');
  }

  let svg = trimmed.slice(svgStart, svgEnd + 6);

  // Strip dangerous elements and inline script/event handlers
  svg = svg
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<\s*(script|foreignObject|iframe|object|embed|applet|meta|link|base)\b[\s\S]*?<\s*\/\s*\1\s*>/gi, '')
    .replace(/<\s*(script|foreignObject|iframe|object|embed|applet|meta|link|base)\b[^>]*\/?\s*>/gi, '')
    .replace(/\s+on[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/(?:href|xlink:href|src)\s*=\s*(?:"\s*(?:javascript:|vbscript:|data:text\/html)[^"]*"|'\s*(?:javascript:|vbscript:|data:text\/html)[^']*')/gi, 'href="#"')
    .replace(/url\(\s*(?:"|')?\s*(?:javascript:|data:text\/html)[^)]*\)/gi, 'none');

  if (!/^<svg[\s>]/i.test(svg)) {
    throw new Error('Invalid SVG structure after sanitization.');
  }

  return svg;
}

export function encodeSvgToDataUrl(svgString: string): string {
  const sanitized = sanitizeSvgContent(svgString);
  const bytes = new TextEncoder().encode(sanitized);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return `data:image/svg+xml;base64,${btoa(binary)}`;
}

export async function processLogoFile(file: File): Promise<ProcessedLogoResult> {
  if (file.size > MAX_LOGO_BYTES) {
    throw new Error('Logo image must be 1.5 MB or smaller.');
  }

  const lowerName = file.name.toLowerCase();
  const mime = file.type.toLowerCase();

  const isSvg = mime === 'image/svg+xml' || lowerName.endsWith('.svg');
  const isPng = mime === 'image/png' || lowerName.endsWith('.png');
  const isJpeg =
    mime === 'image/jpeg' ||
    mime === 'image/jpg' ||
    lowerName.endsWith('.jpg') ||
    lowerName.endsWith('.jpeg');

  if (!isSvg && !isPng && !isJpeg) {
    throw new Error('Only PNG, JPG/JPEG, and SVG image formats are supported.');
  }

  if (isSvg) {
    const text = await file.text();
    const dataUrl = encodeSvgToDataUrl(text);
    return { dataUrl, mimeType: 'image/svg+xml' };
  }

  const expectedMime = isPng ? 'image/png' : 'image/jpeg';
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string' && reader.result.startsWith('data:image/')) {
        resolve(reader.result);
      } else {
        reject(new Error('Could not read logo image file.'));
      }
    };
    reader.onerror = () => reject(new Error('Failed to read selected logo file.'));
    reader.readAsDataURL(file);
  });

  return { dataUrl, mimeType: expectedMime };
}
