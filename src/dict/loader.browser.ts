import { loadKuromojiFromReader } from './loader.core';
import type { TokenizerAdapter } from './types';

async function fetchAndGunzip(url: string): Promise<ArrayBuffer> {
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`Failed to fetch dictionary file ${url}: HTTP ${res.status}`);
  }
  if (!res.body) {
    throw new Error(`Empty response body for ${url}`);
  }
  const ds = new DecompressionStream('gzip');
  const decompressedStream = res.body.pipeThrough(ds);
  return new Response(decompressedStream).arrayBuffer();
}

/**
 * Loads IPADIC inside browser / extension / Web Worker using fetch + DecompressionStream('gzip').
 */
export async function loadBrowserTokenizer(dictBaseUrl: string): Promise<TokenizerAdapter> {
  const normalizedBase = dictBaseUrl.endsWith('/') ? dictBaseUrl : `${dictBaseUrl}/`;
  return loadKuromojiFromReader((filename) => fetchAndGunzip(`${normalizedBase}${filename}`));
}
