/**
 * Saving and opening files. Phone app: writes a temporary file and opens the iOS share sheet (Save to Files),
 * then deletes the temporary copy; picked files are read from the app's cache and removed. The web app uses
 * file-io.web.ts (the browser's share sheet or a download, and the browser's file picker).
 */
import * as DocumentPicker from 'expo-document-picker';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';

export interface SaveFileOptions {
  name: string;
  data: string | Uint8Array;
  mimeType: string;
  /** iOS file type, e.g. public.comma-separated-values-text. */
  uti: string;
  dialogTitle: string;
}

export async function saveFile(o: SaveFileOptions): Promise<void> {
  const file = new File(Paths.cache, o.name);
  try {
    if (file.exists) file.delete();
    file.create();
    file.write(o.data);
    await Sharing.shareAsync(file.uri, { mimeType: o.mimeType, UTI: o.uti, dialogTitle: o.dialogTitle });
  } finally {
    try {
      if (file.exists) file.delete();
    } catch {
      /* already gone */
    }
  }
}

/** Lets him pick a file and returns its text, or null if he cancelled. The picked copy never stays behind. */
export async function pickTextFile(types: string | string[]): Promise<string | null> {
  const res = await DocumentPicker.getDocumentAsync({ type: types, copyToCacheDirectory: true });
  if (res.canceled || !res.assets[0]) return null;
  const file = new File(res.assets[0].uri);
  try {
    return await file.text();
  } finally {
    try {
      if (file.exists) file.delete();
    } catch {
      /* cache copy already gone */
    }
  }
}
