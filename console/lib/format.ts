export function ago(ts?: number, now: number = Date.now()) {
  if (!ts) return "never";
  const secs = Math.max(0, Math.round((now - ts) / 1000));
  if (secs < 60) return `${secs}s ago`;
  const mins = Math.round(secs / 60);
  if (mins < 60) return `${mins} min ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours} h ago`;
  return `${Math.round(hours / 24)} d ago`;
}

/** 23.7536693 -> "23.75367° N" */
export function formatCoord(value: number, axis: "lat" | "lng") {
  const dir = axis === "lat" ? (value >= 0 ? "N" : "S") : value >= 0 ? "E" : "W";
  return `${Math.abs(value).toFixed(5)}° ${dir}`;
}

export function formatBytes(bytes?: number) {
  if (!bytes || bytes <= 0) return "—";
  if (bytes < 1024) return `${bytes} B`;
  return `${Math.round(bytes / 1024)} KB`;
}

/** "2 min ago" -> "2 min"; "45s ago" -> "45s" (for compact inline counters) */
export function shortAgo(ts?: number, now: number = Date.now()) {
  return ago(ts, now).replace(" ago", "");
}
