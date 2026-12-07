import { useEffect, useRef, useState } from "react";
import { linkedInStatuses, linkedInSteps, searchStatuses, type GuideProgress, type SetupGuide } from "../shared/setup-progress";
import { featureApi } from "./access";

function readLegacyProgress(guide: SetupGuide, key: string): GuideProgress<SetupGuide> | null {
  try {
    const stored = localStorage.getItem(key);
    if (guide === "search") return searchStatuses.find(status => status === stored) ?? null;
    const saved = JSON.parse(stored ?? "null");
    const status = linkedInStatuses.find(value => value === saved?.status);
    const step = linkedInSteps.find(value => value === saved?.step);
    if (status && step) return { status, step, ...(typeof saved.admin === "boolean" ? { admin: saved.admin } : {}) };
  } catch { /* Browser storage may be disabled. */ }
  return null;
}

export function useSetupProgress<T extends SetupGuide>(guide: T, key: string) {
  type Progress = GuideProgress<T>;
  const path = `/setup-progress/${guide}`;
  const [legacy] = useState(() => readLegacyProgress(guide, key) as Progress | null);
  const [progress, setProgress] = useState(legacy);
  const touched = useRef(false);
  const pending = useRef(Promise.resolve());
  const cache = (value: Progress) => {
    try { localStorage.setItem(key, typeof value === "string" ? value : JSON.stringify(value)); } catch { /* The server also stores progress. */ }
  };
  useEffect(() => {
    const controller = new AbortController();
    const load = async () => {
      let result = await featureApi<{ progress: Progress | null }>(path, "GET", undefined, controller.signal);
      if (controller.signal.aborted || touched.current) return;
      if (result.progress === null && legacy !== null)
        result = await featureApi(path, "PUT", { progress: legacy, importLegacy: true }, controller.signal);
      if (controller.signal.aborted || touched.current) return;
      if (result.progress !== null) {
        cache(result.progress);
        setProgress(result.progress);
      }
    };
    void load().catch(() => { /* Keep the browser's saved progress when the server is unavailable. */ });
    return () => controller.abort();
  }, [guide, key, legacy, path]);
  const save = (value: Progress) => {
    touched.current = true;
    setProgress(value);
    cache(value);
    pending.current = pending.current.then(async () => {
      await fetch(`/api${path}`, { method: "PUT", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ progress: value }), keepalive: true });
    }).catch(() => { /* Keep the browser's saved progress when the server is unavailable. */ });
  };
  return [progress, save] as const;
}
