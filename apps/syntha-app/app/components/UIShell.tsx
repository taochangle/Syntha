import { NavLink } from "@remix-run/react";
import { 
  PlusCircle, 
  LayoutDashboard, 
  Image as GalleryIcon, 
  Settings,
  MonitorPlay,
  Moon,
  Sun,
  Languages
} from "lucide-react";
import { cn } from "~/utils/ui";
import { useState, useEffect } from "react";
import { useTranslation } from "react-i18next";

export function UIShell({ children }: { children: React.ReactNode }) {
  const { t, i18n } = useTranslation();
  const [isDarkMode, setIsDarkMode] = useState(false);

  // 1. 处理明暗模式切换
  useEffect(() => {
    const html = document.documentElement;
    if (isDarkMode) {
      html.classList.add("dark");
    } else {
      html.classList.remove("dark");
    }
  }, [isDarkMode]);

  const navItems = [
    { label: t("nav.create"), icon: PlusCircle, to: "/" },
    { label: t("nav.board"), icon: LayoutDashboard, to: "/board" },
    { label: t("nav.gallery"), icon: GalleryIcon, to: "/gallery" },
  ];

  // 2. 修正语言切换逻辑
  const handleToggleLang = () => {
    const nextLang = i18n.language.startsWith("zh") ? "en" : "zh";
    i18n.changeLanguage(nextLang);
  };

  return (
    <div className="flex h-screen overflow-hidden bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      <aside className="w-64 bg-slate-50 dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800 flex flex-col shrink-0 transition-colors duration-300">
        <div className="p-8">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 bg-blue-600 rounded-xl flex items-center justify-center text-white shadow-lg shadow-blue-500/20">
              <MonitorPlay className="w-6 h-6" />
            </div>
            <div>
              <h1 className="text-xl font-black uppercase tracking-tight">Syntha</h1>
              <p className="text-[10px] text-slate-500 font-bold tracking-widest uppercase tracking-tighter">PRO v1.0</p>
            </div>
          </div>
        </div>

        <nav className="flex-1 px-4 space-y-2 mt-4">
          {navItems.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              className={({ isActive }) =>
                cn(
                  "flex items-center gap-3 px-4 py-3.5 rounded-xl text-sm font-semibold transition-all group",
                  isActive 
                    ? "bg-white dark:bg-slate-800 text-blue-600 dark:text-blue-400 shadow-sm border border-slate-200 dark:border-slate-700" 
                    : "text-slate-500 hover:text-slate-900 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800/50"
                )
              }
            >
              <item.icon className="w-5 h-5 shrink-0" />
              <span className="truncate">{item.label}</span>
            </NavLink>
          ))}
        </nav>

        <div className="p-4 border-t border-slate-200 dark:border-slate-800 space-y-2">
          {/* Language Switcher */}
          <button 
            type="button"
            onClick={handleToggleLang}
            className="w-full flex items-center justify-between px-4 py-3 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 transition-all cursor-pointer"
          >
            <div className="flex items-center gap-3">
              <Languages className="w-5 h-5 text-indigo-500" />
              <span className="text-sm font-semibold uppercase">{t("common.lang")}</span>
            </div>
            <span className="text-[10px] font-black uppercase bg-slate-200 dark:bg-slate-800 px-2.5 py-1 rounded-lg">
              {i18n.language.startsWith("zh") ? "CN" : "EN"}
            </span>
          </button>

          {/* Theme Switcher */}
          <button 
            type="button"
            onClick={() => setIsDarkMode(!isDarkMode)}
            className="w-full flex items-center justify-between px-4 py-3 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 transition-all cursor-pointer"
          >
            <div className="flex items-center gap-3 text-sm font-semibold">
              {isDarkMode ? <Sun className="w-5 h-5 text-amber-500" /> : <Moon className="w-5 h-5 text-blue-500" />}
              <span>{isDarkMode ? t("common.light") : t("common.dark")}</span>
            </div>
            <div className={cn(
              "w-9 h-5 rounded-full p-1 transition-colors relative",
              isDarkMode ? "bg-blue-600" : "bg-slate-300"
            )}>
              <div className={cn(
                "w-3 h-3 bg-white rounded-full transition-transform",
                isDarkMode ? "translate-x-4" : "translate-x-0"
              )} />
            </div>
          </button>
        </div>
      </aside>

      <main className="flex-1 overflow-y-auto p-10">
        <div className="max-w-5xl mx-auto">
          {children}
        </div>
      </main>
    </div>
  );
}
