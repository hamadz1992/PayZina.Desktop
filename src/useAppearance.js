import { useCallback, useLayoutEffect, useRef, useState } from "react";

// Reuse the desktop POS appearance store. Only display preferences belong here.
function preference(key, value, onRead) {
  try {
    const request = indexedDB.open("payzina-pos-preferences", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("appearance");
    request.onsuccess = () => {
      const db = request.result;
      try {
        const store = db.transaction("appearance", onRead ? "readonly" : "readwrite").objectStore("appearance");
        if (onRead) {
          const read = store.get(key);
          read.onsuccess = () => onRead(read.result);
        } else {
          store.put(value, key);
        }
      } finally { db.close(); }
    };
  } catch { /* The current window still works without persistence. */ }
}

export function useDisplayPreference(key, fallback) {
  const [value, setValue] = useState(fallback);
  const channel = useRef(null);
  const changed = useRef(false);
  useLayoutEffect(() => {
    let active = true;
    preference(key, undefined, saved => {
      if (active && !changed.current && typeof saved === "string") setValue(saved);
    });
    if (typeof BroadcastChannel !== "undefined") {
      channel.current = new BroadcastChannel("payzina:display:" + key);
      channel.current.onmessage = ({data}) => {
        if (typeof data !== "string") return;
        changed.current = true;
        setValue(data);
      };
    }
    return () => {
      active = false;
      channel.current?.close();
      channel.current = null;
    };
  }, [key]);
  const update = useCallback(next => {
    changed.current = true;
    setValue(next);
    preference(key, next);
    channel.current?.postMessage(next);
  }, [key]);
  return [value, update];
}

export function useAppearance() {
  const [mode, setMode] = useDisplayPreference("theme", "day");
  useLayoutEffect(() => {
    document.documentElement.dataset.appearance = mode;
  }, [mode]);
  return [mode === "night", () => setMode(mode === "day" ? "night" : "day")];
}
