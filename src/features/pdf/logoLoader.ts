import { Asset } from 'expo-asset';
import { File } from 'expo-file-system';
import * as LegacyFS from 'expo-file-system/legacy';

let cachedBundledLogoDataUri: string | null = null;

async function readUriAsBase64(uri: string): Promise<string | null> {
  try {
    const file = new File(uri);
    if (file.exists) {
      return await file.base64();
    }
  } catch {
    // Fallback to legacy FileSystem reader for content:// or bundled URIs
  }
  try {
    return await LegacyFS.readAsStringAsync(uri, { encoding: 'base64' });
  } catch {
    return null;
  }
}

/**
 * Resolves the supplier logo into an inline data URI so `expo-print` and WebView
 * render it reliably offline without file URI permission issues.
 */
export async function resolveLogoDataUri(
  customLogoUri?: string | null
): Promise<string | null> {
  if (customLogoUri && customLogoUri.trim()) {
    const b64 = await readUriAsBase64(customLogoUri.trim());
    if (b64) {
      const lower = customLogoUri.toLowerCase();
      const ext =
        lower.endsWith('.jpg') || lower.endsWith('.jpeg') ? 'image/jpeg' : 'image/png';
      return `data:${ext};base64,${b64}`;
    }
  }

  if (cachedBundledLogoDataUri) {
    return cachedBundledLogoDataUri;
  }

  try {
    const asset = Asset.fromModule(require('../../../assets/images/ramo_logo.png'));
    await asset.downloadAsync();
    const localUri = asset.localUri ?? asset.uri;
    if (!localUri) return null;
    const b64 = await readUriAsBase64(localUri);
    if (!b64) return null;
    cachedBundledLogoDataUri = `data:image/png;base64,${b64}`;
    return cachedBundledLogoDataUri;
  } catch {
    return null;
  }
}
