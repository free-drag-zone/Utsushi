import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildLabScenarios, buildThresholdTrialPlan } from '../src/lab/scenarios';
import { parseAndNormalizePlan } from '../src/planner/schema';
import { Player } from '../src/player/player';
import { MockEditorTransport } from '../src/player/transport';

afterEach(() => {
  vi.useRealTimers();
});

describe('Stage 0 Lab scenarios', () => {
  it('validates all Stage 0 scenarios and produces exact expected text on MockEditorTransport', async () => {
    vi.useFakeTimers();
    const scenarios = buildLabScenarios();
    expect(scenarios.length).toBe(5);

    for (const sc of scenarios) {
      const normalizedPlan = parseAndNormalizePlan(sc.plan);
      const transport = new MockEditorTransport();
      const player = new Player(transport, { now: () => Date.now() });

      const p = player.start(normalizedPlan, 0);
      await vi.runAllTimersAsync();
      await p;

      expect(player.getSnapshot().phase, sc.id).toBe('completed');
      expect(transport.composingText, sc.id).toBe('');
      expect(transport.committedText, sc.id).toBe(sc.expectedAppendedText);
    }
  });

  it('simulates threshold binary-search trial split detection correctly', async () => {
    vi.useFakeTimers();

    // Gap above mock threshold (1200ms) -> 1 undo removes only suffix, leaving prefix
    const transportSplit = new MockEditorTransport({ mockThresholdMs: 1200 });
    const playerSplit = new Player(transportSplit, { now: () => Date.now() });
    const trialHigh = buildThresholdTrialPlan(1500, 1);

    const p1 = playerSplit.start(trialHigh.plan, 0);
    await vi.runAllTimersAsync();
    await p1;
    await transportSplit.sendUndo();
    expect(transportSplit.committedText).toBe(trialHigh.prefix);

    // Gap below mock threshold (1200ms) -> 1 undo removes both prefix and suffix
    const transportMerged = new MockEditorTransport({ mockThresholdMs: 1200 });
    const playerMerged = new Player(transportMerged, { now: () => Date.now() });
    const trialLow = buildThresholdTrialPlan(500, 2);

    const p2 = playerMerged.start(trialLow.plan, 0);
    await vi.runAllTimersAsync();
    await p2;
    await transportMerged.sendUndo();
    expect(transportMerged.committedText).toBe('');
  });
});

describe('Threshold trial plan', () => {
  it('types the full prefix/suffix even for multi-digit trial indexes', () => {
    const trial = buildThresholdTrialPlan(1500, 10);
    const typed = trial.plan.events.map((ev) => ev.text ?? '').join('');
    expect(typed).toBe(`${trial.prefix}${trial.suffix}`);
    expect(() => parseAndNormalizePlan(trial.plan)).not.toThrow();
  });
});

describe('Plan schema hardening', () => {
  it('rejects insertLink actions with non-http(s)/mailto URLs in imported plans', () => {
    const { plan } = buildThresholdTrialPlan(1500, 1);
    const withLink = (url: string) => ({
      ...plan,
      units: [
        ...plan.units,
        {
          id: 2,
          surface: 'link',
          expected: '',
          reading: '',
          readingSource: 'none',
          needsReview: false,
          kind: 'format',
          action: { kind: 'insertLink', url, charCount: 1 },
        },
      ],
    });
    expect(() => parseAndNormalizePlan(withLink('https://example.com'))).not.toThrow();
    expect(() => parseAndNormalizePlan(withLink('mailto:a@example.com'))).not.toThrow();
    expect(() => parseAndNormalizePlan(withLink('javascript:alert(1)'))).toThrow();
    expect(() => parseAndNormalizePlan(withLink('data:text/html,x'))).toThrow();
  });
});
