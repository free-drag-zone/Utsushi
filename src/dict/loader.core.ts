import DynamicDictionaries from 'kuromoji/src/dict/DynamicDictionaries.js';
import Tokenizer from 'kuromoji/src/Tokenizer.js';
import type { TokenizerAdapter } from './types';

export const IPADIC_FILES = [
  'base.dat.gz',
  'check.dat.gz',
  'tid.dat.gz',
  'tid_pos.dat.gz',
  'tid_map.dat.gz',
  'cc.dat.gz',
  'unk.dat.gz',
  'unk_pos.dat.gz',
  'unk_map.dat.gz',
  'unk_char.dat.gz',
  'unk_compat.dat.gz',
  'unk_invoke.dat.gz',
] as const;

export type BufferReader = (filename: string) => Promise<ArrayBuffer>;

/**
 * Constructs a kuromoji Tokenizer directly from decompressed ArrayBuffers without
 * touching kuromoji's legacy XHR / Node fs / zlibjs loaders.
 */
export async function loadKuromojiFromReader(readDecompressed: BufferReader): Promise<TokenizerAdapter> {
  const [
    baseBuf,
    checkBuf,
    tidBuf,
    tidPosBuf,
    tidMapBuf,
    ccBuf,
    unkBuf,
    unkPosBuf,
    unkMapBuf,
    unkCharBuf,
    unkCompatBuf,
    unkInvokeBuf,
  ] = await Promise.all(IPADIC_FILES.map((name) => readDecompressed(name)));

  const dic = new DynamicDictionaries();
  dic.loadTrie(new Int32Array(baseBuf), new Int32Array(checkBuf));
  dic.loadTokenInfoDictionaries(
    new Uint8Array(tidBuf),
    new Uint8Array(tidPosBuf),
    new Uint8Array(tidMapBuf),
  );
  dic.loadConnectionCosts(new Int16Array(ccBuf));
  dic.loadUnknownDictionaries(
    new Uint8Array(unkBuf),
    new Uint8Array(unkPosBuf),
    new Uint8Array(unkMapBuf),
    new Uint8Array(unkCharBuf),
    new Uint32Array(unkCompatBuf),
    new Uint8Array(unkInvokeBuf),
  );

  const tokenizer = new Tokenizer(dic);
  return {
    tokenize(text: string) {
      return tokenizer.tokenize(text);
    },
  };
}
