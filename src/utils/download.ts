const FORBIDDEN_FILENAME_CHARACTERS = new Set(['<', '>', ':', '"', '/', '\\', '|', '?', '*']);

export function sanitizeFilename(name: string): string {
  let cleaned = '';
  for (const character of name) {
    const code = character.charCodeAt(0);
    cleaned += code < 32 || code === 127 || FORBIDDEN_FILENAME_CHARACTERS.has(character) ? '-' : character;
  }
  cleaned = cleaned.replace(/\s+/g, ' ').trim();
  return cleaned.slice(0, 120) || 'pulsegrid-export';
}

export function timestampSlug(timestamp = Date.now()): string {
  const date = new Date(timestamp);
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}-${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`;
}

export function downloadTextFile(
  filename: string,
  content: string,
  mimeType = 'text/plain;charset=utf-8',
): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = sanitizeFilename(filename);
  anchor.rel = 'noopener';
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1200);
}

export function downloadJson(filename: string, data: unknown): void {
  downloadTextFile(filename, `${JSON.stringify(data, null, 2)}\n`, 'application/json;charset=utf-8');
}

export function downloadCsv(filename: string, csv: string): void {
  downloadTextFile(filename, csv, 'text/csv;charset=utf-8');
}

export const MAX_IMPORT_BYTES = 8 * 1024 * 1024;

export async function readJsonFile(
  file: File,
  maxBytes = MAX_IMPORT_BYTES,
): Promise<{ ok: true; value: unknown } | { ok: false; error: string }> {
  if (file.size > maxBytes) {
    return {
      ok: false,
      error: `File is too large (${(file.size / 1024 / 1024).toFixed(1)} MB). Limit is ${(maxBytes / 1024 / 1024).toFixed(0)} MB.`,
    };
  }
  if (!/\.json$/i.test(file.name) && file.type !== 'application/json') {
    return { ok: false, error: 'Choose a .json file.' };
  }
  try {
    const text = await file.text();
    return { ok: true, value: JSON.parse(text) as unknown };
  } catch {
    return { ok: false, error: 'The file does not contain valid JSON.' };
  }
}
