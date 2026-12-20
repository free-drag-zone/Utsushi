import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { UTSUSHI_AI_PROMPT } from '../src/sidepanel/aiPrompt';

describe('AI prompt documentation', () => {
  it('docs/ai-prompt.md contains exactly the prompt copied by the side panel', () => {
    const md = readFileSync(fileURLToPath(new URL('../docs/ai-prompt.md', import.meta.url)), 'utf-8').replace(/\r\n/g, '\n');
    const match = md.match(/````text\n([\s\S]*?)\n````/);
    expect(match, 'docs/ai-prompt.md must contain a ````text block').not.toBeNull();
    expect(match![1]).toBe(UTSUSHI_AI_PROMPT.replace(/\n$/, ''));
  });
});
