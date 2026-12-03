let offset = 0;
export const villageNow = () => Date.now() + offset;

export async function syncVillageClock(signal: AbortSignal) {
  const start = Date.now();
  try {
    const response = await fetch("/api/village-clock", { signal, cache: "no-store" });
    if (!response.ok) return;
    const { now } = await response.json();
    const end = Date.now();
    if (!signal.aborted && Number.isSafeInteger(now) && end - start < 2500) {
      offset = Math.round(now - (start + end) / 2);
    }
  } catch { /* Offline walks use the last known clock offset. */ }
}
