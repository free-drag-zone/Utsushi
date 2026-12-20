import { describe, expect, it } from 'vitest';
import {
  DEFAULT_PLANNER_SETTINGS,
  PlannerSettingsSchema,
  parseAndNormalizePlan,
} from '../src/planner/schema';

const EXPECTED_STYLE_COLORS = {
  normal: null,
  title: null,
  subtitle: '#000000',
  heading1: null,
  heading2: null,
  heading3: '#000000',
  heading4: '#000000',
};

describe('Planner schema defaults', () => {
  it('fills nested styleColors defaults when parsing empty settings', () => {
    expect(PlannerSettingsSchema.parse({}).styleColors).toEqual(EXPECTED_STYLE_COLORS);
  });

  it('exposes the same styleColors defaults on DEFAULT_PLANNER_SETTINGS', () => {
    expect(DEFAULT_PLANNER_SETTINGS.styleColors).toEqual(EXPECTED_STYLE_COLORS);
  });

  it('keeps remaining styleColors defaults for partial styleColors input', () => {
    const parsed = PlannerSettingsSchema.parse({
      styleColors: { normal: '#cc0000' },
    });
    expect(parsed.styleColors).toEqual({
      ...EXPECTED_STYLE_COLORS,
      normal: '#cc0000',
    });
  });

  it('rejects insertLink actions with javascript: URLs', () => {
    const planWithUrl = (url: string) => ({
      schemaVersion: 1,
      plannerVersion: '0.1.0',
      sourceHash: 'hash',
      settings: {},
      totalDurationMs: 0,
      units: [
        {
          id: 0,
          surface: 'link',
          expected: 'link',
          reading: '',
          readingSource: 'none',
          needsReview: false,
          kind: 'format',
          action: { kind: 'insertLink', url, charCount: 1 },
        },
      ],
      events: [],
    });

    expect(() => parseAndNormalizePlan(planWithUrl('https://example.com'))).not.toThrow();
    expect(() => parseAndNormalizePlan(planWithUrl('javascript:alert(1)'))).toThrow();
  });
});
