import { z } from 'zod';

export const SCHEMA_VERSION = 1 as const;
export const PLANNER_VERSION = '0.1.0';

export const SpeedPresetSchema = z.enum(['slow', 'normal', 'fast', 'turbo']);
export type SpeedPreset = z.infer<typeof SpeedPresetSchema>;

export const UndoUnitSchema = z.enum(['unit', 'comma', 'sentence']);
export type UndoUnit = z.infer<typeof UndoUnitSchema>;

export const RomajiStyleSchema = z.enum(['kunrei', 'hepburn']);
export type RomajiStyle = z.infer<typeof RomajiStyleSchema>;

export const PendingLatinDisplaySchema = z.enum(['halfwidth', 'fullwidth']);
export type PendingLatinDisplay = z.infer<typeof PendingLatinDisplaySchema>;

export const ParagraphStyleSchema = z.enum([
  'normal',
  'title',
  'subtitle',
  'heading1',
  'heading2',
  'heading3',
  'heading4',
]);
export type ParagraphStyle = z.infer<typeof ParagraphStyleSchema>;

export const TextAlignSchema = z.enum(['left', 'center', 'right', 'justify']);
export type TextAlign = z.infer<typeof TextAlignSchema>;

export const InlineStyleKindSchema = z.enum(['bold', 'italic', 'underline', 'strike']);
export type InlineStyleKind = z.infer<typeof InlineStyleKindSchema>;

export const ListTypeSchema = z.enum(['bullet', 'ordered']);
export type ListType = z.infer<typeof ListTypeSchema>;

export const StyleColorMapSchema = z.object({
  normal: z.string().nullable().default(null),
  title: z.string().nullable().default(null),
  subtitle: z.string().nullable().default('#000000'),
  heading1: z.string().nullable().default(null),
  heading2: z.string().nullable().default(null),
  heading3: z.string().nullable().default('#000000'),
  heading4: z.string().nullable().default('#000000'),
});
export type StyleColorMap = z.infer<typeof StyleColorMapSchema>;

export const PlannerSettingsSchema = z.object({
  preset: SpeedPresetSchema.default('normal'),
  speedMultiplier: z.number().min(0.25).max(4).default(1.0),
  undoUnit: UndoUnitSchema.default('sentence'),
  thresholdMs: z.number().int().min(200).max(10000).default(1850),
  intraMaxRatio: z.number().min(0.3).max(0.95).default(0.7),
  boundaryMinRatio: z.number().min(1.05).max(3.0).default(1.2),
  romajiStyle: RomajiStyleSchema.default('kunrei'),
  pendingLatinDisplay: PendingLatinDisplaySchema.default('halfwidth'),
  maxBunsetsuPerUnit: z.number().int().min(1).max(5).default(3),
  maxReadingLength: z.number().int().min(6).max(60).default(24),
  seed: z.number().int().default(12345),
  enableFormatting: z.boolean().default(true),
  tableHeaderBold: z.boolean().default(true),
  tableHeaderAlign: TextAlignSchema.nullable().default(null),
  tableHeaderBgColor: z.string().nullable().default(null),
  imageDefaultAlign: TextAlignSchema.nullable().default(null),
  defaultFontSize: z.number().int().min(6).max(96).default(11),
  styleColors: StyleColorMapSchema.prefault({}),
});
export type PlannerSettings = z.infer<typeof PlannerSettingsSchema>;

export const UnitKindSchema = z.enum([
  'ime',
  'punct',
  'newline',
  'direct',
  'space',
  'fallback',
  'format',
]);
export type UnitKind = z.infer<typeof UnitKindSchema>;

export const FormatActionSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('paragraphStyle'),
    style: ParagraphStyleSchema,
  }),
  z.object({
    kind: z.literal('textColor'),
    color: z.string(),
    scope: z.enum(['backwardChars', 'paragraph', 'cursor']),
    charCount: z.number().int().nonnegative().optional(),
  }),
  z.object({
    kind: z.literal('insertTable'),
    rows: z.number().int().min(1).max(20),
    cols: z.number().int().min(1).max(20),
  }),
  z.object({
    kind: z.literal('tableNextCell'),
    isRowBreak: z.boolean().optional(),
  }),
  z.object({
    kind: z.literal('exitTable'),
    followedByBlock: z.boolean().optional(),
  }),
  z.object({
    kind: z.literal('bold'),
    scope: z.literal('backwardChars'),
    charCount: z.number().int().nonnegative(),
  }),
  z.object({
    kind: z.literal('textAlign'),
    align: TextAlignSchema,
  }),
  z.object({
    kind: z.literal('cellBgColor'),
    color: z.string(),
  }),
  z.object({
    kind: z.literal('insertImage'),
    imageId: z.string(),
    alt: z.string().optional(),
  }),
  z.object({
    kind: z.literal('inlineFormat'),
    style: InlineStyleKindSchema,
    scope: z.enum(['backwardChars', 'cursor']),
    charCount: z.number().int().nonnegative().optional(),
  }),
  z.object({
    kind: z.literal('highlightColor'),
    color: z.string().nullable(),
    scope: z.enum(['backwardChars', 'cursor']),
    charCount: z.number().int().nonnegative().optional(),
  }),
  z.object({
    kind: z.literal('fontSize'),
    size: z.number().int().min(6).max(96),
    scope: z.enum(['backwardChars', 'cursor']),
    charCount: z.number().int().nonnegative().optional(),
  }),
  z.object({
    kind: z.literal('listStart'),
    listType: ListTypeSchema,
  }),
  z.object({
    kind: z.literal('listIndent'),
    delta: z.number().int().min(-5).max(5),
  }),
  z.object({
    kind: z.literal('listExit'),
    lastIndent: z.number().int().min(0).max(5).default(0),
    followedByBlock: z.boolean().optional(),
  }),
  z.object({
    kind: z.literal('insertLink'),
    // Same schemes the manuscript parser accepts; blocks javascript:/data: etc. from imported plan JSON
    url: z.string().regex(/^(?:https?:\/\/|mailto:)\S+$/i, {
      error: 'リンク URL は https:// / http:// / mailto: のみ使用できます',
    }),
    charCount: z.number().int().positive(),
  }),
  z.object({
    kind: z.literal('addComment'),
    comment: z.string(),
    charCount: z.number().int().positive(),
  }),
]);
export type FormatAction = z.infer<typeof FormatActionSchema>;

