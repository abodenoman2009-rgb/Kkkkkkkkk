import React from 'react';
import { BatteryCharging, Box, Palette, RotateCcw, Shirt, X } from 'lucide-react';
import type { AccessoryStyle, OutfitStyle, RobotAppearance } from '../shared/types.ts';

interface CharacterDrawerProps {
  open: boolean;
  onClose: () => void;
  appearance: RobotAppearance;
  onChangeAppearance: (next: RobotAppearance) => void;
  onResetCamera: () => void;
  onExportGLB: () => void;
}

const COLOR_THEMES: Array<{
  label: string;
  primary: string;
  secondary: string;
  accent: string;
  eye: string;
}> = [
  { label: 'ثلجي سماوي', primary: '#eef2f7', secondary: '#334155', accent: '#06b6d4', eye: '#38bdf8' },
  { label: 'وردي لؤلؤي', primary: '#fdf2f8', secondary: '#4c1d95', accent: '#ec4899', eye: '#f472b6' },
  { label: 'ذهبي فضائي', primary: '#f8fafc', secondary: '#1e293b', accent: '#f59e0b', eye: '#fbbf24' },
  { label: 'زمردي تقني', primary: '#ecfdf5', secondary: '#1f2937', accent: '#10b981', eye: '#34d399' },
  { label: 'كحلي ليلي', primary: '#cbd5e1', secondary: '#0f172a', accent: '#6366f1', eye: '#818cf8' },
];

const OUTFITS: Array<{ id: OutfitStyle; label: string }> = [
  { id: 'classic', label: 'درع كلاسيكي' },
  { id: 'hoodie', label: 'سترة مريحة' },
  { id: 'space_vest', label: 'بدلة فضاء' },
  { id: 'cape', label: 'عباءة بطل' },
];

const ACCESSORIES: Array<{ id: AccessoryStyle; label: string }> = [
  { id: 'antenna', label: 'هوائي ذكي' },
  { id: 'beanie', label: 'قبعة لطيفة' },
  { id: 'headphones', label: 'سماعات' },
  { id: 'crown', label: 'تاج ملكي' },
];

