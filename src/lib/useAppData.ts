import { useCallback, useEffect, useRef, useState } from "react";
import { loadData, saveData } from "./bridge";
import { type AppData } from "../types";

export function useAppData() {
  const [data, setData] = useState<AppData | null>(null);
  const [loadError, setLoadError] = useState("");
  const [saving, setSaving] = useState(false);
  const current = useRef<AppData | null>(null);
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const pending = useRef(0);
  const reload = useCallback(async () => {
    setLoadError("");
    try {
      const loaded = await loadData();
      current.current = loaded;
      setData(loaded);
    } catch (error) {
      setLoadError(String(error));
    }
  }, []);
  useEffect(() => {
    void reload();
  }, [reload]);
  // 顺序提交，磁盘保存成功后才更新界面，连续操作不会覆盖彼此。
  const commit = useCallback((transform: (previous: AppData) => AppData): Promise<AppData> => {
    pending.current += 1;
    setSaving(true);
    const work = queue.current
      .catch(() => undefined)
      .then(async () => {
        if (!current.current) throw new Error("配置尚未加载。");
        const next = transform(current.current);
        await saveData(next);
        current.current = next;
        setData(next);
        return next;
      });
    queue.current = work;
    return work.finally(() => {
      pending.current -= 1;
      setSaving(pending.current > 0);
    });
  }, []);
  return { data, saving, loadError, reload, commit };
}
