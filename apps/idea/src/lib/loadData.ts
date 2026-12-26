import type { AtlasData, LibraryData } from "./types";

export interface DeckData {
  atlas: AtlasData;
  library: LibraryData;
}

async function getJson<T>(path: string, signal?: AbortSignal): Promise<T> {
  const response = await fetch(path, { signal });
  if (!response.ok) {
    throw new Error(`${path} · HTTP ${response.status}`);
  }
  return (await response.json()) as T;
}

export async function loadDeckData(signal?: AbortSignal): Promise<DeckData> {
  const base = import.meta.env.BASE_URL;
  const [atlas, library] = await Promise.all([
    getJson<AtlasData>(`${base}data/atlas.json`, signal),
    getJson<LibraryData>(`${base}data/library.json`, signal),
  ]);
  return { atlas, library };
}
