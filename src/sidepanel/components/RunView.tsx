import { useEffect, useMemo, useRef, useState } from 'react';
import { extractReferencedImageIds } from '../../planner/formatting';
import { detectManuscriptWarnings } from '../../planner/normalize';
import type { PlannerSettings, SpeedPreset, TextAlign, TypingPlan } from '../../planner/schema';
import { getTimingWarnings } from '../../planner/timing';
import type { ImageAsset, SwStatusState } from '../../shared/protocol';
import { UTSUSHI_AI_PROMPT } from '../aiPrompt';
import type { DictStatus } from '../hooks/usePlannerWorker';
import {
  applyAlignTag as applyAlignTagEdit,
  applyCellBgTag as applyCellBgTagEdit,
  applyCommentWrap as applyCommentWrapEdit,
  applyLinePrefix as applyLinePrefixEdit,
  applyLinkWrap as applyLinkWrapEdit,
  applyListPrefix as applyListPrefixEdit,
  applyWrapTag as applyWrapTagEdit,
  insertImageTag,
  insertTableTemplate as insertTableTemplateEdit,
  type ManuscriptEditResult,
} from '../manuscriptEdits';
import { FormatDrawer } from './FormatDrawer';
import { ImageDrawer } from './ImageDrawer';

interface RunViewProps {
  manuscript: string;
  onManuscriptChange: (text: string) => void;
  settings: PlannerSettings;
  onSettingsChange: (patch: Partial<PlannerSettings>) => void;
  images: ImageAsset[];
  onAddImages: (files: FileList | File[]) => Promise<ImageAsset[]>;
  onRemoveImage: (id: string) => void;
  plan: TypingPlan | null;
  isPlanStale: boolean;
  dictStatus: DictStatus;
  isPlanning: boolean;
  onBuildPlan: () => void;
  onOpenPreview: () => void;
  swState: SwStatusState | null;
  onAttach: () => void;
  onDetach: () => void;
  onStart: () => void;
  onPause: () => void;
  onResume: () => void;
  onStop: () => void;
  globalError: string | null;
}

const SPEED_OPTIONS: Array<{ value: SpeedPreset; label: string; sub: string }> = [
  { value: 'slow', label: 'ゆっくり', sub: '~280ms' },
  { value: 'normal', label: '普通', sub: '~160ms' },
  { value: 'fast', label: '速い', sub: '~105ms' },
  { value: 'turbo', label: '超速', sub: '~35ms' },
];

const PHASE_META: Record<string, { label: string; led: string }> = {
  idle: { label: '待機中', led: '' },
  countdown: { label: '開始カウントダウン', led: 'warn' },
  running: { label: '入力中', led: 'accent' },
  paused: { label: '一時停止', led: 'warn' },
  completed: { label: '入力完了', led: 'ok' },
  stopped: { label: '停止', led: '' },
  error: { label: 'エラー', led: 'danger' },
};

function formatDuration(ms: number): string {
  const sec = Math.max(0, Math.round(ms / 1000));
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return m > 0 ? `${m}分${s}秒` : `${s}秒`;
}

