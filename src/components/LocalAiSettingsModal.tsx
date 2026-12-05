import { useEffect, useState, type FormEvent } from 'react';
import { Server, X } from 'lucide-react';
import {
  getSavedApiBaseUrl,
  pingVtonServer,
  setSavedApiBaseUrl,
} from '../utils/runtimeConfig';

interface LocalAiSettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export function LocalAiSettingsModal({ isOpen, onClose }: LocalAiSettingsModalProps) {
  const [url, setUrl] = useState('');
  const [status, setStatus] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setUrl(getSavedApiBaseUrl());
      setStatus(null);
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    setSavedApiBaseUrl(url);
    setChecking(true);
    setStatus('Menyimpan & mengecek server Python GPU…');
    const result = await pingVtonServer(url.trim() || getSavedApiBaseUrl());
    setChecking(false);
    if (!url.trim()) {
      setStatus('URL dikosongkan — APK pakai Hugging Face Spaces (ada kuota harian).');
      return;
    }
    setStatus(
      result.ok
        ? `Siap. Foto dari APK → Python GPU → hasil balik ke APK. ${result.detail}`
        : `Gagal: ${result.detail}`,
    );
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/45 backdrop-blur-xs sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="local-ai-settings-title"
    >
      <div className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-t-3xl border border-gray-200 bg-white p-5 shadow-xl sm:rounded-3xl sm:p-6">
        <div className="flex items-start justify-between gap-3 border-b border-gray-100 pb-4">
          <div>
            <h2 id="local-ai-settings-title" className="text-lg font-bold text-gray-900">
              Server AI Lokal (GPU)
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-gray-500">
              Tanpa laptop? Kosongkan saja — APK pakai Hugging Face gratis (ada kuota harian). Lihat{' '}
              <code className="font-mono text-[10px]">FREE_NO_LAPTOP.md</code>.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup"
            className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-gray-200 text-gray-600 hover:bg-gray-100"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <ol className="mt-4 space-y-2 rounded-2xl border border-gray-100 bg-[#FAFAFA] px-3.5 py-3 text-[11px] leading-relaxed text-gray-600">
          <li>
            <span className="font-semibold text-gray-800">Gratis tanpa PC:</span> biarkan kosong +
            pakai mode Generatif (HF Spaces).
          </li>
          <li>
            <span className="font-semibold text-gray-800">Colab gratis:</span> jalankan{' '}
            <code className="font-mono text-[10px]">LemariFit_Free_Colab.ipynb</code> → tempel URL{' '}
            <code className="font-mono text-[10px]">https://….trycloudflare.com</code>
          </li>
          <li>
            <span className="font-semibold text-gray-800">PC GPU:</span>{' '}
            <code className="font-mono text-[10px]">http://192.168.x.x:7861</code>
          </li>
        </ol>

        <form onSubmit={handleSave} className="mt-5 space-y-4">
          <div>
            <label htmlFor="vton-base-url" className="block text-xs font-semibold text-gray-700">
              URL server Python (port 7861)
            </label>
            <input
              id="vton-base-url"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="http://192.168.1.20:7861"
              inputMode="url"
              autoCapitalize="none"
              autoCorrect="off"
              className="mt-1.5 min-h-[44px] w-full rounded-xl border border-gray-200 px-3.5 text-sm text-gray-900 placeholder:text-gray-400 focus:border-gray-900 focus:outline-none"
            />
            <p className="mt-1.5 text-[11px] leading-relaxed text-gray-500">
              Setup lengkap: <code className="font-mono">LOCAL_GPU.md</code> · Download APK:{' '}
              <code className="font-mono">APK_ONLINE.md</code>
            </p>
          </div>

          {status && (
            <div className="rounded-xl border border-gray-200 bg-[#FAFAFA] px-3.5 py-2.5 text-xs text-gray-800">
              {status}
            </div>
          )}

          <div className="flex flex-wrap gap-2 pt-1">
            <button
              type="submit"
              disabled={checking}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-gray-900 px-5 py-2 text-sm font-semibold text-white hover:bg-gray-800 disabled:opacity-50"
            >
              <Server className="h-4 w-4 text-[#BEF264]" />
              <span>{checking ? 'Mengecek…' : 'Simpan & Tes'}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setUrl('');
                setSavedApiBaseUrl('');
                setStatus('URL dikosongkan.');
              }}
              className="inline-flex min-h-[44px] items-center rounded-xl border border-gray-200 px-4 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-50"
            >
              Reset
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
