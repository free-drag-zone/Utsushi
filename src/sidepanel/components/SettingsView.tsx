import {
  DOCS_BG_COLOR_PRESETS,
  DOCS_COLOR_PRESETS,
  FONT_SIZE_PRESETS,
  PARAGRAPH_STYLE_LABELS,
} from '../../planner/formatting';
import type {
  ParagraphStyle,
  PlannerSettings,
  StyleColorMap,
  TextAlign,
} from '../../planner/schema';
import type { DictStatus } from '../hooks/usePlannerWorker';

export type ThemeMode = 'light' | 'dark' | 'auto';

interface SettingsViewProps {
  settings: PlannerSettings;
  onSettingsChange: (patch: Partial<PlannerSettings>) => void;
  onResetSettings: () => void;
  disabled: boolean;
  autoPauseOnBlur: boolean;
  onToggleAutoPause: (enabled: boolean) => void;
  theme: ThemeMode;
  onThemeChange: (theme: ThemeMode) => void;
  dictStatus: DictStatus;
  onReleaseDictMemory: () => void;
  devMode: boolean;
  onDevModeChange: (enabled: boolean) => void;
}

const STYLE_ORDER: ParagraphStyle[] = [
  'title',
  'subtitle',
  'heading1',
  'heading2',
  'heading3',
  'heading4',
  'normal',
];

const THEME_OPTIONS: Array<{ value: ThemeMode; label: string }> = [
  { value: 'light', label: 'ライト' },
  { value: 'dark', label: 'ダーク' },
  { value: 'auto', label: '自動' },
];

