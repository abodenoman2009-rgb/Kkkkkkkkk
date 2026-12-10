import React from 'react';
import { Languages, Mic2, Play, Sliders, X } from 'lucide-react';
import type { DialectCode, SpeechTone, UserPreferences, VoicePresetId } from '../shared/types.ts';
import { DIALECTS, LANGUAGES, SPEECH_TONES, VOICE_PRESETS } from '../utils/voiceCatalog.ts';

interface VoiceDialectDrawerProps {
  open: boolean;
  onClose: () => void;
  preferences: UserPreferences;
  onUpdate: (patch: Partial<UserPreferences>) => void;
  onPreviewVoice: (presetId: VoicePresetId) => void;
}

export const VoiceDialectDrawer: React.FC<VoiceDialectDrawerProps> = ({
  open,
  onClose,
  preferences,
  onUpdate,
  onPreviewVoice,
}) => {
  if (!open) return null;

  return (
    <aside
      aria-label="إعدادات الصوت واللهجة"
      className="fixed inset-y-0 left-0 z-50 w-full max-w-md border-r border-slate-800 bg-[#0b1120] text-slate-100 shadow-2xl flex flex-col"
    >
      <div className="flex items-center justify-between border-b border-slate-800 px-5 py-4">
        <div className="flex items-center gap-2.5">
          <Mic2 className="w-5 h-5 text-cyan-400" />
          <h2 className="text-base font-bold text-white">الأصوات واللغات واللهجات</h2>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="إغلاق لوحة الصوت"
          className="rounded-lg p-2 text-slate-400 hover:bg-slate-800 hover:text-white transition-colors"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-5 space-y-6">
        {/* 7 Real Voice Presets */}
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-200">اختيار الصوت</h3>
            <button
              type="button"
              onClick={() => onPreviewVoice(preferences.voicePreset)}
              className="flex items-center gap-1.5 rounded-lg border border-cyan-500/40 bg-cyan-500/15 px-3 py-1.5 text-xs font-medium text-cyan-200 hover:bg-cyan-500/25 transition-colors whitespace-nowrap"
            >
              <Play className="w-3.5 h-3.5" />
              <span>تجربة الصوت</span>
            </button>
          </div>
          <div className="grid grid-cols-2 gap-2">
            {VOICE_PRESETS.map((preset) => {
              const active = preferences.voicePreset === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() =>
                    onUpdate({
                      voicePreset: preset.id,
                      speechPitch: preset.defaultPitch,
                      speechRate: preset.defaultRate,
                    })
                  }
                  className={`flex flex-col items-start rounded-xl border px-3.5 py-2.5 text-right transition-colors ${
                    active
                      ? 'border-cyan-400 bg-cyan-500/15 text-white'
                      : 'border-slate-800 bg-slate-900/70 text-slate-300 hover:border-slate-700 hover:bg-slate-800/70'
                  }`}
                >
                  <span className="text-sm font-semibold">{preset.labelAr}</span>
                  <span className="text-xs text-slate-400">{preset.labelEn}</span>
                </button>
              );
            })}
          </div>
        </section>

        {/* Rate, Pitch & Tone */}
        <section className="space-y-4 border-t border-slate-800/80 pt-5">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-200">
            <Sliders className="w-4 h-4 text-cyan-400" />
            <h3>السرعة ودرجة الصوت والنبرة</h3>
          </div>

          <label className="block space-y-1.5">
            <div className="flex items-center justify-between text-xs text-slate-300">
              <span>سرعة الكلام</span>
              <span className="font-mono-num text-cyan-300">{preferences.speechRate.toFixed(2)}x</span>
            </div>
            <input
              type="range"
              min={0.7}
              max={1.5}
              step={0.05}
              value={preferences.speechRate}
              onChange={(e) => onUpdate({ speechRate: Number(e.target.value) })}
              className="w-full accent-cyan-400"
            />
          </label>

          <label className="block space-y-1.5">
            <div className="flex items-center justify-between text-xs text-slate-300">
              <span>درجة الصوت (Pitch)</span>
              <span className="font-mono-num text-cyan-300">{preferences.speechPitch.toFixed(2)}</span>
            </div>
            <input
              type="range"
              min={0.75}
              max={1.45}
              step={0.05}
              value={preferences.speechPitch}
              onChange={(e) => onUpdate({ speechPitch: Number(e.target.value) })}
              className="w-full accent-cyan-400"
            />
          </label>

          <div className="space-y-2">
            <span className="text-xs text-slate-300">نبرة الحديث</span>
            <div className="flex flex-wrap gap-1.5">
              {SPEECH_TONES.map((tone) => {
                const active = preferences.speechTone === tone.id;
                return (
                  <button
                    key={tone.id}
                    type="button"
                    onClick={() => onUpdate({ speechTone: tone.id as SpeechTone })}
                    className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                      active
                        ? 'border-cyan-400 bg-cyan-500/20 text-cyan-100'
                        : 'border-slate-800 bg-slate-900 text-slate-300 hover:bg-slate-800'
                    }`}
                  >
                    {tone.labelAr}
                  </button>
                );
              })}
            </div>
          </div>
        </section>

        {/* Languages & Arabic Dialects */}
        <section className="space-y-4 border-t border-slate-800/80 pt-5">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-200">
            <Languages className="w-4 h-4 text-cyan-400" />
            <h3>اللغة واللهجة</h3>
          </div>

          <label className="block space-y-1.5">
            <span className="text-xs text-slate-300">اللغة</span>
            <select
              value={preferences.languageCode}
              onChange={(e) => onUpdate({ languageCode: e.target.value })}
              className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2.5 text-sm text-white focus:border-cyan-400 focus:outline-none"
            >
              {LANGUAGES.map((lang) => (
                <option key={lang.code} value={lang.code}>
                  {lang.label}
                </option>
              ))}
            </select>
          </label>

          <div className="space-y-2">
            <span className="text-xs text-slate-300">اللهجة العربية واللغات</span>
            <div className="grid grid-cols-2 gap-1.5">
              {DIALECTS.map((d) => {
                const active = preferences.dialectCode === d.code;
                return (
                  <button
                    key={d.code}
                    type="button"
                    onClick={() => onUpdate({ dialectCode: d.code as DialectCode })}
                    className={`rounded-xl border px-3 py-2 text-right text-xs transition-colors ${
                      active
                        ? 'border-cyan-400 bg-cyan-500/15 text-white font-semibold'
                        : 'border-slate-800 bg-slate-900/70 text-slate-300 hover:border-slate-700'
                    }`}
                  >
                    {d.labelAr}
                  </button>
                );
              })}
            </div>
          </div>
        </section>
      </div>
    </aside>
  );
};
