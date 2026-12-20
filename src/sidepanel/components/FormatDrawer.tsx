import {
  DOCS_BG_COLOR_PRESETS,
  DOCS_COLOR_PRESETS,
  DOCS_HIGHLIGHT_COLOR_PRESETS,
  FONT_SIZE_PRESETS,
} from '../../planner/formatting';
import type { TextAlign } from '../../planner/schema';
import type { ImageAsset } from '../../shared/protocol';

const HEADING_TOOLBAR_ITEMS: Array<{ label: string; prefix: string; title: string }> = [
  { label: 'タイトル', prefix: '#! ', title: '現在の行を「タイトル」にする (#! )' },
  { label: 'サブ', prefix: '##! ', title: '現在の行を「サブタイトル」にする (##! )' },
  { label: 'H1', prefix: '# ', title: '現在の行を「見出し 1」にする (# )' },
  { label: 'H2', prefix: '## ', title: '現在の行を「見出し 2」にする (## )' },
  { label: 'H3', prefix: '### ', title: '現在の行を「見出し 3」にする (### )' },
  { label: 'H4', prefix: '#### ', title: '現在の行を「見出し 4」にする (#### )' },
];

interface FormatDrawerProps {
  isRunning: boolean;
  images: ImageAsset[];
  inlineColorHex: string;
  onInlineColorHexChange: (hex: string) => void;
  highlightColorHex: string;
  onHighlightColorHexChange: (hex: string) => void;
  fontSizePt: number;
  onFontSizePtChange: (pt: number) => void;
  bgColorHex: string;
  onBgColorHexChange: (hex: string) => void;
  onApplyLinePrefix: (prefix: string) => void;
  onApplyAlign: (align: TextAlign) => void;
  onApplyWrapTag: (openTag: string, closeTag: string, defaultInner: string) => void;
  onApplyListPrefix: (prefix: '- ' | '1. ') => void;
  onInsertTable: () => void;
  onApplyCellBg: () => void;
  onInsertImage: () => void;
  onApplyLink: () => void;
  onApplyComment: () => void;
}

