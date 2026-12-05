const API_BASE_STORAGE_KEY = 'lemarifit_api_base_url';

/** Runtime override so APK can point at a home GPU server without rebuild. */
export function getRuntimeApiBaseUrl(): string {
  if (typeof localStorage !== 'undefined') {
    try {
      const saved = localStorage.getItem(API_BASE_STORAGE_KEY)?.trim();
      if (saved) return saved.replace(/\/+$/, '');
    } catch {
      // private mode / denied
    }
  }
  const envBase = (import.meta.env.VITE_API_BASE_URL as string | undefined)?.trim();
  if (!envBase) return '';
  return envBase.replace(/\/+$/, '');
}

export function getSavedApiBaseUrl(): string {
  if (typeof localStorage === 'undefined') return '';
  try {
    return localStorage.getItem(API_BASE_STORAGE_KEY)?.trim() || '';
  } catch {
    return '';
  }
}

export function setSavedApiBaseUrl(url: string): void {
  if (typeof localStorage === 'undefined') return;
  const cleaned = url.trim().replace(/\/+$/, '');
  try {
    if (!cleaned) localStorage.removeItem(API_BASE_STORAGE_KEY);
    else localStorage.setItem(API_BASE_STORAGE_KEY, cleaned);
  } catch {
    // ignore
  }
}

export async function pingVtonServer(baseUrl: string): Promise<{
  ok: boolean;
  detail: string;
}> {
  const base = baseUrl.trim().replace(/\/+$/, '');
  if (!base) return { ok: false, detail: 'URL kosong.' };
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    // Full LemariFit server exposes /api/vton/health; bare Python proxy exposes /health
    let res = await fetch(`${base}/api/vton/health`, { signal: controller.signal });
    if (res.status === 404) {
      res = await fetch(`${base}/health`, { signal: controller.signal });
    }
    clearTimeout(timer);
    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      engines?: string[];
      mode?: string;
      error?: string;
      leffa?: { engines?: string[]; mode?: string };
    };
    if (!res.ok) {
      return { ok: false, detail: data.error || `HTTP ${res.status}` };
    }
    const enginesList = data.engines || data.leffa?.engines;
    const engines = Array.isArray(enginesList) ? enginesList.join(', ') : 'vton';
    const mode = data.mode || data.leffa?.mode;
    return {
      ok: true,
      detail: `Terhubung · ${engines}${mode ? ` · ${mode}` : ''}`,
    };
  } catch (err) {
    return {
      ok: false,
      detail: err instanceof Error ? err.message : 'Tidak bisa menghubungi server.',
    };
  }
}
