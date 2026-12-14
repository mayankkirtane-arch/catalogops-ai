type Event = "feed_scan_completed";

export function recordEvent(event: Event, attributes: Record<string, string>) {
  const target = window as Window & { dataLayer?: Record<string, string>[] };
  (target.dataLayer ??= []).push({ event, ...attributes });
}
