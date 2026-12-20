import { memo, useMemo, useRef, useState } from 'react';
import {
  parseAndNormalizePlan,
  type PlanUnit,
  type TypingPlan,
  type UnitKind,
} from '../../planner/schema';
import type { ImageAsset } from '../../shared/protocol';

interface PreviewViewProps {
  plan: TypingPlan | null;
  images?: ImageAsset[];
  onApplyEditedUnits: (units: PlanUnit[]) => void;
  onImportPlan: (plan: TypingPlan) => void;
  disabled: boolean;
}

type FilterMode = 'all' | 'ime' | 'format' | 'review';

const KIND_LABELS: Record<UnitKind, { label: string; tone: string }> = {
  ime: { label: '変換', tone: 'accent' },
  punct: { label: '句読点', tone: '' },
  newline: { label: '改行', tone: '' },
  direct: { label: '直接', tone: '' },
  space: { label: '空白', tone: '' },
  fallback: { label: 'そのまま', tone: '' },
  format: { label: '書式', tone: 'ok' },
};

export const PreviewView = memo(function PreviewView({
  plan,
  images,
  onApplyEditedUnits,
  onImportPlan,
  disabled,
}: PreviewViewProps) {
  const [draftReadings, setDraftReadings] = useState<Record<number, string>>({});
  const [filter, setFilter] = useState<FilterMode>('all');
  const [importError, setImportError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const imagesById = useMemo(() => {
    const map = new Map<string, ImageAsset>();
    if (images) {
      for (const img of images) {
        map.set(img.id, img);
      }
    }
    return map;
  }, [images]);

  const handleDownloadJson = () => {
    if (!plan) return;
    const blob = new Blob([JSON.stringify(plan, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `utsushi-plan-${plan.sourceHash}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportFile = async (file: File) => {
    setImportError(null);
    try {
      const text = await file.text();
      const parsed = parseAndNormalizePlan(JSON.parse(text));
      setDraftReadings({});
      onImportPlan(parsed);
    } catch (err) {
      setImportError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleApplyReadings = () => {
    if (!plan) return;
    const updatedUnits: PlanUnit[] = plan.units.map((u) => {
      const edited = draftReadings[u.id];
      if (edited === undefined) return u;
      const trimmed = edited.trim();
      if (!trimmed) return u;
      return {
        ...u,
        kind: 'ime',
        reading: trimmed,
        readingSource: 'user',
        needsReview: false,
      };
    });
    setDraftReadings({});
    onApplyEditedUnits(updatedUnits);
  };

  const counts = useMemo(() => {
    if (!plan) return { all: 0, ime: 0, format: 0, review: 0 };
    return {
      all: plan.units.length,
      ime: plan.units.filter((u) => u.kind === 'ime').length,
      format: plan.units.filter((u) => u.kind === 'format').length,
      review: plan.units.filter((u) => u.needsReview).length,
    };
  }, [plan]);

  const visibleUnits = useMemo(() => {
    if (!plan) return [];
    if (filter === 'ime') return plan.units.filter((u) => u.kind === 'ime');
    if (filter === 'format') return plan.units.filter((u) => u.kind === 'format');
    if (filter === 'review') return plan.units.filter((u) => u.needsReview);
    return plan.units;
  }, [plan, filter]);

  const editCount = Object.keys(draftReadings).length;

  return (
    <section className="zone-card">
      <div className="zone-header">
        <h2 className="zone-title">読みの確認・修正</h2>
        <div className="row" style={{ gap: 6 }}>
          <button type="button" className="small" onClick={handleDownloadJson} disabled={!plan}>
            JSON 保存
          </button>
          <button
            type="button"
            className="small"
            onClick={() => fileInputRef.current?.click()}
            disabled={disabled}
          >
            JSON 読込
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            style={{ display: 'none' }}
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void handleImportFile(f);
              e.target.value = '';
            }}
          />
        </div>
      </div>

      {importError && <div className="alert err">JSON 読み込みエラー: {importError}</div>}

      {!plan ? (
        <div className="muted">
          まだ入力の準備ができていません。「原稿」タブで原稿を入力して「入力の準備をする」を押すか、JSON を読み込んでください。
        </div>
      ) : (
        <>
          <div className="filter-bar">
            <button
              type="button"
              className={`filter-chip ${filter === 'all' ? 'active' : ''}`}
              onClick={() => setFilter('all')}
            >
              すべて ({counts.all})
            </button>
            <button
              type="button"
              className={`filter-chip ${filter === 'ime' ? 'active' : ''}`}
              onClick={() => setFilter('ime')}
            >
              変換あり ({counts.ime})
            </button>
            {counts.format > 0 && (
              <button
                type="button"
                className={`filter-chip ${filter === 'format' ? 'active' : ''}`}
                onClick={() => setFilter('format')}
              >
                書式 ({counts.format})
              </button>
            )}
            <button
              type="button"
              className={`filter-chip ${filter === 'review' ? 'active' : ''}`}
              onClick={() => setFilter('review')}
            >
              要確認 ({counts.review})
            </button>
          </div>

          <div className="muted">
            語ごとに乱数が独立しているため、1 か所の読みを直しても他の箇所の入力タイミングは変わりません。
          </div>

          {editCount > 0 && (
            <div className="row">
              <button
                type="button"
                className="primary"
                style={{ flex: 1 }}
                onClick={handleApplyReadings}
                disabled={disabled}
              >
                変更を反映（{editCount}件）
              </button>
              <button
                type="button"
                className="small"
                onClick={() => setDraftReadings({})}
                disabled={disabled}
              >
                取消
              </button>
            </div>
          )}

          {visibleUnits.length === 0 ? (
            <div className="alert ok">該当する項目はありません。</div>
          ) : (
            <div className="unit-list">
              {visibleUnits.map((unit) => {
                const value = draftReadings[unit.id] ?? unit.reading;
                const isEditable =
                  unit.kind === 'ime' || unit.kind === 'fallback' || unit.kind === 'punct';
                const kindMeta = KIND_LABELS[unit.kind];
                const imageAction = unit.action?.kind === 'insertImage' ? unit.action : null;
                const registeredImg = imageAction ? imagesById.get(imageAction.imageId) : undefined;
                return (
                  <div
                    key={unit.id}
                    className={`unit-item ${unit.needsReview ? 'review' : ''}`}
                  >
                    <div className="row-between">
                      <span className="row" style={{ gap: 6 }}>
                        {(unit.action?.kind === 'textColor' ||
                          unit.action?.kind === 'cellBgColor' ||
                          (unit.action?.kind === 'highlightColor' &&
                            unit.action.color !== null)) && (
                          <span
                            className="color-swatch"
                            style={{ background: unit.action.color ?? 'transparent' }}
                          />
                        )}
                        {registeredImg && (
                          <img
                            className="preview-image-thumb"
                            src={registeredImg.dataUrl}
                            alt={registeredImg.name}
                          />
                        )}
                        <strong>
                          {unit.surface === '\n'
                            ? '↵ 改行'
                            : unit.kind === 'space'
                              ? `␣ 空白 (${unit.surface.length})`
                              : unit.surface}
                        </strong>
                      </span>
                      <div className="row" style={{ gap: 4 }}>
                        <span className={`badge ${kindMeta.tone}`}>{kindMeta.label}</span>
                        {imageAction && images && !registeredImg && (
                          <span className="badge warn">未登録</span>
                        )}
                        {unit.needsReview && <span className="badge warn">要確認</span>}
                        {unit.readingSource === 'user' && <span className="badge ok">手動</span>}
                      </div>
                    </div>
                    {isEditable && (
                      <input
                        type="text"
                        value={value}
                        placeholder="読み（ひらがな）を入力すると変換経由で入力されます"
                        disabled={disabled}
                        onChange={(e) =>
                          setDraftReadings((prev) => ({
                            ...prev,
                            [unit.id]: e.target.value,
                          }))
                        }
                      />
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}
    </section>
  );
});
