"use client";
import { useEffect, useRef } from "react";

const CHANNEL_NAME = "printshop-live-sync";

export function broadcastLiveUpdate(topic = "all") {
  if (typeof window === "undefined" || !("BroadcastChannel" in window)) return;
  try {
    const bc = new BroadcastChannel(CHANNEL_NAME);
    bc.postMessage({ topic, at: Date.now() });
    bc.close();
  } catch {
    // ignore
  }
}

export function useLiveAutoSync(onSync: () => void, intervalMs = 6000) {
  const cbRef = useRef(onSync);
  cbRef.current = onSync;

  useEffect(() => {
    if (typeof window === "undefined") return;

    const trigger = () => {
      if (document.visibilityState === "visible") {
        cbRef.current();
      }
    };

    const id = window.setInterval(trigger, intervalMs);
    window.addEventListener("focus", trigger);
    document.addEventListener("visibilitychange", trigger);

    let bc: BroadcastChannel | null = null;
    if ("BroadcastChannel" in window) {
      try {
        bc = new BroadcastChannel(CHANNEL_NAME);
        bc.onmessage = () => trigger();
      } catch {
        bc = null;
      }
    }

    return () => {
      window.clearInterval(id);
      window.removeEventListener("focus", trigger);
      document.removeEventListener("visibilitychange", trigger);
      if (bc) bc.close();
    };
  }, [intervalMs]);
}