export function SettingsView({
  settings,
  onSettingsChange,
  onResetSettings,
  disabled,
  autoPauseOnBlur,
  onToggleAutoPause,
  theme,
  onThemeChange,
  dictStatus,
  onReleaseDictMemory,
  devMode,
  onDevModeChange,
}: SettingsViewProps) {
  const updateStyleColor = (style: ParagraphStyle, hex: string | null) => {
    const nextColors: StyleColorMap = {
      ...settings.styleColors,
      [style]: hex,
    };
    onSettingsChange({ styleColors: nextColors });
  };

  const isDefaultBlackPreset =
    settings.styleColors.subtitle === '#000000' &&
    settings.styleColors.heading3 === '#000000' &&
    settings.styleColors.heading4 === '#000000' &&
    (settings.styleColors.normal === null || settings.styleColors.normal === '#000000') &&
    (settings.styleColors.title === null || settings.styleColors.title === '#000000') &&
    (settings.styleColors.heading1 === null || settings.styleColors.heading1 === '#000000') &&
    (settings.styleColors.heading2 === null || settings.styleColors.heading2 === '#000000');
  const isAllOriginalPreset = STYLE_ORDER.every((s) => settings.styleColors[s] === null);

  return (
    <>
      <section className="zone-card">
        <div className="zone-header">
          <h2 className="zone-title">入力の動作</h2>
        </div>

        <label className="field">
          Undo の区切り単位
          <select
            value={settings.undoUnit}
            onChange={(e) =>
              onSettingsChange({ undoUnit: e.target.value as PlannerSettings['undoUnit'] })
            }
            disabled={disabled}
          >
            <option value="sentence">文ごと（おすすめ）</option>
            <option value="comma">読点ごと</option>
            <option value="unit">変換単位ごと</option>
          </select>
        </label>

        <label className="checkbox">
          <input
            type="checkbox"
            checked={autoPauseOnBlur}
            onChange={(e) => onToggleAutoPause(e.target.checked)}
          />
          <span>別タブへ切り替えたら自動一時停止</span>
        </label>

        <details className="disclosure">
          <summary>詳細設定（速度倍率・区切り時間 T・ローマ字・シード）</summary>
          <div className="disclosure-body">
            <div className="grid-2">
              <label className="field">
                <span className="tabular">速度倍率（×{settings.speedMultiplier.toFixed(1)}）</span>
                <input
                  type="number"
                  min={0.25}
                  max={4}
                  step={0.1}
                  value={settings.speedMultiplier}
                  onChange={(e) =>
                    onSettingsChange({
                      speedMultiplier: Math.min(4, Math.max(0.25, Number(e.target.value) || 1)),
                    })
                  }
                  disabled={disabled}
                />
              </label>
              <label className="field">
                <span>区切り時間 T (ms)</span>
                <input
                  type="number"
                  min={200}
                  max={10000}
                  step={50}
                  value={settings.thresholdMs}
                  onChange={(e) =>
                    onSettingsChange({
                      thresholdMs: Math.min(
                        10000,
                        Math.max(200, Math.round(Number(e.target.value) || 1850)),
                      ),
                    })
                  }
                  disabled={disabled}
                />
              </label>
              <label className="field">
                <span>ローマ字の綴り</span>
                <select
                  value={settings.romajiStyle}
                  onChange={(e) =>
                    onSettingsChange({
                      romajiStyle: e.target.value as PlannerSettings['romajiStyle'],
                    })
                  }
                  disabled={disabled}
                >
                  <option value="kunrei">訓令式（si / tu / hu / zi）</option>
                  <option value="hepburn">ヘボン式（shi / tsu / fu / ji）</option>
                </select>
              </label>
              <label className="field">
                <span>乱数シード</span>
                <input
                  type="number"
                  value={settings.seed}
                  step={1}
                  onChange={(e) =>
                    onSettingsChange({ seed: Math.trunc(Number(e.target.value)) || 0 })
                  }
                  disabled={disabled}
                />
              </label>
            </div>
          </div>
        </details>
      </section>

      <section className="zone-card">
        <div className="zone-header">
          <h2 className="zone-title">見出し・表・画像の既定書式</h2>
        </div>

        <label className="checkbox">
          <input
            type="checkbox"
            checked={settings.enableFormatting}
            onChange={(e) => onSettingsChange({ enableFormatting: e.target.checked })}
            disabled={disabled}
          />
          <span>見出し・文字装飾・リスト・表・画像・リンク・コメントを Docs に自動適用する</span>
        </label>

        {settings.enableFormatting && (
          <>
            <div className="divider" />

            <label className="checkbox">
              <input
                type="checkbox"
                checked={settings.tableHeaderBold}
                onChange={(e) => onSettingsChange({ tableHeaderBold: e.target.checked })}
                disabled={disabled}
              />
              <span>表の 1 行目（ヘッダー）を自動で太字にする</span>
            </label>

            <div className="grid-2">
              <label className="field">
                <span>表ヘッダーの配置</span>
                <select
                  value={settings.tableHeaderAlign ?? ''}
                  onChange={(e) =>
                    onSettingsChange({
                      tableHeaderAlign: (e.target.value || null) as TextAlign | null,
                    })
                  }
                  disabled={disabled}
                >
                  <option value="">列指定のまま</option>
                  <option value="center">中央揃え</option>
                  <option value="left">左揃え</option>
                  <option value="right">右揃え</option>
                </select>
              </label>
              <label className="field">
                <span className="row" style={{ gap: 4 }}>
                  {settings.tableHeaderBgColor && (
                    <span
                      className="color-swatch"
                      style={{ background: settings.tableHeaderBgColor }}
                    />
                  )}
                  表ヘッダーの背景色
                </span>
                <select
                  value={settings.tableHeaderBgColor ?? ''}
                  onChange={(e) =>
                    onSettingsChange({ tableHeaderBgColor: e.target.value || null })
                  }
                  disabled={disabled}
                >
                  <option value="">なし</option>
                  {DOCS_BG_COLOR_PRESETS.map((c) => (
                    <option key={c.hex} value={c.hex}>
                      {c.label}（{c.hex}）
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <div className="grid-2">
              <label className="field">
                <span>画像の既定配置</span>
                <select
                  value={settings.imageDefaultAlign ?? ''}
                  onChange={(e) =>
                    onSettingsChange({
                      imageDefaultAlign: (e.target.value || null) as TextAlign | null,
                    })
                  }
                  disabled={disabled}
                >
                  <option value="">左揃え（元のまま）</option>
                  <option value="center">中央揃え</option>
                  <option value="right">右揃え</option>
                </select>
              </label>
              <label className="field">
                <span>既定の文字サイズ</span>
                <select
                  value={settings.defaultFontSize}
                  onChange={(e) =>
                    onSettingsChange({ defaultFontSize: Number(e.target.value) || 11 })
                  }
                  disabled={disabled}
                >
                  {FONT_SIZE_PRESETS.map((pt) => (
                    <option key={pt} value={pt}>
                      {pt}pt{pt === 11 ? '（既定）' : ''}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <div className="divider" />

            <div className="section-label">スタイル別の文字色</div>
            <div className="row" style={{ gap: 6 }}>
              <button
                type="button"
                className={`small ${isDefaultBlackPreset ? 'secondary-active' : ''}`}
                disabled={disabled}
                onClick={() =>
                  onSettingsChange({
                    styleColors: {
                      normal: null,
                      title: null,
                      subtitle: '#000000',
                      heading1: null,
                      heading2: null,
                      heading3: '#000000',
                      heading4: '#000000',
                    },
                  })
                }
              >
                すべて黒（既定）
              </button>
              <button
                type="button"
                className={`small ${isAllOriginalPreset ? 'secondary-active' : ''}`}
                disabled={disabled}
                onClick={() =>
                  onSettingsChange({
                    styleColors: {
                      normal: null,
                      title: null,
                      subtitle: null,
                      heading1: null,
                      heading2: null,
                      heading3: null,
                      heading4: null,
                    },
                  })
                }
              >
                すべて元のまま
              </button>
            </div>

            <div className="grid-2">
              {STYLE_ORDER.map((style) => (
                <label key={style} className="field">
                  <span className="row" style={{ gap: 4 }}>
                    {settings.styleColors[style] && (
                      <span
                        className="color-swatch"
                        style={{ background: settings.styleColors[style]! }}
                      />
                    )}
                    {PARAGRAPH_STYLE_LABELS[style]}
                  </span>
                  <select
                    value={settings.styleColors[style] ?? ''}
                    onChange={(e) => updateStyleColor(style, e.target.value || null)}
                    disabled={disabled}
                  >
                    <option value="">元のまま</option>
                    {DOCS_COLOR_PRESETS.map((c) => (
                      <option key={c.hex} value={c.hex}>
                        {c.label}（{c.hex}）
                      </option>
                    ))}
                  </select>
                </label>
              ))}
            </div>
            <div className="muted">
              タイトル・サブタイトルおよび文字色の変更は、Google ドキュメント上部のツールバーが表示されている状態で動作します。
            </div>
          </>
        )}
      </section>

      <section className="zone-card">
        <div className="zone-header">
          <h2 className="zone-title">Google ドキュメント側の推奨設定</h2>
        </div>
        <div className="muted">
          自動変換による意図しない書式崩れを防ぐため、Google ドキュメントの「ツール → 設定」で以下の項目をオフにしておくことをおすすめします。
        </div>
        <ul className="checklist">
          <li>自動的にリストを検出</li>
          <li>マークダウンを有効にする</li>
          <li>スマート クォートを使用</li>
          <li>リンクを自動的に検出する</li>
          <li>自動的にスペルを修正する</li>
          <li>スマート作成の候補を表示する</li>
        </ul>
      </section>

      <section className="zone-card">
        <div className="zone-header">
          <h2 className="zone-title">外観・メンテナンス</h2>
        </div>

        <div className="zone">
          <span className="section-label">テーマ</span>
          <div className="segmented" role="radiogroup" aria-label="テーマ選択">
            {THEME_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                className={`seg-btn ${theme === opt.value ? 'active' : ''}`}
                onClick={() => onThemeChange(opt.value)}
              >
                <span>{opt.label}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="row" style={{ gap: 6 }}>
          <button
            type="button"
            className="small"
            onClick={onResetSettings}
            disabled={disabled}
          >
            設定を既定値に戻す
          </button>
          {dictStatus === 'ready' && (
            <button
              type="button"
              className="small"
              onClick={onReleaseDictMemory}
              title="形態素解析ワーカーを終了してメモリを解放します"
            >
              辞書メモリを解放
            </button>
          )}
        </div>

        <div className="divider" />

        <div className="section-label">開発者向け</div>
        <label className="checkbox">
          <input
            type="checkbox"
            checked={devMode}
            onChange={(e) => onDevModeChange(e.target.checked)}
          />
          <span>開発者向け検証タブを表示</span>
        </label>
      </section>
    </>
  );
}
