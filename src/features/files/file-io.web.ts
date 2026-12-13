/**
 * Web app: saves through the iPhone share sheet when the browser can share files (Save to Files, AirDrop),
 * otherwise as a download. Opening uses the browser's own file picker. Same exports as file-io.ts.
 */
import * as DocumentPicker from 'expo-document-picker';

import type { SaveFileOptions } from './file-io';

export type { SaveFileOptions } from './file-io';

export async function saveFile(o: SaveFileOptions): Promise<void> {
  const part: BlobPart = typeof o.data === 'string' ? o.data : new Uint8Array(o.data);
  const file = new File([part], o.name, { type: o.mimeType });
  const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
  if (nav.share && nav.canShare?.({ files: [file] })) {
    try {
      await nav.share({ files: [file], title: o.dialogTitle });
      return;
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') return; // he closed the share sheet
      // Otherwise fall back to a download.
    }
  }
  const url = URL.createObjectURL(file);
  try {
    const a = document.createElement('a');
    a.href = url;
    a.download = o.name;
    a.rel = 'noopener';
    document.body.appendChild(a);
    a.click();
    a.remove();
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 30_000);
  }
}

export async function pickTextFile(types: string | string[]): Promise<string | null> {
  const res = await DocumentPicker.getDocumentAsync({ type: types, copyToCacheDirectory: false });
  if (res.canceled || !res.assets[0]) return null;
  const picked = res.assets[0].file;
  if (!picked) throw new Error('No file');
  return picked.text();
}
