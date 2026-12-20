declare module 'kuromoji/src/dict/DynamicDictionaries.js' {
  class DynamicDictionaries {
    loadTrie(baseBuffer: Int32Array, checkBuffer: Int32Array): this;
    loadTokenInfoDictionaries(
      tokenInfoBuffer: Uint8Array,
      posBuffer: Uint8Array,
      targetMapBuffer: Uint8Array,
    ): this;
    loadConnectionCosts(ccBuffer: Int16Array): this;
    loadUnknownDictionaries(
      unkBuffer: Uint8Array,
      unkPosBuffer: Uint8Array,
      unkMapBuffer: Uint8Array,
      catMapBuffer: Uint8Array,
      compatCatMapBuffer: Uint32Array,
      invokeDefBuffer: Uint8Array,
    ): this;
  }
  export default DynamicDictionaries;
}

declare module 'kuromoji/src/Tokenizer.js' {
  import type DynamicDictionaries from 'kuromoji/src/dict/DynamicDictionaries.js';
  import type { KuromojiToken } from './types';

  class Tokenizer {
    constructor(dic: DynamicDictionaries);
    tokenize(text: string): KuromojiToken[];
  }
  export default Tokenizer;
}
