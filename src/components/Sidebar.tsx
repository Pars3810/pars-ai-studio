import React from 'react';
import {
  BarChart3,
  Clapperboard,
  Cpu,
  Film,
  LayoutDashboard,
  LogOut,
  Plug,
  PenLine,
  Share2,
  SlidersHorizontal,
  Users,
  X,
} from 'lucide-react';
import type { ActiveTab } from '../types';

interface SidebarProps {
  activeTab: ActiveTab;
  onSelectTab: (tab: ActiveTab) => void;
  onLogout: () => void;
  automationEnabled: boolean;
  flowCredits: number;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

const NAV_ITEMS: { id: ActiveTab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'overview', label: 'Ana Ekran', icon: LayoutDashboard },
  { id: 'write_video', label: 'Yazarak Video', icon: PenLine },
  { id: 'production', label: 'Video Üretimi', icon: Clapperboard },
  { id: 'api_hub', label: 'Harici API Merkezi', icon: Plug },
  { id: 'characters', label: 'Karakter Hafızası', icon: Users },
  { id: 'automation', label: 'Otomasyon Ayarları', icon: SlidersHorizontal },
  { id: 'social', label: 'Sosyal Medya', icon: Share2 },
  { id: 'analytics', label: 'Analiz & Büyüme', icon: BarChart3 },
  { id: 'architecture', label: 'Maliyet & Kurulum', icon: Cpu },
];

export function Sidebar({
  activeTab,
  onSelectTab,
  onLogout,
  automationEnabled,
  flowCredits,
  mobileOpen,
  onCloseMobile,
}: SidebarProps) {
  const navContent = (
    <div className="flex flex-col h-full bg-[#0F131B] border-r border-white/[0.08]">
      <div className="h-16 px-5 flex items-center justify-between border-b border-white/[0.08] shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <Film className="w-5 h-5 text-amber-400 shrink-0" />
          <span className="font-display font-semibold text-base tracking-tight text-white whitespace-nowrap truncate">
            PARS AI STUDIO
          </span>
        </div>
        <button
          type="button"
          onClick={onCloseMobile}
          className="lg:hidden p-1.5 text-slate-400 hover:text-white rounded-md"
          aria-label="Menüyü kapat"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <nav className="flex-1 p-3 space-y-1 overflow-y-auto" aria-label="Stüdyo gezinme">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                onSelectTab(item.id);
                onCloseMobile();
              }}
              className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                isActive
                  ? 'bg-amber-500/12 text-amber-300'
                  : 'text-slate-400 hover:text-slate-100 hover:bg-white/[0.04]'
              }`}
            >
              <Icon className={`w-4 h-4 shrink-0 ${isActive ? 'text-amber-400' : 'text-slate-500'}`} />
              <span className="truncate">{item.label}</span>
            </button>
          );
        })}
      </nav>

      <div className="p-4 border-t border-white/[0.08] space-y-3 shrink-0">
        <div className="space-y-1 text-xs">
          <div className="flex items-center justify-between text-slate-400">
            <span>Otomasyon</span>
            <span className={automationEnabled ? 'text-emerald-400 font-medium' : 'text-amber-400 font-medium'}>
              {automationEnabled ? 'Aktif' : 'Duraklatıldı'}
            </span>
          </div>
          <div className="flex items-center justify-between text-slate-400">
            <span>Flow Kredi Takibi</span>
            <span className="font-mono tabular-nums text-slate-200">{flowCredits.toLocaleString('tr-TR')}</span>
          </div>
        </div>

        <button
          type="button"
          onClick={onLogout}
          className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg text-xs font-medium text-slate-300 hover:text-white bg-white/[0.04] hover:bg-white/[0.08] transition-colors whitespace-nowrap"
        >
          <LogOut className="w-3.5 h-3.5" />
          <span>Oturumu Kapat</span>
        </button>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-[252px] shrink-0 h-screen sticky top-0">{navContent}</aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/70"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="relative z-10 w-[264px] max-w-[82vw] h-full">{navContent}</aside>
        </div>
      )}
    </>
  );
}
