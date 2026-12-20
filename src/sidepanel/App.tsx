import { useEffect, useMemo, useRef, useState } from 'react';
import { normalizeLineEndings } from '../planner/normalize';
import { hashTextHex } from '../planner/rng';
import {
  DEFAULT_PLANNER_SETTINGS,
  PlannerSettingsSchema,
  type PlannerSettings,
  type PlanUnit,
  type TypingPlan,
} from '../planner/schema';
import type { ImageAsset } from '../shared/protocol';
import { LabView } from './components/LabView';
import { PreviewView } from './components/PreviewView';
import { RunView } from './components/RunView';
import { SettingsView, type ThemeMode } from './components/SettingsView';
import { usePlannerWorker } from './hooks/usePlannerWorker';
import { useSwPort } from './hooks/useSwPort';

type TabId = 'run' | 'preview' | 'settings' | 'lab';

const STORAGE_SETTINGS_KEY = 'utsushi_planner_settings_v2';
const LEGACY_STORAGE_SETTINGS_KEY_V1 = 'utsushi_planner_settings_v1';
const STORAGE_DEV_MODE_KEY = 'utsushi_dev_mode_v1';
const STORAGE_MANUSCRIPT_KEY = 'utsushi_manuscript_v1';
const STORAGE_THEME_KEY = 'utsushi_theme_v1';
const MAX_IMAGE_DIMENSION = 1600;

const THEME_LABELS: Record<ThemeMode, string> = {
  light: 'ライト',
  dark: 'ダーク',
  auto: '自動',
};

const THEME_NEXT: Record<ThemeMode, ThemeMode> = {
  light: 'dark',
  dark: 'auto',
  auto: 'light',
};

function isThemeMode(val: unknown): val is ThemeMode {
  return val === 'light' || val === 'dark' || val === 'auto';
}

const EXTENSION_VERSION =
  typeof chrome !== 'undefined' ? chrome.runtime.getManifest().version : '';

function ThemeIcon({ mode }: { mode: ThemeMode }) {
  if (mode === 'light') {
    return (
      <svg width="13" height="13" viewBox="0 0 16 16" fill="none" aria-hidden="true">
        <circle cx="8" cy="8" r="3" stroke="currentColor" strokeWidth="1.4" />
        <path
          d="M8 1.5v1.6M8 12.9v1.6M1.5 8h1.6M12.9 8h1.6M3.4 3.4l1.1 1.1M11.5 11.5l1.1 1.1M12.6 3.4l-1.1 1.1M4.5 11.5l-1.1 1.1"
          stroke="currentColor"
          strokeWidth="1.3"
          strokeLinecap="round"
        />
      </svg>
    );
  }
  if (mode === 'dark') {
    return (
      <svg width="13" height="13" viewBox="0 0 16 16" fill="none" aria-hidden="true">
        <path
          d="M13.2 9.9A5.5 5.5 0 0 1 6.1 2.8a5.6 5.6 0 1 0 7.1 7.1Z"
          stroke="currentColor"
          strokeWidth="1.4"
          strokeLinejoin="round"
        />
      </svg>
    );
  }
  return (
    <svg width="13" height="13" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <circle cx="8" cy="8" r="5.5" stroke="currentColor" strokeWidth="1.4" />
      <path d="M8 2.5a5.5 5.5 0 0 1 0 11V2.5Z" fill="currentColor" />
    </svg>
  );
}

function parseStoredSettingsSafely(raw: unknown): PlannerSettings {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_PLANNER_SETTINGS };
  }
  const direct = PlannerSettingsSchema.safeParse(raw);
  if (direct.success) {
    return direct.data;
  }
  // Field-by-field fallback so one invalid/outdated field doesn't discard all saved settings
  const record = raw as Record<string, unknown>;
  const shape = PlannerSettingsSchema.shape;
  const merged: Record<string, unknown> = { ...DEFAULT_PLANNER_SETTINGS };
  for (const key of Object.keys(shape) as Array<keyof typeof shape>) {
    if (key in record) {
      const res = shape[key].safeParse(record[key]);
      if (res.success) {
        merged[key] = res.data;
      }
    }
  }
  const finalParsed = PlannerSettingsSchema.safeParse(merged);
  return finalParsed.success ? finalParsed.data : { ...DEFAULT_PLANNER_SETTINGS };
}

