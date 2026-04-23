import { NavLink, useFetcher } from "@remix-run/react";
import { 
  PlusCircle, 
  LayoutDashboard, 
  Image as GalleryIcon, 
  Settings,
  MonitorPlay,
  Moon,
  Sun,
  Languages,
  Cpu,
  Waves,
  Music,
  X,
  RefreshCcw,
  CheckCircle2
} from "lucide-react";
import { cn } from "~/utils/ui";
import { useState, useEffect } from "react";
import { useTranslation } from "react-i18next";

interface UIShellProps {
  children: React.ReactNode;
  config?: { comfyUrl?: string; ttsUrl?: string; llmUrl?: string } | null;
  vocalCount?: number;
}

export function UIShell({ children, config, vocalCount = 0 }: UIShellProps) {
  const { t, i18n } = useTranslation();
  const [isDarkMode, setIsDarkMode] = useState(true);
  const [isInitialized, setIsInitialized] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const fetcher = useFetcher();

  const isSyncing = fetcher.formData?.get("intent") === "syncVocals";
  const isUpdatingConfig = fetcher.formData?.get("intent") === "updateConfig";

  // 安全获取端口
  const getPort = (urlStr?: string) => {
    try {
      if (!urlStr) return "N/A";
      return new URL(urlStr).port || "80";
    } catch {
      return "ERR";
    }
  };

  useEffect(() => {
    const savedTheme = localStorage.getItem("syntha-theme") || "dark";
    setIsDarkMode(savedTheme === "dark");
    setIsInitialized(true);
  }, []);

  useEffect(() => {
    if (!isInitialized) return;
    const html = document.documentElement;
    if (isDarkMode) {
      html.classList.add("dark");
      localStorage.setItem("syntha-theme", "dark");
    } else {
      html.classList.remove("dark");
      localStorage.setItem("syntha-theme", "light");
    }
  }, [isDarkMode, isInitialized]);

  const [nodeStatus, setNodeStatus] = useState({ comfy: false, tts: false });
  
  useEffect(() => {
    const checkNodes = async () => {
      try {
        const res = await fetch("/api/nodes-status");
        if (res.ok) {
          const data = await res.json();
          setNodeStatus(data);
        }
      } catch (e) {
        console.warn("Heartbeat failed", e);
      }
    };
    
    checkNodes();
    const timer = setInterval(checkNodes, 20000);
    return () => clearInterval(timer);
  }, []);

  if (!isInitialized) return null;

  const navItems = [
    { label: t("nav.create"), icon: PlusCircle, to: "/" },
    { label: t("nav.board"), icon: LayoutDashboard, to: "/board" },
    { label: t("nav.gallery"), icon: GalleryIcon, to: "/gallery" },
  ];

  const handleToggleLang = (e: React.MouseEvent) => {
    e.preventDefault();
    const nextLang = i18n.language.startsWith("zh") ? "en" : "zh";
    i18n.changeLanguage(nextLang);
  };

  return (
    <div className="flex h-screen overflow-hidden bg-slate-50 dark:bg-[#020617] text-slate-900 dark:text-slate-100 transition-colors duration-500 font-sans">
      <div className="fixed inset-0 pointer-events-none opacity-20 overflow-hidden">
        <div className="absolute -top-[10%] -left-[10%] w-[40%] h-[40%] bg-blue-500 blur-[120px] rounded-full animate-pulse" />
      </div>

      <aside className="w-72 relative z-10 flex flex-col shrink-0 p-6">
        <div className="h-full bg-white/60 dark:bg-slate-900/40 backdrop-blur-2xl border border-white/20 dark:border-white/5 rounded-[2.5rem] flex flex-col shadow-2xl">
          <div className="p-8">
            <div className="flex items-center gap-4">
              <div className="w-12 h-12 bg-blue-600 rounded-2xl flex items-center justify-center text-white shadow-lg">
                <MonitorPlay className="w-7 h-7" />
              </div>
              <h1 className="text-2xl font-black italic tracking-tighter">Syntha</h1>
            </div>
          </div>

          <nav className="flex-1 px-4 space-y-3 mt-4">
            {navItems.map((item) => (
              <NavLink key={item.to} to={item.to} className={({ isActive }) => cn(
                "flex items-center gap-3 px-5 py-4 rounded-2xl text-sm font-bold transition-all duration-300",
                isActive ? "bg-blue-600 text-white shadow-lg shadow-blue-600/20 scale-105" : "text-slate-400 hover:text-slate-900 dark:hover:text-white"
              )}>
                <item.icon className="w-5 h-5 shrink-0" />
                <span>{item.label}</span>
              </NavLink>
            ))}
          </nav>

          <div className="px-6 py-6">
            <div className="bg-slate-50 dark:bg-black/20 rounded-2xl p-4 border border-slate-100 dark:border-white/5 space-y-3">
               <h4 className="text-[10px] font-black text-slate-400 uppercase tracking-widest">{t("common.engine_nodes")}</h4>
               <div className="space-y-2.5 font-mono text-[10px] font-bold">
                  <div className="flex items-center justify-between">
                     <div className="flex items-center gap-2 text-slate-400"><Cpu className={cn("w-3.5 h-3.5", nodeStatus.comfy ? "text-emerald-500" : "text-red-500")} /> COMFY</div>
                     <span className={cn(nodeStatus.comfy ? "text-emerald-500" : "text-red-500")}>{getPort(config?.comfyUrl)}</span>
                  </div>
                  <div className="flex items-center justify-between">
                     <div className="flex items-center gap-2 text-slate-400"><Waves className={cn("w-3.5 h-3.5", nodeStatus.tts ? "text-emerald-500" : "text-red-500")} /> EdgeTTS</div>
                     <span className={cn(nodeStatus.tts ? "text-emerald-500" : "text-red-500")}>{getPort(config?.ttsUrl)}</span>
                  </div>
                  <div className="flex items-center justify-between">
                     <div className="flex items-center gap-2 text-slate-400"><Music className={cn("w-3.5 h-3.5", nodeStatus.media ? "text-emerald-500" : "text-red-500")} /> Media</div>
                     <span className={cn(nodeStatus.media ? "text-emerald-500" : "text-red-500")}>{getPort(config?.llmUrl?.replace(":8101", ":8104"))}</span>
                  </div>
               </div>
            </div>
          </div>

          <div className="p-4 border-t border-slate-100 dark:border-white/5 space-y-2">
            <button type="button" onClick={handleToggleLang} className="w-full flex items-center justify-between px-5 py-3 rounded-xl text-slate-400 hover:bg-white/5 transition-all">
              <div className="flex items-center gap-3"><Languages className="w-5 h-5 text-indigo-500" /><span className="text-xs font-bold uppercase">{t("common.lang")}</span></div>
              <span className="text-[10px] font-black bg-slate-200 dark:bg-slate-800 px-2 py-1 rounded-md">{i18n.language.startsWith("zh") ? "中" : "EN"}</span>
            </button>
            <button type="button" onClick={() => setIsDarkMode(!isDarkMode)} className="w-full flex items-center justify-between px-5 py-3 rounded-xl text-slate-400 hover:bg-white/5 transition-all">
              <div className="flex items-center gap-3">{isDarkMode ? <Sun className="w-5 h-5 text-amber-500" /> : <Moon className="w-5 h-5 text-blue-500" />}<span className="text-xs font-bold uppercase">{isDarkMode ? t("common.light") : t("common.dark")}</span></div>
            </button>
            <button onClick={() => setShowSettings(true)} className="w-full flex items-center gap-3 px-5 py-3 rounded-xl text-xs font-bold uppercase transition-all text-slate-400 hover:text-blue-500 hover:bg-white/5">
              <Settings className="w-5 h-5" /><span>{t("nav.settings")}</span>
            </button>
          </div>
        </div>
      </aside>

      <main className="flex-1 relative z-10 flex flex-col p-6 overflow-hidden">
        <div className="h-full bg-white/40 dark:bg-slate-900/20 backdrop-blur-3xl border border-white/20 dark:border-white/5 rounded-[3rem] overflow-y-auto shadow-2xl custom-scrollbar">
          <div className="max-w-7xl mx-auto w-full p-12">{children}</div>
        </div>
      </main>

      {/* Settings Modal */}
      {showSettings && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-6 animate-in fade-in duration-300">
          <div className="absolute inset-0 bg-slate-950/60 backdrop-blur-md" onClick={() => setShowSettings(false)} />
          <div className="relative w-full max-w-4xl bg-white dark:bg-slate-900 rounded-[3rem] shadow-2xl border border-white/10 overflow-hidden animate-in zoom-in-95 duration-300">
             <div className="p-10 border-b border-slate-100 dark:border-white/5 flex justify-between items-center">
                <div>
                   <h2 className="text-3xl font-black italic tracking-tighter uppercase">System_Core</h2>
                   <p className="text-xs text-slate-500 font-bold uppercase tracking-widest mt-1">Orchestration parameters & Node management</p>
                </div>
                <button onClick={() => setShowSettings(false)} className="w-12 h-12 rounded-2xl bg-slate-100 dark:bg-white/5 flex items-center justify-center text-slate-400 hover:text-red-500 transition-all">
                   <X className="w-6 h-6" />
                </button>
             </div>

             <div className="p-10 space-y-10">
                <fetcher.Form method="post" action="/">
                  <input type="hidden" name="intent" value="updateConfig" />
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8 mb-8">
                    <div className="space-y-3">
                      <label className="text-[10px] font-black uppercase text-slate-400 tracking-widest px-1">ComfyUI_Endpoint</label>
                      <input name="comfyUrl" defaultValue={config?.comfyUrl} className="w-full bg-slate-50 dark:bg-black/40 border border-slate-200 dark:border-white/5 rounded-2xl p-4 text-xs font-mono" />
                    </div>
                    <div className="space-y-3">
                      <label className="text-[10px] font-black uppercase text-slate-400 tracking-widest px-1">TTS_API_Port</label>
                      <input name="ttsUrl" defaultValue={config?.ttsUrl} className="w-full bg-slate-50 dark:bg-black/40 border border-slate-200 dark:border-white/5 rounded-2xl p-4 text-xs font-mono" />
                    </div>
                    <div className="space-y-3">
                      <label className="text-[10px] font-black uppercase text-slate-400 tracking-widest px-1">LLM_Optimizer_Node</label>
                      <input name="llmUrl" defaultValue={config?.llmUrl} className="w-full bg-slate-50 dark:bg-black/40 border border-slate-200 dark:border-white/5 rounded-2xl p-4 text-xs font-mono" />
                    </div>
                  </div>
                  <button type="submit" disabled={isUpdatingConfig} className="w-full py-5 rounded-2xl bg-blue-600 text-white font-black text-xs uppercase tracking-widest shadow-xl flex items-center justify-center gap-3 disabled:opacity-50">
                    {isUpdatingConfig ? <RefreshCcw className="w-4 h-4 animate-spin" /> : <Settings className="w-4 h-4" />}
                    {isUpdatingConfig ? "Updating..." : "Apply_System_Parameters"}
                  </button>
                </fetcher.Form>

                <div className="bg-slate-50 dark:bg-black/20 rounded-[2.5rem] p-8 flex items-center justify-between border border-slate-100 dark:border-white/5">
                   <div className="flex items-center gap-6">
                      <div className="w-14 h-14 bg-orange-500/10 rounded-2xl flex items-center justify-center text-orange-500 border border-orange-500/20">
                         <Waves className="w-7 h-7" />
                      </div>
                      <div>
                         <h3 className="text-lg font-black uppercase tracking-tighter italic">Vocal_Library_Bridge</h3>
                         <p className="text-[10px] text-slate-500 font-bold uppercase tracking-widest mt-0.5">Cached: <span className="text-blue-500">{vocalCount}</span> Voices</p>
                      </div>
                   </div>
                   <fetcher.Form method="post" action="/">
                      <input type="hidden" name="intent" value="syncVocals" />
                      <button type="submit" disabled={isSyncing} className={cn("px-8 py-4 rounded-2xl font-black text-[10px] uppercase tracking-widest transition-all flex items-center gap-3 shadow-xl", isSyncing ? "bg-slate-100 dark:bg-slate-800 text-slate-400" : "bg-orange-500 hover:bg-orange-400 text-white")}>
                         {isSyncing ? <RefreshCcw className="w-3.5 h-3.5 animate-spin" /> : <RefreshCcw className="w-3.5 h-3.5" />}
                         {isSyncing ? "Syncing..." : "Sync_Voices"}
                      </button>
                   </fetcher.Form>
                </div>
             </div>
          </div>
        </div>
      )}
    </div>
  );
}