export function FormatDrawer({
  isRunning,
  images,
  inlineColorHex,
  onInlineColorHexChange,
  highlightColorHex,
  onHighlightColorHexChange,
  fontSizePt,
  onFontSizePtChange,
  bgColorHex,
  onBgColorHexChange,
  onApplyLinePrefix,
  onApplyAlign,
  onApplyWrapTag,
  onApplyListPrefix,
  onInsertTable,
  onApplyCellBg,
  onInsertImage,
  onApplyLink,
  onApplyComment,
}: FormatDrawerProps) {
  return (
    <div className="format-drawer" aria-label="書式挿入パネル">
      <div className="format-row">
        <span className="format-row-label">見出し・配置</span>
        <div className="format-row-controls">
          <span className="fmt-group">
            {HEADING_TOOLBAR_ITEMS.map((item) => (
              <button
                key={item.label}
                type="button"
                className="fmt-btn"
                title={item.title}
                disabled={isRunning}
                onClick={() => onApplyLinePrefix(item.prefix)}
              >
                {item.label}
              </button>
            ))}
          </span>
          <span className="fmt-pair" aria-label="配置">
            <button
              type="button"
              className="fmt-btn"
              title="現在の行・セルを左揃え ({align:left})"
              disabled={isRunning}
              onClick={() => onApplyAlign('left')}
            >
              左
            </button>
            <button
              type="button"
              className="fmt-btn"
              title="現在の行・セルを中央揃え ({align:center})"
              disabled={isRunning}
              onClick={() => onApplyAlign('center')}
            >
              中
            </button>
            <button
              type="button"
              className="fmt-btn"
              title="現在の行・セルを右揃え ({align:right})"
              disabled={isRunning}
              onClick={() => onApplyAlign('right')}
            >
              右
            </button>
            <button
              type="button"
              className="fmt-btn"
              title="現在の行・セルを両端揃え ({align:justify})"
              disabled={isRunning}
              onClick={() => onApplyAlign('justify')}
            >
              両
            </button>
          </span>
        </div>
      </div>

      <div className="format-row">
        <span className="format-row-label">文字装飾</span>
        <div className="format-row-controls">
          <span className="fmt-pair" aria-label="基本装飾">
            <button
              type="button"
              className="fmt-btn fmt-btn-b"
              title="太字 (**...**)"
              disabled={isRunning}
              onClick={() => onApplyWrapTag('**', '**', '太字')}
            >
              B
            </button>
            <button
              type="button"
              className="fmt-btn fmt-btn-i"
              title="斜体 (*...*)"
              disabled={isRunning}
              onClick={() => onApplyWrapTag('*', '*', '斜体')}
            >
              I
            </button>
            <button
              type="button"
              className="fmt-btn fmt-btn-u"
              title="下線 (++...++)"
              disabled={isRunning}
              onClick={() => onApplyWrapTag('++', '++', '下線')}
            >
              U
            </button>
            <button
              type="button"
              className="fmt-btn fmt-btn-s"
              title="打ち消し線 (~~...~~)"
              disabled={isRunning}
              onClick={() => onApplyWrapTag('~~', '~~', '打ち消し線')}
            >
              S
            </button>
          </span>
          <span className="fmt-pair">
            <select
              className="fmt-select"
              aria-label="文字色"
              value={inlineColorHex}
              onChange={(e) => onInlineColorHexChange(e.target.value)}
              disabled={isRunning}
            >
              {DOCS_COLOR_PRESETS.map((c) => (
                <option key={c.hex} value={c.hex}>
                  {c.label}
                </option>
              ))}
            </select>
            <button
              type="button"
              className="fmt-btn"
              title="文字色タグを挿入"
              disabled={isRunning}
              onClick={() =>
                onApplyWrapTag(`{color:${inlineColorHex}}`, '{/color}', '色付きテキスト')
              }
            >
              <span className="color-swatch" style={{ background: inlineColorHex }} />色
            </button>
          </span>
          <span className="fmt-pair">
            <select
              className="fmt-select"
              aria-label="ハイライト色"
              value={highlightColorHex}
              onChange={(e) => onHighlightColorHexChange(e.target.value)}
              disabled={isRunning}
            >
              {DOCS_HIGHLIGHT_COLOR_PRESETS.map((c) => (
                <option key={c.hex} value={c.hex}>
                  {c.label}
                </option>
              ))}
            </select>
            <button
              type="button"
              className="fmt-btn"
              title="ハイライトタグ {hl:...} を挿入"
              disabled={isRunning}
              onClick={() => onApplyWrapTag(`{hl:${highlightColorHex}}`, '{/hl}', 'ハイライト')}
            >
              <span className="color-swatch" style={{ background: highlightColorHex }} />
              蛍光
            </button>
          </span>
          <span className="fmt-pair">
            <select
              className="fmt-select"
              aria-label="文字サイズ"
              value={fontSizePt}
              onChange={(e) => onFontSizePtChange(Number(e.target.value))}
              disabled={isRunning}
            >
              {FONT_SIZE_PRESETS.map((pt) => (
                <option key={pt} value={pt}>
                  {pt}pt
                </option>
              ))}
            </select>
            <button
              type="button"
              className="fmt-btn"
              title="文字サイズタグ {size:...} を挿入"
              disabled={isRunning}
              onClick={() => onApplyWrapTag(`{size:${fontSizePt}}`, '{/size}', 'サイズ変更')}
            >
              サイズ
            </button>
          </span>
        </div>
      </div>

      <div className="format-row">
        <span className="format-row-label">リスト・表</span>
        <div className="format-row-controls">
          <span className="fmt-pair">
            <button
              type="button"
              className="fmt-btn"
              title="箇条書きリスト (- )"
              disabled={isRunning}
              onClick={() => onApplyListPrefix('- ')}
            >
              箇条書き
            </button>
            <button
              type="button"
              className="fmt-btn"
              title="番号付きリスト (1. )"
              disabled={isRunning}
              onClick={() => onApplyListPrefix('1. ')}
            >
              番号
            </button>
          </span>
          <button
            type="button"
            className="fmt-btn"
            title="3×2 の表テンプレートを挿入"
            disabled={isRunning}
            onClick={onInsertTable}
          >
            表
          </button>
          <span className="fmt-pair">
            <select
              className="fmt-select"
              aria-label="セル背景色"
              value={bgColorHex}
              onChange={(e) => onBgColorHexChange(e.target.value)}
              disabled={isRunning}
            >
              {DOCS_BG_COLOR_PRESETS.map((c) => (
                <option key={c.hex} value={c.hex}>
                  {c.label}
                </option>
              ))}
            </select>
            <button
              type="button"
              className="fmt-btn"
              title="セル背景色タグ {bg:...} を挿入"
              disabled={isRunning}
              onClick={onApplyCellBg}
            >
              <span className="color-swatch" style={{ background: bgColorHex }} />
              セル背景
            </button>
          </span>
        </div>
      </div>

      <div className="format-row">
        <span className="format-row-label">挿入</span>
        <div className="format-row-controls">
          <button
            type="button"
            className="fmt-btn"
            title={
              images.length > 0
                ? `登録済みの画像（${images[images.length - 1].id}）を挿入`
                : '画像を選択して登録・挿入'
            }
            disabled={isRunning}
            onClick={onInsertImage}
          >
            画像
          </button>
          <button
            type="button"
            className="fmt-btn"
            title="リンク [表示名](URL) を挿入"
            disabled={isRunning}
            onClick={onApplyLink}
          >
            リンク
          </button>
          <button
            type="button"
            className="fmt-btn"
            title="コメント {comment:...} を挿入"
            disabled={isRunning}
            onClick={onApplyComment}
          >
            コメント
          </button>
        </div>
      </div>
    </div>
  );
}
