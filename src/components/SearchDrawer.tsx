import React, { useState } from 'react';
import { ExternalLink, Globe, Loader2, Search, Volume2, X } from 'lucide-react';
import type { SearchSource } from '../shared/types.ts';

interface SearchDrawerProps {
  open: boolean;
  onClose: () => void;
  onSearch: (query: string) => Promise<void>;
  isSearching: boolean;
  searchError?: string | null;
  lastResult: {
    query: string;
    summary: string;
    sources: SearchSource[];
  } | null;
  onReadAloud: (text: string) => void;
}

function isSafeHttpUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

const QUICK_TOPICS = [
  'أحدث أخبار الذكاء الاصطناعي اليوم',
  'سعر الذهب والدولار اليوم',
  'أفضل الهواتف الذكية لعام 2026 ومقارنتها',
  'أحدث الاكتشافات العلمية في الفضاء',
];

export const SearchDrawer: React.FC<SearchDrawerProps> = ({
  open,
  onClose,
  onSearch,
  isSearching,
  searchError,
  lastResult,
  onReadAloud,
}) => {
  const [query, setQuery] = useState('');

  if (!open) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!query.trim() || isSearching) return;
    void onSearch(query.trim());
  };

  return (
    <aside
      aria-label="البحث المباشر على الإنترنت"
      className="fixed inset-y-0 left-0 z-50 w-full max-w-md border-r border-slate-800 bg-[#0b1120] text-slate-100 shadow-2xl flex flex-col"
    >
      <div className="flex items-center justify-between border-b border-slate-800 px-5 py-4">
        <div className="flex items-center gap-2.5">
          <Globe className="w-5 h-5 text-cyan-400" />
          <h2 className="text-base font-bold text-white">البحث المباشر على الإنترنت</h2>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="إغلاق لوحة البحث"
          className="rounded-lg p-2 text-slate-400 hover:bg-slate-800 hover:text-white transition-colors"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-5 space-y-5">
        <form onSubmit={handleSubmit} className="space-y-3">
          <div className="flex gap-2">
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="ابحث عن أخبار، أسعار، منتجات، علوم..."
              className="flex-1 rounded-xl border border-slate-700 bg-slate-900 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-cyan-400 focus:outline-none"
            />
            <button
              type="submit"
              disabled={isSearching || !query.trim()}
              aria-label="تنفيذ البحث"
              className="flex items-center gap-1.5 rounded-xl bg-cyan-500 px-4 py-2.5 text-xs font-bold text-slate-950 hover:bg-cyan-400 disabled:opacity-50 transition-colors"
            >
              {isSearching ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}
              <span>بحث</span>
            </button>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {QUICK_TOPICS.map((topic) => (
              <button
                key={topic}
                type="button"
                onClick={() => {
                  setQuery(topic);
                  void onSearch(topic);
                }}
                className="rounded-lg border border-slate-800 bg-slate-900/70 px-2.5 py-1.5 text-[11px] text-slate-300 hover:border-cyan-500/40 hover:text-white transition-colors"
              >
                {topic}
              </button>
            ))}
          </div>
        </form>

        {searchError && (
          <div
            role="alert"
            className="rounded-xl border border-rose-500/40 bg-rose-950/60 px-3.5 py-2.5 text-xs text-rose-100"
          >
            {searchError}
          </div>
        )}

        {lastResult && (
          <div className="space-y-4 border-t border-slate-800 pt-4">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0 space-y-0.5">
                <h3 className="text-xs font-semibold text-cyan-300 truncate">
                  نتائج: {lastResult.query}
                </h3>
                <p className="text-[11px] text-slate-400">
                  {lastResult.sources.length > 0
                    ? `نتيجة مدعومة من بحث الويب المباشر (${lastResult.sources.length} مصدر)`
                    : 'ملخص ذكي — لم تتوفر روابط مصادر خارجية إضافية لهذه الإجابة'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => onReadAloud(lastResult.summary)}
                className="flex items-center gap-1.5 rounded-lg border border-cyan-500/30 bg-cyan-500/15 px-2.5 py-1 text-xs text-cyan-200 hover:bg-cyan-500/25 shrink-0"
              >
                <Volume2 className="w-3.5 h-3.5" />
                <span>قراءة صوتية</span>
              </button>
            </div>
            <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4 text-sm leading-relaxed text-slate-200 whitespace-pre-wrap">
              {lastResult.summary}
            </div>

            <div className="space-y-2">
              <h4 className="text-xs font-semibold text-slate-300">روابط المصادر الحقيقية</h4>
              {lastResult.sources.length === 0 ? (
                <p className="text-xs text-slate-400">
                  لم ترجع خدمة البحث روابط خارجية إضافية لهذه الإجابة؛ الملخص أعلاه مبني على المعرفة المتاحة وقت الاستعلام.
                </p>
              ) : (
                <ul className="space-y-1.5">
                  {lastResult.sources
                    .filter((src) => isSafeHttpUrl(src.uri))
                    .map((src) => (
                      <li key={src.uri}>
                        <a
                          href={src.uri}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="flex items-center justify-between gap-2 rounded-lg border border-slate-800 bg-slate-900/60 px-3 py-2 text-xs text-cyan-300 hover:border-cyan-500/40 hover:text-cyan-200 transition-colors"
                        >
                          <span className="truncate">{src.title}</span>
                          <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                        </a>
                      </li>
                    ))}
                </ul>
              )}
            </div>
          </div>
        )}
      </div>
    </aside>
  );
};
