async function getJSON(url) {
  const res = await fetch(url, { cache: "no-store" });
  if (!res.ok) return null;
  return res.json();
}

export async function fetchLatest() {
  return getJSON("./data/latest.json");
}
export async function fetchDay(date) {
  return getJSON(`./data/snapshots/${date}.json`);
}
export async function fetchChart(symbol) {
  return getJSON(`./data/charts/${symbol}.json`);
}

// List of available snapshot dates (YYYY-MM-DD), newest last. null if no index.
export async function fetchDates() {
  const idx = await getJSON("./data/index.json");
  return Array.isArray(idx) ? idx : null;
}

// Fetch the given dates (array of YYYY-MM-DD), skip 404s, return oldest->newest.
export async function fetchHistoryAsc(dates) {
  const days = await Promise.all(dates.map((d) => fetchDay(d)));
  return days.filter(Boolean).sort((a, b) => a.date.localeCompare(b.date));
}
