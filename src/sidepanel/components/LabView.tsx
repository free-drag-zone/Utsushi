import { useMemo, useState } from 'react';
import { buildLabScenarios } from '../../lab/scenarios';
import type { CdpProfile, TypingPlan } from '../../planner/schema';
import type { CdpLogEntry } from '../../player/transport';
import type {
  LabAutoCheckResult,
  SwStatusState,
  ThresholdMeasureResult,
} from '../../shared/protocol';

interface LabViewProps {
  swState: SwStatusState | null;
  labResults: Record<string, LabAutoCheckResult>;
  thresholdResult: ThresholdMeasureResult | null;
  logs: CdpLogEntry[];
  onSetProfile: (profile: CdpProfile) => void;
  onRunScenario: (
    scenarioId: string,
    plan: TypingPlan,
    expectedAppendedText: string,
    verifyExport: boolean,
  ) => void;
  onMeasureThresholdAuto: (minMs: number, maxMs: number, steps: number) => void;
  onApplyMeasuredThreshold: (thresholdMs: number) => void;
  onRequestLogs: () => void;
  onClearLogs: () => void;
}

interface ManualRecord {
  status: 'unset' | 'ok' | 'ng';
  note: string;
}

export function LabView({
  swState,
  labResults,
  thresholdResult,
  logs,
  onSetProfile,
  onRunScenario,
  onMeasureThresholdAuto,
  onApplyMeasuredThreshold,
  onRequestLogs,
  onClearLogs,
}: LabViewProps) {
  const scenarios = useMemo(() => buildLabScenarios(), []);
  const [verifyExport, setVerifyExport] = useState(true);
  const [manualRecords, setManualRecords] = useState<Record<string, ManualRecord>>({});
  const [minMs, setMinMs] = useState(300);
  const [maxMs, setMaxMs] = useState(3500);
  const [steps, setSteps] = useState(6);

  const attached = swState?.attachedTabId !== null && swState?.attachedTabId !== undefined;
  const busy = Boolean(swState?.busyLabOp) || swState?.player.phase === 'running';
  const profile = swState?.profile;

  const updateProfile = (patch: Partial<CdpProfile>) => {
    if (!profile) return;
    onSetProfile({ ...profile, ...patch });
  };

  const setManual = (id: string, patch: Partial<ManualRecord>) => {
    setManualRecords((prev) => {
      const current = prev[id] ?? { status: 'unset' as const, note: '' };
      return {
        ...prev,
        [id]: { ...current, ...patch },
      };
    });
  };

  const handleDownloadLogs = () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      profile,
      labResults,
      manualRecords,
      thresholdResult,
      cdpLogs: logs,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `utsushi-stage0-report-${Date.now()}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <>
      <section className="zone-card">
        <h2 className="zone-title">CDP プロファイル（段階 0 実験設定）</h2>
        <div className="muted">
          計画 JSON を変えずに、CDP の送信方式だけをここで切り替えて検証できます。
        </div>
        {profile && (
          <div className="grid-2">
            <label className="field">
              Enter 送信方式
              <select
                value={profile.enterMode}
                onChange={(e) =>
                  updateProfile({ enterMode: e.target.value as CdpProfile['enterMode'] })
                }
                disabled={busy}
              >
                <option value="rawKeyDown_char_keyUp">rawKeyDown + char + keyUp</option>
                <option value="keyDown_text_keyUp">keyDown(text) + keyUp</option>
                <option value="insertText">insertText(\n)</option>
              </select>
            </label>
            <label className="field">
              英数字 1文字送信
              <select
                value={profile.charMode}
                onChange={(e) =>
                  updateProfile({ charMode: e.target.value as CdpProfile['charMode'] })
                }
                disabled={busy}
              >
                <option value="dispatchKeyEvent">dispatchKeyEvent</option>
                <option value="insertText">insertText</option>
              </select>
            </label>
            <label className="field">
              変換キャンセル方式
              <select
                value={profile.cancelMode}
                onChange={(e) =>
                  updateProfile({ cancelMode: e.target.value as CdpProfile['cancelMode'] })
                }
                disabled={busy}
              >
                <option value="emptyComposition">空文字 imeSetComposition</option>
                <option value="escapeKey">Escape キー送信</option>
              </select>
            </label>
            <label className="field">
              フォーカス復帰方式
              <select
                value={profile.focusMode}
                onChange={(e) =>
                  updateProfile({ focusMode: e.target.value as CdpProfile['focusMode'] })
                }
                disabled={busy}
              >
                <option value="both">Emulation + iframe focus</option>
                <option value="emulation">Emulation のみ</option>
                <option value="iframeFocus">iframe focus のみ</option>
                <option value="none">なし</option>
              </select>
            </label>
          </div>
        )}
        {profile && (
          <div className="row">
            <label className="checkbox">
              <input
                type="checkbox"
                checked={profile.sendKey229}
                onChange={(e) => updateProfile({ sendKey229: e.target.checked })}
                disabled={busy}
              />
              keyCode 229 を併送
            </label>
            <label className="checkbox">
              <input
                type="checkbox"
                checked={profile.clearBeforeCommit}
                onChange={(e) => updateProfile({ clearBeforeCommit: e.target.checked })}
                disabled={busy}
              />
              commit 前に変換中を空クリア
            </label>
          </div>
        )}
      </section>

      <section className="zone-card">
        <div className="row-between">
          <h2 className="zone-title">段階 0 検証シナリオ（S1〜S5）</h2>
          <label className="checkbox">
            <input
              type="checkbox"
              checked={verifyExport}
              onChange={(e) => setVerifyExport(e.target.checked)}
            />
            export 自動照合
          </label>
        </div>

        {!attached && (
          <div className="alert warn">
            先に「原稿」タブで Google ドキュメントへ接続してからシナリオを実行してください。
          </div>
        )}

        {scenarios.map((sc) => {
          const auto = labResults[sc.id];
          const manual = manualRecords[sc.id] ?? { status: 'unset', note: '' };
          return (
            <div key={sc.id} className="scenario-card">
              <div className="row" style={{ justifyContent: 'space-between' }}>
                <strong>{sc.title}</strong>
                <button
                  className="small primary"
                  disabled={!attached || busy}
                  onClick={() =>
                    onRunScenario(sc.id, sc.plan, sc.expectedAppendedText, verifyExport)
                  }
                >
                  {swState?.busyLabOp === sc.id ? '実行中...' : '実行'}
                </button>
              </div>
              <div className="muted">{sc.description}</div>
              <div className="muted">期待結果: {sc.expectedResult}</div>
              {sc.manualUndoCheck && (
                <div className="alert warn" style={{ padding: '4px 8px' }}>
                  {sc.manualUndoCheck}
                </div>
              )}
              {auto && (
                <div
                  className={`alert ${
                    auto.autoCheck === 'pass'
                      ? 'ok'
                      : auto.autoCheck === 'fail'
                        ? 'err'
                        : 'warn'
                  }`}
                  style={{ padding: '4px 8px' }}
                >
                  {auto.detail}
                </div>
              )}
              <div className="row">
                <button
                  type="button"
                  className={`small ${manual.status === 'ok' ? 'secondary-active' : ''}`}
                  onClick={() => setManual(sc.id, { status: 'ok' })}
                >
                  OK
                </button>
                <button
                  type="button"
                  className={`small ${manual.status === 'ng' ? 'danger' : ''}`}
                  onClick={() => setManual(sc.id, { status: 'ng' })}
                >
                  NG
                </button>
                <input
                  type="text"
                  placeholder="確認メモ..."
                  value={manual.note}
                  onChange={(e) => setManual(sc.id, { note: e.target.value })}
                  style={{ flex: 1 }}
                />
              </div>
            </div>
          );
        })}
      </section>

      <section className="zone-card">
        <h2 className="zone-title">区切り時間 T の自動測定（二分探索）</h2>
        <div className="muted">
          空のテスト用ドキュメント上で実行してください。独立した試行（文字入力 → 休止 → 文字入力 → Ctrl+Z → export 照合）を繰り返し、Docs の undo 区切り時間 T を自動推定します。
        </div>
        <div className="grid-2">
          <label className="field">
            最小間隔（ms）
            <input
              type="number"
              value={minMs}
              onChange={(e) => setMinMs(Number(e.target.value) || 300)}
              disabled={busy}
            />
          </label>
          <label className="field">
            最大間隔（ms）
            <input
              type="number"
              value={maxMs}
              onChange={(e) => setMaxMs(Number(e.target.value) || 3500)}
              disabled={busy}
            />
          </label>
          <label className="field">
            試行回数
            <input
              type="number"
              min={3}
              max={10}
              value={steps}
              onChange={(e) => setSteps(Number(e.target.value) || 6)}
              disabled={busy}
            />
          </label>
        </div>
        <button
          className="primary"
          disabled={!attached || busy}
          onClick={() => onMeasureThresholdAuto(minMs, maxMs, steps)}
        >
          {swState?.busyLabOp === 'measureThresholdAuto'
            ? '自動測定中（数十秒かかります）...'
            : 'T を自動測定'}
        </button>

        {thresholdResult && (
          <div className={`alert ${thresholdResult.ok ? 'ok' : 'err'}`}>
            {thresholdResult.ok && thresholdResult.estimatedThresholdMs !== null ? (
              <>
                推定された区切り時間 T: <strong>{thresholdResult.estimatedThresholdMs} ms</strong>
                <div style={{ marginTop: 6 }}>
                  <button
                    className="small primary"
                    onClick={() => onApplyMeasuredThreshold(thresholdResult.estimatedThresholdMs!)}
                  >
                    この T を設定に反映
                  </button>
                </div>
              </>
            ) : (
              <>
                <div>測定エラー: {thresholdResult.error}</div>
                {thresholdResult.estimatedThresholdMs !== null && (
                  <div style={{ marginTop: 6 }}>
                    途中までの推定値: <strong>{thresholdResult.estimatedThresholdMs} ms</strong>{' '}
                    <button
                      className="small primary"
                      onClick={() => onApplyMeasuredThreshold(thresholdResult.estimatedThresholdMs!)}
                    >
                      この暫定 T を設定に反映
                    </button>
                  </div>
                )}
              </>
            )}
            {thresholdResult.trials.length > 0 && (
              <ul style={{ margin: '6px 0 0 16px', padding: 0 }}>
                {thresholdResult.trials.map((t, idx) => (
                  <li key={idx}>{t.detail}</li>
                ))}
              </ul>
            )}
          </div>
        )}
      </section>

      <section className="zone-card">
        <div className="row-between">
          <h2 className="zone-title">CDP ログ出力</h2>
          <span className="muted tabular">{logs.length} 件取得済み</span>
        </div>
        <div className="row">
          <button className="small" onClick={onRequestLogs}>
            最新ログ取得
          </button>
          <button className="small primary" onClick={handleDownloadLogs}>
            検証レポート JSON 保存
          </button>
          <button className="small" onClick={onClearLogs}>
            クリア
          </button>
        </div>
      </section>
    </>
  );
}