async function renderImageToPngDataUrl(
  file: File,
  maxDimension = MAX_IMAGE_DIMENSION,
): Promise<{ dataUrl: string; width: number; height: number }> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error(`画像の読み込みに失敗しました: ${file.name}`));
      el.src = objectUrl;
    });
    const srcW = img.naturalWidth || img.width;
    const srcH = img.naturalHeight || img.height;
    if (srcW <= 0 || srcH <= 0) {
      throw new Error(`画像サイズが不正です: ${file.name}`);
    }
    const scale = Math.min(1, maxDimension / Math.max(srcW, srcH));
    const width = Math.max(1, Math.round(srcW * scale));
    const height = Math.max(1, Math.round(srcH * scale));
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Canvas 2D コンテキストを取得できませんでした。');
    }
    ctx.drawImage(img, 0, 0, width, height);
    return { dataUrl: canvas.toDataURL('image/png'), width, height };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export function App() {
  const [activeTab, setActiveTab] = useState<TabId>('run');
  const [theme, setTheme] = useState<ThemeMode>('light');
  const [devMode, setDevMode] = useState(false);
  const [manuscript, setManuscript] = useState('');
  const [settings, setSettings] = useState<PlannerSettings>({ ...DEFAULT_PLANNER_SETTINGS });
  const [settingsLoaded, setSettingsLoaded] = useState(false);
  const [plan, setPlan] = useState<TypingPlan | null>(null);
  const [isPlanning, setIsPlanning] = useState(false);
  const [planError, setPlanError] = useState<string | null>(null);
  const [images, setImages] = useState<ImageAsset[]>([]);
  const [imageError, setImageError] = useState<string | null>(null);
  const imagesRef = useRef<ImageAsset[]>([]);
  const imagesModifiedRef = useRef(false);

  const sw = useSwPort();
  const planner = usePlannerWorker();
  const { setImages: syncImagesToSw, portSeq } = sw;

  // Apply resolved data-theme attribute to documentElement and listen to OS theme changes in 'auto' mode
  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const applyResolvedTheme = () => {
      const resolved: 'light' | 'dark' =
        theme === 'auto' ? (media.matches ? 'dark' : 'light') : theme;
      document.documentElement.setAttribute('data-theme', resolved);
    };
    applyResolvedTheme();
    if (theme !== 'auto') return;
    media.addEventListener('change', applyResolvedTheme);
    return () => {
      media.removeEventListener('change', applyResolvedTheme);
    };
  }, [theme]);

  // Restore saved settings, devMode, manuscript, and theme from chrome.storage.local on mount
  useEffect(() => {
    let active = true;
    const loadStored = async () => {
      try {
        if (typeof chrome !== 'undefined' && chrome.storage?.local) {
          const stored = await chrome.storage.local.get([
            STORAGE_SETTINGS_KEY,
            LEGACY_STORAGE_SETTINGS_KEY_V1,
            STORAGE_DEV_MODE_KEY,
            STORAGE_MANUSCRIPT_KEY,
            STORAGE_THEME_KEY,
          ]);
          if (!active) return;
          if (stored[STORAGE_SETTINGS_KEY]) {
            setSettings(parseStoredSettingsSafely(stored[STORAGE_SETTINGS_KEY]));
          } else if (stored[LEGACY_STORAGE_SETTINGS_KEY_V1]) {
            const legacy = stored[LEGACY_STORAGE_SETTINGS_KEY_V1] as Record<string, unknown>;
            const migrated = parseStoredSettingsSafely({
              preset: legacy.preset,
              speedMultiplier: legacy.speedMultiplier,
              undoUnit: legacy.undoUnit,
              thresholdMs: legacy.thresholdMs,
              romajiStyle: legacy.romajiStyle,
              seed: legacy.seed,
              enableFormatting: legacy.enableFormatting,
            });
            setSettings(migrated);
            void chrome.storage.local
              .set({ [STORAGE_SETTINGS_KEY]: migrated })
              .then(() => chrome.storage.local.remove(LEGACY_STORAGE_SETTINGS_KEY_V1))
              .catch(() => {});
          }
          if (typeof stored[STORAGE_DEV_MODE_KEY] === 'boolean') {
            setDevMode(stored[STORAGE_DEV_MODE_KEY]);
          }
          if (typeof stored[STORAGE_MANUSCRIPT_KEY] === 'string') {
            setManuscript(stored[STORAGE_MANUSCRIPT_KEY]);
          }
          if (isThemeMode(stored[STORAGE_THEME_KEY])) {
            setTheme(stored[STORAGE_THEME_KEY]);
          }
        }
      } catch {
        // Ignore storage read errors outside extension context
      } finally {
        if (active) setSettingsLoaded(true);
      }
    };
    void loadStored();
    return () => {
      active = false;
    };
  }, []);

  // Persist settings whenever updated after initial load
  useEffect(() => {
    if (!settingsLoaded) return;
    if (typeof chrome !== 'undefined' && chrome.storage?.local) {
      void chrome.storage.local.set({ [STORAGE_SETTINGS_KEY]: settings }).catch(() => {});
    }
  }, [settings, settingsLoaded]);

  useEffect(() => {
    if (!settingsLoaded) return;
    if (typeof chrome !== 'undefined' && chrome.storage?.local) {
      void chrome.storage.local.set({ [STORAGE_DEV_MODE_KEY]: devMode }).catch(() => {});
    }
  }, [devMode, settingsLoaded]);

  useEffect(() => {
    if (!settingsLoaded) return;
    if (typeof chrome !== 'undefined' && chrome.storage?.local) {
      void chrome.storage.local.set({ [STORAGE_THEME_KEY]: theme }).catch(() => {});
    }
  }, [theme, settingsLoaded]);

  // Persist manuscript draft with a short debounce so sidepanel reopens don't lose work
  useEffect(() => {
    if (!settingsLoaded) return;
    if (typeof chrome === 'undefined' || !chrome.storage?.local) return;
    const timer = window.setTimeout(() => {
      void chrome.storage.local.set({ [STORAGE_MANUSCRIPT_KEY]: manuscript }).catch(() => {});
    }, 400);
    return () => window.clearTimeout(timer);
  }, [manuscript, settingsLoaded]);

  useEffect(() => {
    if (portSeq > 0 && (imagesModifiedRef.current || images.length > 0)) {
      syncImagesToSw(images);
    }
  }, [images, portSeq, syncImagesToSw]);

  const handleAddImages = async (files: FileList | File[]): Promise<ImageAsset[]> => {
    setImageError(null);
    const imageFiles = Array.from(files).filter((f) => f.type.startsWith('image/'));
    if (imageFiles.length === 0) return [];

    const rendered: Array<{ file: File; dataUrl: string; width: number; height: number }> = [];
    try {
      for (const file of imageFiles) {
        const res = await renderImageToPngDataUrl(file);
        rendered.push({ file, ...res });
      }
    } catch (err) {
      setImageError(err instanceof Error ? err.message : String(err));
      return [];
    }

    const existingIds = new Set(imagesRef.current.map((img) => img.id));
    let nextNum = 1;
    const added: ImageAsset[] = [];
    for (const item of rendered) {
      while (existingIds.has(`img:${nextNum}`)) {
        nextNum += 1;
      }
      const id = `img:${nextNum}`;
      existingIds.add(id);
      nextNum += 1;
      added.push({
        id,
        name: item.file.name,
        dataUrl: item.dataUrl,
        width: item.width,
        height: item.height,
      });
    }

    const nextAll = [...imagesRef.current, ...added];
    imagesModifiedRef.current = true;
    imagesRef.current = nextAll;
    setImages(nextAll);
    return added;
  };

  const handleRemoveImage = (id: string) => {
    setImageError(null);
    const nextAll = imagesRef.current.filter((img) => img.id !== id);
    imagesModifiedRef.current = true;
    imagesRef.current = nextAll;
    setImages(nextAll);
  };

  const updateSettings = (patch: Partial<PlannerSettings>) => {
    setSettings((prev) => ({ ...prev, ...patch }));
  };

  const resetSettings = () => {
    setSettings({ ...DEFAULT_PLANNER_SETTINGS });
  };

  const handleBuildPlan = async () => {
    setIsPlanning(true);
    setPlanError(null);
    try {
      const built = await planner.buildPlanAsync(manuscript, settings);
      setPlan(built);
      sw.loadPlan(built);
    } catch (err) {
      setPlanError(err instanceof Error ? err.message : String(err));
    } finally {
      setIsPlanning(false);
    }
  };

  const handleApplyEditedUnits = async (units: PlanUnit[]) => {
    setIsPlanning(true);
    setPlanError(null);
    try {
      const rebuilt = await planner.rebuildFromUnitsAsync(manuscript, units, settings);
      setPlan(rebuilt);
      sw.loadPlan(rebuilt);
    } catch (err) {
      setPlanError(err instanceof Error ? err.message : String(err));
    } finally {
      setIsPlanning(false);
    }
  };

  const handleImportPlan = (imported: TypingPlan) => {
    setPlan(imported);
    setSettings(imported.settings);
    sw.loadPlan(imported);
  };

  const handleApplyMeasuredThreshold = (thresholdMs: number) => {
    updateSettings({ thresholdMs });
    setActiveTab('run');
  };

  const handleDevModeChange = (next: boolean) => {
    setDevMode(next);
    if (!next && activeTab === 'lab') {
      setActiveTab('run');
    }
  };

  const isPlanStale = useMemo(() => {
    if (!plan) return false;
    const currentHash = hashTextHex(normalizeLineEndings(manuscript));
    if (manuscript.length > 0 && currentHash !== plan.sourceHash) {
      return true;
    }
    return JSON.stringify(plan.settings) !== JSON.stringify(settings);
  }, [plan, manuscript, settings]);

  const phase = sw.swState?.player.phase ?? 'idle';
  const isRunning = phase === 'running' || phase === 'countdown';
  const reviewCount = plan ? plan.units.filter((u) => u.needsReview).length : 0;
  const globalError = sw.lastError ?? planError ?? planner.workerError ?? imageError;

  const nextTheme = THEME_NEXT[theme];

  return (
    <div className="app">
      <header className="header">
        <div className="brand">
          <svg className="brand-mark" width="20" height="20" viewBox="0 0 128 128" fill="none" aria-hidden="true">
            <path fill="var(--logo-secondary)" d="M46 109 C66 111 76 99 79 76 L86 28 L116 14 L108 80 C105 100 96 110 80 114 L52 119 Z" />
            <path fill="var(--logo-primary)" d="M12 34 L45 20 L44 70 C43 87 51 99 66 101 C72 102 77 101 82 99 C76 107 62 118 50 118 C28 118 13 101 13 78 Z" />
            <path fill="var(--accent)" d="M86 28 L116 14 L114 29 L84 43 Z" />
          </svg>
          <h1>Utsushi</h1>
          <span className="ver">{EXTENSION_VERSION}</span>
        </div>

        <button
          type="button"
          className="theme-btn"
          onClick={() => setTheme(nextTheme)}
          title={`現在の外観: ${THEME_LABELS[theme]}（クリックで「${THEME_LABELS[nextTheme]}」へ切替）`}
        >
          <ThemeIcon mode={theme} />
          <span>{THEME_LABELS[theme]}</span>
        </button>
      </header>

      <nav className="tabs" aria-label="メインメニュー">
        <button
          type="button"
          className={`tab-btn ${activeTab === 'run' ? 'active' : ''}`}
          onClick={() => setActiveTab('run')}
        >
          原稿
        </button>
        <button
          type="button"
          className={`tab-btn ${activeTab === 'preview' ? 'active' : ''}`}
          onClick={() => setActiveTab('preview')}
        >
          読み確認
          {reviewCount > 0 && <span className="tab-count">{reviewCount}</span>}
        </button>
        <button
          type="button"
          className={`tab-btn ${activeTab === 'settings' ? 'active' : ''}`}
          onClick={() => setActiveTab('settings')}
        >
          設定
        </button>
        {devMode && (
          <button
            type="button"
            className={`tab-btn ${activeTab === 'lab' ? 'active' : ''}`}
            onClick={() => setActiveTab('lab')}
          >
            検証
          </button>
        )}
      </nav>

      {activeTab === 'run' ? (
        <RunView
          manuscript={manuscript}
          onManuscriptChange={setManuscript}
          settings={settings}
          onSettingsChange={updateSettings}
          images={images}
          onAddImages={handleAddImages}
          onRemoveImage={handleRemoveImage}
          plan={plan}
          isPlanStale={isPlanStale}
          dictStatus={planner.dictStatus}
          isPlanning={isPlanning}
          onBuildPlan={() => void handleBuildPlan()}
          onOpenPreview={() => setActiveTab('preview')}
          swState={sw.swState}
          onAttach={sw.attachActiveDocsTab}
          onDetach={sw.detach}
          onStart={() => sw.start(plan ?? undefined, 3)}
          onPause={sw.pause}
          onResume={sw.resume}
          onStop={sw.stop}
          globalError={globalError}
        />
      ) : (
        <main className="main">
          {globalError && <div className="alert err">{globalError}</div>}

          {activeTab === 'preview' && (
            <PreviewView
              plan={plan}
              images={images}
              onApplyEditedUnits={(units) => void handleApplyEditedUnits(units)}
              onImportPlan={handleImportPlan}
              disabled={isRunning || isPlanning}
            />
          )}

          {activeTab === 'settings' && (
            <SettingsView
              settings={settings}
              onSettingsChange={updateSettings}
              onResetSettings={resetSettings}
              disabled={isRunning}
              autoPauseOnBlur={sw.swState?.autoPauseOnBlur ?? true}
              onToggleAutoPause={sw.setAutoPauseOnBlur}
              theme={theme}
              onThemeChange={setTheme}
              dictStatus={planner.dictStatus}
              onReleaseDictMemory={planner.releaseDictionaryMemory}
              devMode={devMode}
              onDevModeChange={handleDevModeChange}
            />
          )}

          {activeTab === 'lab' && devMode && (
            <LabView
              swState={sw.swState}
              labResults={sw.labResults}
              thresholdResult={sw.thresholdResult}
              logs={sw.logs}
              onSetProfile={sw.setProfile}
              onRunScenario={sw.runLabScenario}
              onMeasureThresholdAuto={sw.measureThresholdAuto}
              onApplyMeasuredThreshold={handleApplyMeasuredThreshold}
              onRequestLogs={sw.requestLogs}
              onClearLogs={sw.clearLogs}
            />
          )}
        </main>
      )}
    </div>
  );
}
