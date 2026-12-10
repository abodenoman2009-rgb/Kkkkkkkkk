import React from 'react';
import { WifiOff } from 'lucide-react';
import { useOnlineStatus } from '../hooks/useOnlineStatus.ts';

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div
      role="status"
      className="fixed top-16 left-1/2 -translate-x-1/2 z-40 flex items-center gap-2 rounded-lg border border-amber-500/40 bg-amber-950/95 px-4 py-2 text-xs font-medium text-amber-200 shadow-lg"
    >
      <WifiOff className="w-4 h-4 shrink-0 text-amber-400" />
      <span>وضع عدم الاتصال: المحادثة الذكية والبحث يتطلبان الإنترنت، يمكنك تصفح المحادثات المحفوظة محلياً وتحريك الروبوت.</span>
    </div>
  );
};
