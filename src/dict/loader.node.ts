import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { loadKuromojiFromReader } from './loader.core';
import type { TokenizerAdapter } from './types';

/**
 * Loads IPADIC in Node.js (Vitest / CLI) using fs + zlib.gunzipSync.
 */
export async function loadNodeTokenizer(dictDir: string): Promise<TokenizerAdapter> {
  return loadKuromojiFromReader(async (filename) => {
    const compressed = await readFile(join(dictDir, filename));
    const raw = gunzipSync(compressed);
    return raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength);
  });
}
