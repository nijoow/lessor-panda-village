export function playerTransferEncoding(header: string | null) {
  const weights = new Map<string, number>();
  for (const token of (header ?? "").toLowerCase().split(",")) {
    const [name, ...parameters] = token.trim().split(/\s*;\s*/);
    const q = /^q\s*=\s*(0(?:\.\d{0,3})?|1(?:\.0{0,3})?)$/.exec(parameters.join(";"));
    weights.set(name, parameters.length ? Number(q?.[1] ?? 0) : 1);
  }
  let preferred: "br" | "gzip" | "deflate" | "identity" | null = null;
  let best = 0;
  for (const coding of ["br", "gzip", "deflate", "identity"] as const) {
    const weight = weights.get(coding) ?? (coding === "identity" ? 0 : weights.get("*") ?? 0);
    if (weight > best) {
      preferred = coding;
      best = weight;
    }
  }
  if (preferred) return preferred;
  return (weights.get("identity") ?? (weights.get("*") === 0 ? 0 : 1)) > 0 ? "identity" : null;
}