export const CharacterDrawer: React.FC<CharacterDrawerProps> = ({
  open,
  onClose,
  appearance,
  onChangeAppearance,
  onResetCamera,
  onExportGLB,
}) => {
  if (!open) return null;

  return (
    <aside
      aria-label="إعدادات الشخصية والأداء"
      className="fixed inset-y-0 left-0 z-50 w-full max-w-md border-r border-slate-800 bg-[#0b1120] text-slate-100 shadow-2xl flex flex-col"
    >
      <div className="flex items-center justify-between border-b border-slate-800 px-5 py-4">
        <div className="flex items-center gap-2.5">
          <Palette className="w-5 h-5 text-cyan-400" />
          <h2 className="text-base font-bold text-white">تخصيص الشخصية والأداء</h2>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="إغلاق إعدادات الشخصية"
          className="rounded-lg p-2 text-slate-400 hover:bg-slate-800 hover:text-white transition-colors"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-5 space-y-6">
        {/* Preset Color Themes */}
        <section className="space-y-3">
          <h3 className="text-sm font-semibold text-slate-200">ألوان الروبوت</h3>
          <div className="grid grid-cols-2 gap-2">
            {COLOR_THEMES.map((theme) => (
              <button
                key={theme.label}
                type="button"
                onClick={() =>
                  onChangeAppearance({
                    ...appearance,
                    primaryColor: theme.primary,
                    secondaryColor: theme.secondary,
                    accentColor: theme.accent,
                    eyeColor: theme.eye,
                  })
                }
                className="flex items-center gap-2.5 rounded-xl border border-slate-800 bg-slate-900/70 px-3 py-2 text-xs text-slate-200 hover:border-cyan-500/50 transition-colors"
              >
                <span
                  className="w-4 h-4 rounded-full border border-white/20 shrink-0"
                  style={{ backgroundColor: theme.accent }}
                />
                <span>{theme.label}</span>
              </button>
            ))}
          </div>

          <div className="grid grid-cols-2 gap-3 pt-2">
            <label className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-900/70 px-3 py-2 text-xs">
              <span>لون الهيكل</span>
              <input
                type="color"
                value={appearance.primaryColor}
                onChange={(e) => onChangeAppearance({ ...appearance, primaryColor: e.target.value })}
                className="w-7 h-7 rounded bg-transparent cursor-pointer"
              />
            </label>
            <label className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-900/70 px-3 py-2 text-xs">
              <span>لون الزينة</span>
              <input
                type="color"
                value={appearance.accentColor}
                onChange={(e) => onChangeAppearance({ ...appearance, accentColor: e.target.value })}
                className="w-7 h-7 rounded bg-transparent cursor-pointer"
              />
            </label>
            <label className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-900/70 px-3 py-2 text-xs">
              <span>لون المفاصل</span>
              <input
                type="color"
                value={appearance.secondaryColor}
                onChange={(e) => onChangeAppearance({ ...appearance, secondaryColor: e.target.value })}
                className="w-7 h-7 rounded bg-transparent cursor-pointer"
              />
            </label>
            <label className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-900/70 px-3 py-2 text-xs">
              <span>لون العينين</span>
              <input
                type="color"
                value={appearance.eyeColor}
                onChange={(e) => onChangeAppearance({ ...appearance, eyeColor: e.target.value })}
                className="w-7 h-7 rounded bg-transparent cursor-pointer"
              />
            </label>
          </div>
        </section>

        {/* Outfits */}
        <section className="space-y-3 border-t border-slate-800/80 pt-5">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-200">
            <Shirt className="w-4 h-4 text-cyan-400" />
            <h3>الملابس</h3>
          </div>
          <div className="grid grid-cols-2 gap-2">
            {OUTFITS.map((item) => {
              const active = appearance.outfitStyle === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onChangeAppearance({ ...appearance, outfitStyle: item.id })}
                  className={`rounded-xl border px-3 py-2.5 text-xs font-medium transition-colors ${
                    active
                      ? 'border-cyan-400 bg-cyan-500/15 text-white'
                      : 'border-slate-800 bg-slate-900/70 text-slate-300 hover:bg-slate-800'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </div>
        </section>

        {/* Head Accessories */}
        <section className="space-y-3 border-t border-slate-800/80 pt-5">
          <h3 className="text-sm font-semibold text-slate-200">إكسسوارات الرأس</h3>
          <div className="grid grid-cols-2 gap-2">
            {ACCESSORIES.map((item) => {
              const active = appearance.accessoryStyle === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onChangeAppearance({ ...appearance, accessoryStyle: item.id })}
                  className={`rounded-xl border px-3 py-2.5 text-xs font-medium transition-colors ${
                    active
                      ? 'border-cyan-400 bg-cyan-500/15 text-white'
                      : 'border-slate-800 bg-slate-900/70 text-slate-300 hover:bg-slate-800'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </div>
        </section>

        {/* Eco Mode & 3D Tools */}
        <section className="space-y-3 border-t border-slate-800/80 pt-5">
          <button
            type="button"
            onClick={() => onChangeAppearance({ ...appearance, ecoMode: !appearance.ecoMode })}
            className={`w-full flex items-center justify-between rounded-xl border px-4 py-3 text-right transition-colors ${
              appearance.ecoMode
                ? 'border-emerald-400 bg-emerald-500/15 text-emerald-100'
                : 'border-slate-800 bg-slate-900/70 text-slate-200 hover:bg-slate-800'
            }`}
          >
            <div className="flex items-center gap-2.5">
              <BatteryCharging className="w-4 h-4 text-emerald-400" />
              <div>
                <div className="text-xs font-bold">الوضع الاقتصادي للأجهزة الضعيفة</div>
                <div className="text-[11px] text-slate-400">تقليل الظلال والجسيمات لحفظ البطارية والذاكرة</div>
              </div>
            </div>
            <span className="text-xs font-semibold">
              {appearance.ecoMode ? 'مفعّل' : 'معطّل'}
            </span>
          </button>

          <div className="grid grid-cols-2 gap-2 pt-1">
            <button
              type="button"
              onClick={onResetCamera}
              className="flex items-center justify-center gap-2 rounded-xl border border-slate-700 bg-slate-900 px-3 py-2.5 text-xs font-medium text-slate-200 hover:bg-slate-800 transition-colors"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>إعادة ضبط الكاميرا</span>
            </button>
            <button
              type="button"
              onClick={onExportGLB}
              className="flex items-center justify-center gap-2 rounded-xl border border-cyan-500/40 bg-cyan-500/15 px-3 py-2.5 text-xs font-medium text-cyan-200 hover:bg-cyan-500/25 transition-colors"
            >
              <Box className="w-3.5 h-3.5" />
              <span>تصدير نموذج GLB</span>
            </button>
          </div>
        </section>
      </div>
    </aside>
  );
};
