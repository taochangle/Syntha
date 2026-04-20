import { useState, useRef } from "react";
import { json, type ActionFunctionArgs } from "@remix-run/node";
import { useFetcher } from "@remix-run/react";
import { PrismaClient } from "@prisma/client";
import { TaskCoordinator } from "~/services/coordinator.server";
import { 
  Type, 
  Image as ImageIcon, 
  Mic, 
  Send, 
  Terminal,
  Info,
  ChevronRight,
  PlusCircle,
  Play,
  Pause,
  Check
} from "lucide-react";
import { cn } from "~/utils/ui";
import { useTranslation } from "react-i18next";

export async function action({ request }: ActionFunctionArgs) {
  const formData = await request.formData();
  const title = formData.get("title") as string;
  const imagePrompt = formData.get("imagePrompt") as string;
  const voiceRefPath = formData.get("voiceRefPath") as string;

  const prisma = new PrismaClient();
  const task = await prisma.task.create({
    data: { title, imagePrompt, voiceRefPath, status: "PENDING", progress: 0 }
  });

  const coordinator = new TaskCoordinator();
  coordinator.runTask(task.id);

  return json({ success: true, taskId: task.id });
}

export default function CreateTask() {
  const { t } = useTranslation();
  const fetcher = useFetcher();
  const [caption, setCaption] = useState("");
  const isSubmitting = fetcher.state !== "idle";

  // 音色试听状态
  const [selectedVoice, setSelectedVoice] = useState("/Volumes/970EVO/WebProject/Syntha/assets/voice_refs/default.wav");
  const [playingVoice, setPlayingVoice] = useState<string | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const voiceOptions = [
    { id: "soft_male", label: "Default Male (Soft)", path: "/Volumes/970EVO/WebProject/Syntha/assets/voice_refs/default.wav" },
    { id: "female_act", label: "Energetic Female", path: "/Volumes/970EVO/WebProject/Syntha/assets/voice_refs/energetic_female.wav" },
    { id: "deep_narrator", label: "Narrator (Deep)", path: "/Volumes/970EVO/WebProject/Syntha/assets/voice_refs/narrator.wav" },
  ];

  const togglePreview = (path: string) => {
    if (playingVoice === path) {
      audioRef.current?.pause();
      setPlayingVoice(null);
    } else {
      setPlayingVoice(path);
      if (audioRef.current) {
        audioRef.current.src = `/resources/voice?path=${encodeURIComponent(path)}`;
        audioRef.current.play();
      }
    }
  };

  return (
    <div className="space-y-10">
      <audio ref={audioRef} onEnded={() => setPlayingVoice(null)} className="hidden" />
      
      <header>
        <h2 className="text-3xl font-black tracking-tight flex items-center gap-3 text-slate-800 dark:text-white">
          <PlusCircle className="text-blue-600 w-8 h-8" />
          {t("create.title")}
        </h2>
        <p className="text-slate-500 mt-2 font-medium">{t("create.subtitle")}</p>
      </header>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-10">
        {/* Left Column: Form */}
        <div className="lg:col-span-7">
          <fetcher.Form method="post" className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-8 shadow-sm space-y-8">
            {/* Caption Input */}
            <div className="space-y-3">
              <label className="flex items-center gap-2 text-sm font-bold text-slate-700 dark:text-slate-300">
                <Type className="w-4 h-4 text-blue-500" />
                {t("create.caption")}
              </label>
              <div className="relative">
                <textarea
                  name="title"
                  value={caption}
                  onChange={(e) => setCaption(e.target.value)}
                  className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 min-h-[140px] focus:ring-4 focus:ring-blue-500/10 focus:border-blue-500 transition-all outline-none text-sm leading-relaxed"
                  placeholder={t("create.caption_placeholder")}
                  required
                />
                <div className="absolute bottom-4 right-4 text-[10px] font-mono font-bold text-slate-400 bg-white dark:bg-slate-900 px-2 py-1 rounded-md border border-slate-100 dark:border-slate-800">
                  {caption.length} / 500
                </div>
              </div>
            </div>

            {/* Prompt Input */}
            <div className="space-y-3">
              <label className="flex items-center gap-2 text-sm font-bold text-slate-700 dark:text-slate-300">
                <ImageIcon className="w-4 h-4 text-emerald-500" />
                {t("create.prompt")}
              </label>
              <textarea
                name="imagePrompt"
                className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 min-h-[100px] focus:ring-4 focus:ring-emerald-500/10 focus:border-emerald-500 transition-all outline-none text-sm leading-relaxed"
                placeholder={t("create.prompt_placeholder")}
                required
              />
            </div>

            {/* Voice Gallery */}
            <div className="space-y-3">
              <label className="flex items-center gap-2 text-sm font-bold text-slate-700 dark:text-slate-300 mb-4">
                <Mic className="w-4 h-4 text-orange-500" />
                {t("create.voice")}
              </label>
              
              <input type="hidden" name="voiceRefPath" value={selectedVoice} />
              
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {voiceOptions.map((opt) => (
                  <div 
                    key={opt.id}
                    onClick={() => setSelectedVoice(opt.path)}
                    className={cn(
                      "relative group p-4 rounded-2xl border-2 transition-all cursor-pointer flex items-center justify-between",
                      selectedVoice === opt.path 
                        ? "bg-blue-50/50 dark:bg-blue-900/10 border-blue-500 shadow-md shadow-blue-500/5" 
                        : "bg-white dark:bg-slate-950 border-slate-100 dark:border-slate-800 hover:border-slate-200 shadow-sm"
                    )}
                  >
                    <div className="flex items-center gap-4">
                       <button
                         type="button"
                         onClick={(e) => { e.stopPropagation(); togglePreview(opt.path); }}
                         className={cn(
                           "w-10 h-10 rounded-full flex items-center justify-center transition-colors shadow-sm",
                           playingVoice === opt.path 
                            ? "bg-orange-500 text-white animate-pulse" 
                            : "bg-slate-100 dark:bg-slate-800 text-slate-500 hover:bg-slate-200 dark:hover:bg-slate-700"
                         )}
                       >
                         {playingVoice === opt.path ? <Pause className="w-4 h-4 fill-current" /> : <Play className="w-4 h-4 fill-current ml-0.5" />}
                       </button>
                       <div>
                         <p className="text-xs font-bold text-slate-700 dark:text-slate-200">{opt.label}</p>
                         <p className="text-[10px] text-slate-400 font-mono mt-0.5">REF_AUDIO_PATH</p>
                       </div>
                    </div>
                    {selectedVoice === opt.path && (
                      <div className="w-5 h-5 bg-blue-500 rounded-full flex items-center justify-center text-white ring-4 ring-blue-500/10">
                        <Check className="w-3 h-3 stroke-[4]" />
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>

            <button
              type="submit"
              disabled={isSubmitting}
              className={cn(
                "w-full py-5 rounded-2xl font-black text-sm uppercase tracking-widest transition-all flex items-center justify-center gap-3 shadow-lg shadow-blue-500/20 active:scale-[0.98]",
                isSubmitting 
                  ? "bg-slate-100 dark:bg-slate-800 text-slate-400 cursor-not-allowed" 
                  : "bg-blue-600 hover:bg-blue-500 text-white"
              )}
            >
              {isSubmitting ? (
                <>
                  <div className="w-5 h-5 border-2 border-slate-400 border-t-transparent rounded-full animate-spin" />
                  {t("create.submitting")}
                </>
              ) : (
                <>
                  <Send className="w-5 h-5" />
                  {t("create.submit")}
                </>
              )}
            </button>
          </fetcher.Form>
        </div>

        {/* Right Column: Console Preview (已恢复) */}
        <div className="lg:col-span-5 space-y-6">
          <div className="bg-slate-950 rounded-3xl border border-slate-800 shadow-2xl overflow-hidden flex flex-col h-[640px]">
            {/* Console Header */}
            <div className="bg-slate-900 px-6 py-4 border-b border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <Terminal className="w-4 h-4 text-slate-400" />
                <span className="text-xs font-bold font-mono text-slate-400 tracking-wider">{t("create.console_title")}</span>
              </div>
              <div className="flex gap-1.5">
                <div className="w-2.5 h-2.5 rounded-full bg-red-500/20 border border-red-500/50" />
                <div className="w-2.5 h-2.5 rounded-full bg-amber-500/20 border border-amber-500/50" />
                <div className="w-2.5 h-2.5 rounded-full bg-emerald-500/20 border border-emerald-500/50" />
              </div>
            </div>

            {/* Console Content */}
            <div className="flex-1 p-10 flex flex-col items-center justify-center text-center space-y-8">
              <div className="w-24 h-24 bg-slate-900 rounded-[2rem] flex items-center justify-center border border-slate-800 relative group">
                 <div className="absolute inset-0 bg-blue-500/5 blur-3xl rounded-full animate-pulse group-hover:bg-blue-500/10 transition-colors" />
                 <Info className="w-10 h-10 text-slate-600 group-hover:text-blue-500 transition-colors duration-500" />
              </div>
              <div className="max-w-[280px] space-y-3">
                <h4 className="text-slate-200 font-black tracking-tight text-lg">Orchestration Standby</h4>
                <p className="text-slate-500 text-sm leading-relaxed font-medium">
                  {t("create.ready_msg")}
                </p>
              </div>
              
              <div className="grid grid-cols-2 gap-3 w-full max-w-[320px]">
                {["COMFYUI", "F5_TTS", "FFMPEG", "PLAYWRIGHT"].map(node => (
                  <div key={node} className="bg-slate-900/50 border border-slate-800 py-3 px-4 rounded-xl flex items-center gap-2">
                    <div className="w-1.5 h-1.5 rounded-full bg-slate-700" />
                    <span className="text-[10px] font-black font-mono text-slate-500">{node}</span>
                  </div>
                ))}
              </div>
            </div>

            {/* Console Footer */}
            <div className="bg-slate-900/50 p-8 border-t border-slate-800">
               <div className="flex items-center gap-4 px-5 py-4 bg-slate-950 rounded-2xl border border-slate-800 text-[10px] font-mono text-slate-500 shadow-inner">
                  <span className="text-blue-500 font-black uppercase tracking-tighter">System</span>
                  <span className="w-1 h-1 bg-slate-800 rounded-full" />
                  <span className="animate-pulse font-bold tracking-widest uppercase">Awaiting_Instruction_Stream...</span>
               </div>
            </div>
          </div>

          {/* Quick Tips */}
          <div className="bg-blue-600/5 border border-blue-500/10 rounded-2xl p-6">
            <h5 className="text-xs font-black uppercase tracking-widest text-blue-500 mb-4 flex items-center gap-2">
              <div className="w-1.5 h-1.5 bg-blue-500 rounded-full" />
              Agent Guidelines
            </h5>
            <ul className="space-y-4">
              {[
                "Use descriptive prompts for higher visual fidelity.",
                "Verify Playwright login session in Settings.",
                "Ensure local ComfyUI & F5-TTS servers are online."
              ].map((tip, i) => (
                <li key={i} className="flex items-start gap-3 text-xs text-slate-600 dark:text-slate-400 font-semibold leading-snug">
                  <ChevronRight className="w-4 h-4 text-blue-500 mt-0.5 shrink-0" />
                  {tip}
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
}