export const ReadingSourceSchema = z.enum(['dict', 'user', 'unknown', 'none']);
export type ReadingSource = z.infer<typeof ReadingSourceSchema>;

export const PlanUnitSchema = z.object({
  id: z.number().int().nonnegative(),
  surface: z.string(),
  expected: z.string(),
  reading: z.string(),
  readingSource: ReadingSourceSchema,
  needsReview: z.boolean(),
  kind: UnitKindSchema,
  action: FormatActionSchema.optional(),
});
export type PlanUnit = z.infer<typeof PlanUnitSchema>;

export const PauseCategorySchema = z.enum(['intra', 'boundary', 'undoBoundary']);
export type PauseCategory = z.infer<typeof PauseCategorySchema>;

export const PlanEventTypeSchema = z.enum([
  'compose',
  'commit',
  'cancel',
  'key',
  'char',
  'format',
]);
export type PlanEventType = z.infer<typeof PlanEventTypeSchema>;

export const PlanEventSchema = z.object({
  t: z.number().int().nonnegative(),
  dt: z.number().int().nonnegative(),
  unitId: z.number().int().nonnegative(),
  type: PlanEventTypeSchema,
  text: z.string().optional(),
  key: z.string().optional(),
  action: FormatActionSchema.optional(),
  pause: PauseCategorySchema,
  resumable: z.boolean().optional(),
});
export type PlanEvent = z.infer<typeof PlanEventSchema>;

export const TypingPlanSchema = z.object({
  schemaVersion: z.literal(SCHEMA_VERSION),
  plannerVersion: z.string(),
  sourceHash: z.string(),
  settings: PlannerSettingsSchema,
  totalDurationMs: z.number().int().nonnegative(),
  units: z.array(PlanUnitSchema),
  events: z.array(PlanEventSchema),
});
export type TypingPlan = z.infer<typeof TypingPlanSchema>;

export const EnterModeSchema = z.enum([
  'rawKeyDown_char_keyUp',
  'keyDown_text_keyUp',
  'insertText',
]);
export type EnterMode = z.infer<typeof EnterModeSchema>;

export const CharModeSchema = z.enum(['dispatchKeyEvent', 'insertText']);
export type CharMode = z.infer<typeof CharModeSchema>;

export const CancelModeSchema = z.enum(['emptyComposition', 'escapeKey']);
export type CancelMode = z.infer<typeof CancelModeSchema>;

export const FocusModeSchema = z.enum(['none', 'emulation', 'iframeFocus', 'both']);
export type FocusMode = z.infer<typeof FocusModeSchema>;

export const CdpProfileSchema = z.object({
  enterMode: EnterModeSchema.default('rawKeyDown_char_keyUp'),
  charMode: CharModeSchema.default('dispatchKeyEvent'),
  cancelMode: CancelModeSchema.default('emptyComposition'),
  focusMode: FocusModeSchema.default('both'),
  sendKey229: z.boolean().default(false),
  clearBeforeCommit: z.boolean().default(false),
  autoThrottleThresholdMs: z.number().int().min(50).max(2000).default(200),
});
export type CdpProfile = z.infer<typeof CdpProfileSchema>;

export const DEFAULT_PLANNER_SETTINGS: PlannerSettings = PlannerSettingsSchema.parse({});
export const DEFAULT_CDP_PROFILE: CdpProfile = CdpProfileSchema.parse({});

/**
 * Validates a TypingPlan JSON and recomputes cumulative timestamps `t` from `dt`
 * to prevent inconsistent schedules on load.
 */
export function parseAndNormalizePlan(raw: unknown): TypingPlan {
  const parsed = TypingPlanSchema.parse(raw);
  let cumulative = 0;
  const events: PlanEvent[] = parsed.events.map((ev, index) => {
    const dt = index === 0 ? ev.dt : Math.max(0, Math.round(ev.dt));
    cumulative += dt;
    return {
      ...ev,
      dt,
      t: cumulative,
    };
  });
  return {
    ...parsed,
    totalDurationMs: cumulative,
    events,
  };
}
