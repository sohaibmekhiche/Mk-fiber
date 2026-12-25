import React from 'react';
import { 
  LayoutDashboard, 
  Users, 
  FolderKanban, 
  Receipt, 
  Settings 
} from 'lucide-react';

export type MainTabType = 'dashboard' | 'workers' | 'files' | 'expenses' | 'settings' | 'attendance' | 'finances' | 'more' | 'project_finances' | 'admin';

interface Props {
  activeTab: MainTabType;
  onChangeTab: (tab: MainTabType) => void;
  unsettledWorkersCount?: number;
}

export const BottomNav: React.FC<Props> = ({
  activeTab,
  onChangeTab,
  unsettledWorkersCount = 0,
}) => {
  const tabs: { id: MainTabType; label: string; icon: React.FC<{ className?: string }>; badge?: number }[] = [
    { id: 'dashboard', label: 'الرئيسية', icon: LayoutDashboard },
    { id: 'workers', label: 'العمال', icon: Users, badge: unsettledWorkersCount > 0 ? unsettledWorkersCount : undefined },
    { id: 'files', label: 'الملفات', icon: FolderKanban },
    { id: 'expenses', label: 'المصاريف', icon: Receipt },
    { id: 'settings', label: 'الإعدادات', icon: Settings },
  ];

  return (
    <nav className="fixed bottom-0 left-0 right-0 z-40 bg-white/95 dark:bg-slate-900/95 backdrop-blur-lg border-t border-slate-200 dark:border-slate-800 shadow-[0_-4px_20px_rgba(15,23,42,0.06)] dark:shadow-2xl transition-colors duration-200">
      <div className="max-w-md mx-auto flex items-center justify-around px-2 py-1">
        {tabs.map(tab => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => onChangeTab(tab.id)}
              className={`relative flex flex-col items-center justify-center py-1 px-3 rounded-xl transition-all duration-200 select-none ${
                isActive
                  ? 'text-amber-600 dark:text-amber-400 font-bold'
                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 font-normal'
              }`}
            >
              <div className="relative">
                <Icon className={`w-5 h-5 transition-transform ${isActive ? 'scale-110 stroke-[2.5]' : 'stroke-[1.8]'}`} />
                {tab.badge && tab.badge > 0 && (
                  <span className="absolute -top-1.5 -left-2 min-w-[16px] h-4 px-1 rounded-full bg-amber-500 text-slate-950 text-[10px] font-black flex items-center justify-center shadow-sm">
                    {tab.badge}
                  </span>
                )}
              </div>
              <span className={`text-[11px] mt-1 ${isActive ? 'text-amber-600 dark:text-amber-400' : 'text-slate-500 dark:text-slate-400'}`}>
                {tab.label}
              </span>
              {isActive && (
                <span className="w-1.5 h-1.5 rounded-full bg-amber-500 dark:bg-amber-400 mt-0.5"></span>
              )}
            </button>
          );
        })}
      </div>
    </nav>
  );
};
