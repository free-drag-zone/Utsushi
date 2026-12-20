import { useCallback, useEffect, useRef, useState } from 'react';
import type { CdpProfile, TypingPlan } from '../../planner/schema';
import type { CdpLogEntry } from '../../player/transport';
import {
  SIDEPANEL_PORT_NAME,
  type ImageAsset,
  type LabAutoCheckResult,
  type PanelToSwMessage,
  type SwStatusState,
  type SwToPanelMessage,
  type ThresholdMeasureResult,
} from '../../shared/protocol';

export function useSwPort() {
  const portRef = useRef<chrome.runtime.Port | null>(null);
  const [portSeq, setPortSeq] = useState(0);
  const [swState, setSwState] = useState<SwStatusState | null>(null);
  const [lastError, setLastError] = useState<string | null>(null);
  const [labResults, setLabResults] = useState<Record<string, LabAutoCheckResult>>({});
  const [thresholdResult, setThresholdResult] = useState<ThresholdMeasureResult | null>(null);
  const [logs, setLogs] = useState<CdpLogEntry[]>([]);

  const connect = useCallback(() => {
    if (typeof chrome === 'undefined' || !chrome.runtime?.connect) {
      return;
    }
    const port = chrome.runtime.connect({ name: SIDEPANEL_PORT_NAME });
    portRef.current = port;
    setPortSeq((n) => n + 1);

    port.onMessage.addListener((msg: SwToPanelMessage) => {
      switch (msg.type) {
        case 'state':
          setSwState(msg.state);
          break;
        case 'labResult':
          setLabResults((prev) => ({ ...prev, [msg.result.scenarioId]: msg.result }));
          break;
        case 'thresholdResult':
          setThresholdResult(msg.result);
          break;
        case 'logs':
          setLogs(msg.logs);
          break;
        case 'error':
          setLastError(msg.message);
          break;
      }
    });

    port.onDisconnect.addListener(() => {
      if (portRef.current === port) {
        portRef.current = null;
      }
    });

    port.postMessage({ type: 'getState' } satisfies PanelToSwMessage);
  }, []);

  useEffect(() => {
    connect();
    return () => {
      portRef.current?.disconnect();
      portRef.current = null;
    };
  }, [connect]);

  const send = useCallback(
    (msg: PanelToSwMessage) => {
      setLastError(null);
      if (!portRef.current) {
        connect();
      }
      portRef.current?.postMessage(msg);
    },
    [connect],
  );

  const setImages = useCallback(
    (images: ImageAsset[]) => {
      if (!portRef.current) {
        connect();
      }
      portRef.current?.postMessage({ type: 'setImages', images } satisfies PanelToSwMessage);
    },
    [connect],
  );

  return {
    portSeq,
    swState,
    lastError,
    labResults,
    thresholdResult,
    logs,
    attachActiveDocsTab: () => send({ type: 'attachActiveDocsTab' }),
    detach: () => send({ type: 'detach' }),
    setProfile: (profile: CdpProfile) => send({ type: 'setProfile', profile }),
    setAutoPauseOnBlur: (enabled: boolean) => send({ type: 'setAutoPauseOnBlur', enabled }),
    setImages,
    loadPlan: (plan: TypingPlan) => send({ type: 'loadPlan', plan }),
    start: (plan?: TypingPlan, countdownSeconds = 3) =>
      send({ type: 'start', plan, countdownSeconds }),
    pause: () => send({ type: 'pause' }),
    resume: () => send({ type: 'resume' }),
    stop: () => send({ type: 'stop' }),
    runLabScenario: (
      scenarioId: string,
      plan: TypingPlan,
      expectedAppendedText: string,
      verifyExport: boolean,
    ) => send({ type: 'runLabScenario', scenarioId, plan, expectedAppendedText, verifyExport }),
    measureThresholdAuto: (minMs: number, maxMs: number, steps: number) =>
      send({ type: 'measureThresholdAuto', minMs, maxMs, steps }),
    requestLogs: () => send({ type: 'requestLogs' }),
    clearLogs: () => send({ type: 'clearLogs' }),
  };
}