export function RunView({
  manuscript,
  onManuscriptChange,
  settings,
  onSettingsChange,
  images,
  onAddImages,
  onRemoveImage,
  plan,
  isPlanStale,
  dictStatus,
  isPlanning,
  onBuildPlan,
  onOpenPreview,
  swState,
  onAttach,
  onDetach,
  onStart,
  onPause,
  onResume,
  onStop,
  globalError,
}: RunViewProps) {
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const imageInputRef = useRef<HTMLInputElement | null>(null);
  const autoInsertAfterPickRef = useRef(false);
  const copyTimerRef = useRef<number | null>(null);

  const [inlineColorHex, setInlineColorHex] = useState('#cc0000');
  const [highlightColorHex, setHighlightColorHex] = useState('#fff2cc');
  const [fontSizePt, setFontSizePt] = useState<number>(14);
  const [bgColorHex, setBgColorHex] = useState('#efefef');
  const [formatDrawerOpen, setFormatDrawerOpen] = useState(false);
  const [imagePanelOpen, setImagePanelOpen] = useState(false);
  const [promptCopied, setPromptCopied] = useState(false);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  const manuscriptWarnings = useMemo(
    () => detectManuscriptWarnings(manuscript, { enableFormatting: settings.enableFormatting }),
    [manuscript, settings.enableFormatting],
  );

  const missingImageIds = useMemo(() => {
    const referenced = extractReferencedImageIds(manuscript, settings.enableFormatting);
    if (referenced.length === 0) return [];
    const registeredSet = new Set(images.map((img) => img.id));
    return referenced.filter((id) => !registeredSet.has(id));
  }, [manuscript, settings.enableFormatting, images]);

  const timingWarnings = useMemo(() => getTimingWarnings(settings), [settings]);

  const handleCopyPrompt = async () => {
    try {
      await navigator.clipboard.writeText(UTSUSHI_AI_PROMPT);
      setPromptCopied(true);
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
      copyTimerRef.current = window.setTimeout(() => {
        setPromptCopied(false);
        copyTimerRef.current = null;
      }, 2000);
    } catch {
      // Ignore clipboard write failure in restricted contexts
    }
  };

  const runManuscriptEdit = (compute: (start: number, end: number) => ManuscriptEditResult) => {
    const el = textareaRef.current;
    const start = el?.selectionStart ?? manuscript.length;
    const end = el?.selectionEnd ?? start;
    const result = compute(start, end);
    onManuscriptChange(result.text);
    if (!settings.enableFormatting) {
      onSettingsChange({ enableFormatting: true });
    }
    requestAnimationFrame(() => {
      if (!textareaRef.current) return;
      textareaRef.current.focus();
      textareaRef.current.setSelectionRange(result.selStart, result.selEnd);
    });
  };

  const applyLinePrefix = (prefix: string) =>
    runManuscriptEdit((start, end) => applyLinePrefixEdit(manuscript, start, end, prefix));

  const applyListPrefix = (prefix: '- ' | '1. ') =>
    runManuscriptEdit((start, end) => applyListPrefixEdit(manuscript, start, end, prefix));

  const applyWrapTag = (openTag: string, closeTag: string, defaultInner: string) =>
    runManuscriptEdit((start, end) =>
      applyWrapTagEdit(manuscript, start, end, openTag, closeTag, defaultInner),
    );

  const applyLinkWrap = () =>
    runManuscriptEdit((start, end) => applyLinkWrapEdit(manuscript, start, end));

  const applyCommentWrap = () =>
    runManuscriptEdit((start, end) => applyCommentWrapEdit(manuscript, start, end));

  const applyAlignTag = (align: TextAlign) =>
    runManuscriptEdit((start, end) => applyAlignTagEdit(manuscript, start, end, align));

  const applyCellBgTag = () =>
    runManuscriptEdit((start, end) => applyCellBgTagEdit(manuscript, start, end, bgColorHex));

  const insertTableTemplate = () =>
    runManuscriptEdit((start, end) => insertTableTemplateEdit(manuscript, start, end));

  const insertImageAtCaret = (asset: ImageAsset) =>
    runManuscriptEdit((start, end) => insertImageTag(manuscript, start, end, asset));

  const handleImageFilesPicked = async (files: FileList | File[], autoInsert = false) => {
    const added = await onAddImages(files);
    if (added.length > 0) {
      setImagePanelOpen(true);
      if (autoInsert) {
        insertImageAtCaret(added[0]);
      }
    }
  };

  const attached = swState?.attachedTabId !== null && swState?.attachedTabId !== undefined;
  const player = swState?.player;
  const phase = player?.phase ?? 'idle';
  const phaseMeta = PHASE_META[phase] ?? { label: phase, led: '' };
  const isRunning = phase === 'running' || phase === 'countdown';
  const isPaused = phase === 'paused';
  const progressPct =
    player && player.totalEvents > 0
      ? Math.min(100, Math.round((player.currentIndex / player.totalEvents) * 100))
      : 0;
  const remainingMs = useMemo(() => {
    if (!plan || !player || player.totalEvents === 0) return null;
    if (player.currentIndex >= plan.events.length) return 0;
    const currentT = plan.events[Math.max(0, player.currentIndex - 1)]?.t ?? 0;
    return Math.max(0, plan.totalDurationMs - currentT);
  }, [plan, player]);

  const reviewCount = plan ? plan.units.filter((u) => u.needsReview).length : 0;
  const lineCount = manuscript.length === 0 ? 0 : manuscript.split(/\r\n|\r|\n/).length;
  const hasProgress = Boolean(player && player.totalEvents > 0);

  return (
    <>
      <main className="main">
        {globalError && <div className="alert err">{globalError}</div>}

        {/* Zone 1: 1-line Connection Strip */}
        <section className="zone" aria-label="ドキュメント接続">
          <div className="conn-strip">
            <div className="conn-info">
              <span className={`led ${attached ? 'ok' : ''}`} />
              <span
                className={`conn-title ${attached ? '' : 'disconnected'}`}
                title={attached ? (swState?.attachedTabTitle ?? undefined) : undefined}
              >
                {attached
                  ? swState?.attachedTabTitle || 'Google ドキュメント'
                  : 'Docs 未接続'}
              </span>
            </div>
            <div className="conn-actions">
              {attached ? (
                <>
                  <button
                    type="button"
                    className="small"
                    onClick={onAttach}
                    disabled={isRunning}
                    title="アクティブな Google ドキュメントを再取得"
                  >
                    更新
                  </button>
                  <button
                    type="button"
                    className="small ghost"
                    onClick={onDetach}
                    disabled={isRunning}
                  >
                    解除
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  className="primary small"
                  onClick={onAttach}
                  disabled={isRunning}
                >
                  ドキュメントにつなぐ
                </button>
              )}
            </div>
          </div>

          {swState?.docsPageStatus?.isReadOnlyHint && (
            <div className="alert err">
              閲覧専用（または入力欄が未検出）の可能性があります。編集権限とカーソル位置を確認してください。
            </div>
          )}
          {swState?.docsPageStatus?.isSuggestingHint && (
            <div className="alert warn">
              ドキュメントが「提案モード」になっている可能性があります。通常入力にする場合は編集モードへ切り替えてください。
            </div>
          )}
        </section>

        {/* Zone 2: Paste-First Manuscript Area */}
        <section className="zone" aria-label="原稿入力">
          <div className="zone-header">
            <span className="zone-title">原稿</span>
            <div className="row" style={{ gap: 6 }}>
              <span className="muted tabular">
                {manuscript.length}文字 / {lineCount}行
              </span>
              {manuscript.length > 0 && (
                <button
                  type="button"
                  className="ghost small"
                  onClick={() => onManuscriptChange('')}
                  disabled={isRunning}
                >
                  クリア
                </button>
              )}
            </div>
          </div>

          <div className="utility-bar">
            <button
              type="button"
              className={`utility-btn ${promptCopied ? 'copied' : ''}`}
              onClick={() => void handleCopyPrompt()}
              title="外部 AI（ChatGPT / Claude / Gemini）で Utsushi 形式へ変換するためのプロンプトをコピーします"
            >
              {promptCopied ? 'コピーしました ✓' : 'AI用プロンプトをコピー'}
            </button>
            <button
              type="button"
              className={`utility-btn ${formatDrawerOpen ? 'active' : ''}`}
              onClick={() => {
                setFormatDrawerOpen((prev) => {
                  const next = !prev;
                  if (next) setImagePanelOpen(false);
                  return next;
                });
              }}
              aria-expanded={formatDrawerOpen}
            >
              書式を挿入 {formatDrawerOpen ? '▴' : '▾'}
            </button>
            <button
              type="button"
              className={`utility-btn ${imagePanelOpen ? 'active' : ''}`}
              onClick={() => {
                setImagePanelOpen((prev) => {
                  const next = !prev;
                  if (next) setFormatDrawerOpen(false);
                  return next;
                });
              }}
              aria-expanded={imagePanelOpen}
            >
              {images.length > 0 ? `画像 (${images.length})` : '画像'}
            </button>
          </div>

          {formatDrawerOpen && (
            <FormatDrawer
              isRunning={isRunning}
              images={images}
              inlineColorHex={inlineColorHex}
              onInlineColorHexChange={setInlineColorHex}
              highlightColorHex={highlightColorHex}
              onHighlightColorHexChange={setHighlightColorHex}
              fontSizePt={fontSizePt}
              onFontSizePtChange={setFontSizePt}
              bgColorHex={bgColorHex}
              onBgColorHexChange={setBgColorHex}
              onApplyLinePrefix={applyLinePrefix}
              onApplyAlign={applyAlignTag}
              onApplyWrapTag={applyWrapTag}
              onApplyListPrefix={applyListPrefix}
              onInsertTable={insertTableTemplate}
              onApplyCellBg={applyCellBgTag}
              onInsertImage={() => {
                if (images.length > 0) {
                  insertImageAtCaret(images[images.length - 1]);
                } else {
                  autoInsertAfterPickRef.current = true;
                  imageInputRef.current?.click();
                }
              }}
              onApplyLink={applyLinkWrap}
              onApplyComment={applyCommentWrap}
            />
          )}

          <input
            ref={imageInputRef}
            type="file"
            accept="image/*"
            multiple
            style={{ display: 'none' }}
            onChange={(e) => {
              const files = e.target.files;
              const autoInsert = autoInsertAfterPickRef.current;
              autoInsertAfterPickRef.current = false;
              if (files && files.length > 0) {
                void handleImageFilesPicked(files, autoInsert);
              }
              e.target.value = '';
            }}
          />

          {imagePanelOpen && (
            <ImageDrawer
              images={images}
              isRunning={isRunning}
              onPickImages={() => {
                autoInsertAfterPickRef.current = false;
                imageInputRef.current?.click();
              }}
              onDropFiles={(files) => void handleImageFilesPicked(files, false)}
              onInsertImage={insertImageAtCaret}
              onRemoveImage={onRemoveImage}
            />
          )}

          <textarea
            ref={textareaRef}
            className="manuscript-input"
            value={manuscript}
            onChange={(e) => onManuscriptChange(e.target.value)}
            placeholder={
              'ここに原稿を貼り付けてください。\nChatGPT などで書式を整える場合は「AI用プロンプトをコピー」が使えます。'
            }
            disabled={isRunning}
          />

          {manuscriptWarnings.length > 0 && (
            <div className="alert warn">
              <strong>入力前の確認（{manuscriptWarnings.length}件）</strong>
              <ul style={{ margin: '4px 0 0 16px', padding: 0 }}>
                {manuscriptWarnings.slice(0, 4).map((w, idx) => (
                  <li key={idx}>
                    L{w.line}: {w.message}（<code>{w.sample}</code>）
                  </li>
                ))}
              </ul>
            </div>
          )}

          {missingImageIds.length > 0 && (
            <div className="alert warn row" style={{ justifyContent: 'space-between' }}>
              <span>
                未登録の画像: <code>{missingImageIds.join(', ')}</code>
              </span>
              <button
                type="button"
                className="inline-link-btn"
                onClick={() => {
                  setFormatDrawerOpen(false);
                  setImagePanelOpen(true);
                }}
              >
                画像を追加 →
              </button>
            </div>
          )}
        </section>

        {/* Zone 3: Compact Speed & Plan Status Row */}
        <section className="zone" aria-label="入力速度と準備状況">
          <span className="section-label">タイピング速度</span>
          <div className="segmented segmented-4" role="radiogroup" aria-label="タイピング速度">
            {SPEED_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                role="radio"
                aria-checked={settings.preset === opt.value}
                className={`seg-btn ${settings.preset === opt.value ? 'active' : ''}`}
                disabled={isRunning}
                onClick={() => onSettingsChange({ preset: opt.value })}
              >
                <span>{opt.label}</span>
                <small>{opt.sub}</small>
              </button>
            ))}
          </div>

          {timingWarnings.map((w, i) => (
            <div key={i} className="alert warn">
              {w}
            </div>
          ))}

          {plan && (
            <div className={`plan-summary ${isPlanStale ? 'stale' : ''}`}>
              <div className="stat">
                <span className="stat-label">所要目安</span>
                <span className="stat-value">約 {formatDuration(plan.totalDurationMs)}</span>
              </div>
              <div className="stat">
                <span className="stat-label">変換数</span>
                <span className="stat-value">{plan.units.length}</span>
              </div>
              <div className="stat">
                <span className="stat-label">要確認</span>
                <div className="stat-review-row">
                  <span className="stat-value">{reviewCount} 件</span>
                  {reviewCount > 0 && (
                    <button
                      type="button"
                      className="inline-link-btn"
                      onClick={onOpenPreview}
                    >
                      確認する →
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}
        </section>
      </main>

      {/* Sticky Bottom Action Dock */}
      <footer className="action-dock">
        <div className="dock-status">
          <span className="dock-phase">
            <span className={`led ${attached ? phaseMeta.led : ''}`} />
            {attached ? phaseMeta.label : '未接続'}
          </span>
          {hasProgress && player && (
            <span className="dock-metrics">
              {progressPct}% ({player.currentIndex}/{player.totalEvents})
              {isRunning && remainingMs !== null ? ` · 残り ${formatDuration(remainingMs)}` : ''}
              {player.avgRttMs > 0 ? ` · RTT ${player.avgRttMs}ms` : ''}
            </span>
          )}
        </div>

        {hasProgress && (
          <div className="progress-track">
            <div className="progress-fill" style={{ width: `${progressPct}%` }} />
          </div>
        )}

        {phase === 'countdown' && player && (
          <div className="alert warn">
            あと <strong className="tabular">{player.countdownRemainingSec}</strong> 秒で始まります。ドキュメントはクリックせずそのままお待ちください。
          </div>
        )}

        {isPaused && (
          <div className="alert warn">
            {player?.pauseReason ? `${player.pauseReason}。` : '一時停止中です。'}
            再開前に、ドキュメント上のカーソルが入力済みの末尾にあることを確認してください。
          </div>
        )}

        {!isPaused && player?.pauseReason && (
          <div className="alert warn">{player.pauseReason}</div>
        )}
        {player?.warningMessage && <div className="alert warn">{player.warningMessage}</div>}
        {player?.errorMessage && <div className="alert err">エラー: {player.errorMessage}</div>}

        <div className="dock-actions">
          {!attached ? (
            manuscript.length > 0 && (!plan || isPlanStale) ? (
              <button
                type="button"
                className="full"
                onClick={onBuildPlan}
                disabled={isPlanning}
              >
                {isPlanning
                  ? dictStatus === 'loading'
                    ? '辞書を読み込み中...'
                    : '準備中...'
                  : '先に読みの準備だけする（開始には接続が必要）'}
              </button>
            ) : (
              <button type="button" className="full" disabled>
                上の「ドキュメントにつなぐ」を押してください
              </button>
            )
          ) : isRunning ? (
            <>
              <button type="button" style={{ flex: 1 }} onClick={onPause}>
                一時停止
              </button>
              <button type="button" className="danger" onClick={onStop}>
                停止
              </button>
            </>
          ) : isPaused ? (
            <>
              <button type="button" className="primary" style={{ flex: 1 }} onClick={onResume}>
                再開
              </button>
              <button type="button" className="danger" onClick={onStop}>
                停止
              </button>
            </>
          ) : !plan || isPlanStale ? (
            <button
              type="button"
              className="primary full"
              onClick={onBuildPlan}
              disabled={isPlanning || manuscript.length === 0}
            >
              {isPlanning
                ? dictStatus === 'loading'
                  ? '辞書を読み込み中...'
                  : '準備中...'
                : isPlanStale
                  ? '変更を反映して準備'
                  : '入力の準備をする'}
            </button>
          ) : (
            <>
              <button
                type="button"
                className="primary"
                style={{ flex: 1 }}
                onClick={onStart}
                disabled={isPlanning}
              >
                自動入力をはじめる
              </button>
              <button
                type="button"
                className="small"
                onClick={onBuildPlan}
                disabled={isPlanning || manuscript.length === 0}
                title="現在の原稿と設定で計画を作り直す"
              >
                再準備
              </button>
            </>
          )}
        </div>

        {!isRunning && !isPaused && (
          <div className="dock-helper">
            入れたい位置にカーソルを置いて開始（白紙ならそのまま） · Alt+Shift+U / X
          </div>
        )}
      </footer>
    </>
  );
}
