import { useState, useRef, useEffect, useMemo } from "react";
import { json, type ActionFunctionArgs, type LoaderFunctionArgs } from "@remix-run/node";
import { useLoaderData, useFetcher, useNavigate } from "@remix-run/react";
import { TaskCoordinator } from "~/services/coordinator.server";
import { prisma } from "~/services/db.server";
import { 
  Type, 
  Image as ImageIcon, 
  Mic, 
  Terminal,
  Info,
  Play,
  Pause,
  Check,
  Zap,
  Maximize2,
  ChevronRight,
  ChevronLeft,
  Settings2,
  Sparkles,
  MapPin,
  RefreshCw,
  Globe2,
  ChevronDown,
  Wand2,
  Loader2,
  CheckCircle2,
  Brain,
  Video,
  Music,
  Plus,
  X
} from "lucide-react";
import { cn } from "~/utils/ui";
import { useTranslation } from "react-i18next";

export async function loader() {
  const [vocals, bgms] = await Promise.all([
    prisma.vocal.findMany({ orderBy: { label: "asc" } }),
    prisma.bgm.findMany({ orderBy: { createdAt: "desc" }, take: 20 })
  ]);
  return json({ vocals: vocals || [], bgms: bgms || [] });
}

export async function action({ request }: ActionFunctionArgs) {
  const { v4: uuidv4 } = await import("uuid");
  const axios = (await import("axios")).default;
  const { storage } = await import("~/services/storage.server");
  
  const formData = await request.formData();
  const intent = formData.get("intent");
  const config = await prisma.systemConfig.findUnique({ where: { id: 'global' } });
  const llmApi = config?.llmUrl || process.env.LLM_API || "http://127.0.0.1:8101";

  if (intent === "aiGenerateMusic") {
    const prompt = formData.get("prompt") as string;
    const model = formData.get("model") as string || "music-2.6";

    try {
      const mediaApi = config?.llmUrl?.replace(":8101", ":8104") || "http://127.0.0.1:8104";
      const response = await axios.post(`${mediaApi}/generate_bgm`, {
        prompt: prompt,
        model: model
      }, { timeout: 300000 });

      const musicData = response.data;
      let cloudPath = "";
      
      if (musicData.type === "url") {
        cloudPath = await storage.upload(musicData.audio_url, `bgm/${uuidv4()}.mp3`);
      } else {
        cloudPath = await storage.upload(musicData.local_path, `bgm/${uuidv4()}.mp3`);
      }

      const bgm = await prisma.bgm.create({
        data: {
          prompt,
          filePath: cloudPath,
          duration: Math.floor(musicData.duration || 0),
          name: prompt.substring(0, 20)
        }
      });

      return json({ success: true, bgm, type: "BGM", intent: "aiGenerateMusic" });
    } catch (e: any) {
      const errorMsg = e.response?.data?.detail || e.message;
      console.error("[Media Service Error]:", errorMsg);
      return json({ success: false, error: errorMsg }, { status: 500 });
    }
  }

  if (intent === "aiTranslate") {
    const text = formData.get("content") as string;
    try {
      const res = await axios.post(`${llmApi}/translate_caption`, { content: text });
      return json({ success: true, result: res.data.translated_text, type: "AI", intent: "aiTranslate" });
    } catch (e: any) {
      return json({ success: false, error: e.message }, { status: 500 });
    }
  }

  if (intent === "aiOptimize") {
    const type = formData.get("type");
    const text = formData.get("content") as string;
    const endpoint = type === "vocal" ? "optimize_vocal" : (type === "director" ? "director_mode" : "generate_prompt");
    try {
      const res = await axios.post(`${llmApi}/${endpoint}`, { content: text });
      const result = res.data.optimized_text || res.data.prompt || res.data.prompts;
      return json({ success: true, result, type: "AI", intent: "aiOptimize", optimizeType: type });
    } catch (e: any) {
      return json({ success: false, error: e.message }, { status: 500 });
    }
  }

  const title = formData.get("title") as string;
  const captionEn = formData.get("captionEn") as string;
  let imagePrompt = formData.get("imagePrompt") as string;
  const voice = formData.get("voice") as string;
  const resolution = formData.get("resolution") as string;
  const subtitleType = formData.get("subtitleType") as string;
  const bgmId = formData.get("bgmId") as string;
  const bgmPrompt = formData.get("bgmPrompt") as string;
  const bgmModel = formData.get("bgmModel") as string || "music-2.6";

  if (!title || !imagePrompt) return json({ success: false }, { status: 400 });

  imagePrompt = `${imagePrompt} RES:${resolution}`;
  const task = await prisma.task.create({ 
    data: { 
      title, 
      captionEn,
      imagePrompt, 
      voiceRefPath: voice, 
      subtitleType,
      bgmId: bgmId || null,
      bgmPrompt: (bgmId ? null : bgmPrompt) || null,
      bgmModel: bgmModel,
      status: "PENDING", 
      progress: 0 
    } 
  });
  const coordinator = new TaskCoordinator();
  coordinator.runTask(task.id);
  return json({ success: true, taskId: task.id, type: "TASK" });
}

export default function CreateTask() {
  const { t } = useTranslation();
  const loaderData = useLoaderData<typeof loader>();
  const vocals = loaderData?.vocals || [];
  const initialBgms = loaderData?.bgms || [];

  const [bgms, setBgms] = useState(initialBgms);
  const fetcher = useFetcher<any>();
  const navigate = useNavigate();
  
  const [step, setStep] = useState(1);
  const [caption, setCaption] = useState("");
  const [captionEn, setCaptionEn] = useState("");
  const [imagePrompt, setImagePrompt] = useState("");
  const [subtitleType, setSubtitleType] = useState("NONE"); // NONE, CN, BILIN
  const [resolution, setResolution] = useState("720x1280");
  const [selectedLang, setSelectedLang] = useState("zh");
  const [selectedGender, setSelectedGender] = useState("Female");
  const [selectedRegion, setSelectedRegion] = useState("All");
  const [selectedVoice, setSelectedVoice] = useState("");
  const [selectedBgm, setSelectedBgm] = useState<string | null>(null);
  const [bgmPrompt, setBgmPrompt] = useState("");
  const [bgmModel, setBgmModel] = useState("music-2.6");
  const [bgmMode, setBgmMode] = useState<"library" | "generate">("generate");

  useEffect(() => {
    const savedCaption = localStorage.getItem("syntha-draft-caption");
    const savedPrompt = localStorage.getItem("syntha-draft-prompt");
    if (savedCaption) setCaption(savedCaption);
    if (savedPrompt) setImagePrompt(savedPrompt);
  }, []);

  useEffect(() => { localStorage.setItem("syntha-draft-caption", caption); }, [caption]);
  useEffect(() => { localStorage.setItem("syntha-draft-prompt", imagePrompt); }, [imagePrompt]);

  const isSubmitting = fetcher.state !== "idle" && fetcher.formData?.get("intent") === "create";
  const isAIOptimizing = fetcher.state !== "idle" && fetcher.formData?.get("intent") === "aiOptimize";
  const isAITranslating = fetcher.state !== "idle" && fetcher.formData?.get("intent") === "aiTranslate";
  const isBgmGenerating = fetcher.state !== "idle" && fetcher.formData?.get("intent") === "aiGenerateMusic";

  useEffect(() => {
    if (fetcher.data?.success) {
      if (fetcher.data.type === "TASK") {
        setTimeout(() => navigate("/board"), 800);
      } else if (fetcher.data.type === "AI") {
        if (fetcher.data.intent === "aiTranslate") {
          setCaptionEn(fetcher.data.result || "");
        } else if (fetcher.data.intent === "aiOptimize") {
          if (fetcher.data.optimizeType === "director" || fetcher.data.optimizeType === "prompt") {
            setImagePrompt(fetcher.data.result || "");
          } else {
            setCaption(fetcher.data.result || "");
          }
        }
      } else if (fetcher.data.type === "BGM") {
        setBgms((prev: any) => [fetcher.data.bgm, ...prev]);
        setSelectedBgm(fetcher.data.bgm.id);
        setBgmPrompt("");
      }
    }
  }, [fetcher.data, navigate]);

  const resOptions = [
    { label: "720 x 1280", value: "720x1280", ratio: "9:16", desc: "Mobile Std" },
    { label: "1080 x 1920", value: "1080x1920", ratio: "9:16", desc: "Mobile HD" },
    { label: "1280 x 720", value: "1280x720", ratio: "16:9", desc: "PC Std" },
    { label: "1920 x 1080", value: "1920x1080", ratio: "16:9", desc: "PC HD" },
    { label: "512 x 512", value: "512x512", ratio: "1:1", desc: "Fast" },
    { label: "1024 x 1024", value: "1024x1024", ratio: "1:1", desc: "Detailed" },
  ];

  const availableLangs = useMemo(() => {
    const langs = new Set<string>();
    vocals.forEach(v => langs.add(v.lang.split("-")[0].toLowerCase()));
    return Array.from(langs).sort();
  }, [vocals]);

  const availableGenders = useMemo(() => {
    const genders = new Set<string>();
    vocals.filter(v => v.lang.toLowerCase().startsWith(selectedLang)).forEach(v => genders.add(v.gender));
    return Array.from(genders).sort();
  }, [vocals, selectedLang]);

  const availableRegions = useMemo(() => {
    const regions = new Set<string>();
    vocals.filter(v => v.lang.toLowerCase().startsWith(selectedLang) && v.gender === selectedGender).forEach(v => {
      const r = v.desc?.split("(")[1]?.replace(")", "") || "General";
      regions.add(r);
    });
    return Array.from(regions).sort();
  }, [vocals, selectedLang, selectedGender]);

  const filteredVoices = vocals.filter(v => 
    v.lang.toLowerCase().startsWith(selectedLang) && 
    v.gender === selectedGender &&
    (selectedRegion === "All" || v.desc?.includes(selectedRegion))
  );

  useEffect(() => {
    if (filteredVoices.length > 0 && !filteredVoices.some(v => v.id === selectedVoice)) {
       setSelectedVoice(filteredVoices[0].id);
    }
  }, [filteredVoices, selectedVoice]);

  const [playingVoice, setPlayingVoice] = useState<string | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const togglePreview = (vId: string, type: 'voice' | 'bgm' = 'voice') => {
    const path = type === 'voice' ? `/resources/voice?path=${encodeURIComponent(vId)}&type=edge` : `/resources/asset?path=${encodeURIComponent(vId)}`;
    if (playingVoice === vId) { audioRef.current?.pause(); setPlayingVoice(null); }
    else {
      setPlayingVoice(vId);
      if (audioRef.current) {
        audioRef.current.src = path; audioRef.current.play();
      }
    }
  };

  const handleManualSubmit = () => {
    const formData = new FormData();
    formData.append("intent", "create");
    formData.append("title", caption);
    formData.append("captionEn", captionEn);
    formData.append("imagePrompt", imagePrompt);
    formData.append("voice", selectedVoice!);
    formData.append("subtitleType", subtitleType);
    formData.append("resolution", resolution);
    
    if (bgmMode === "library" && selectedBgm) {
      formData.append("bgmId", selectedBgm);
    } else {
      formData.append("bgmPrompt", bgmPrompt.trim() || caption.substring(0, 50).trim());
      formData.append("bgmModel", bgmModel);
    }
    fetcher.submit(formData, { method: "post" });
  };

  const handleAISmartWrite = (type: "vocal" | "prompt" | "director") => {
    const formData = new FormData();
    formData.append("intent", "aiOptimize");
    formData.append("type", type);
    formData.append("content", type === "director" ? caption : (type === "vocal" ? caption : imagePrompt));
    fetcher.submit(formData, { method: "post" });
  };

  const handleTranslate = () => {
    const formData = new FormData();
    formData.append("intent", "aiTranslate");
    formData.append("content", caption);
    fetcher.submit(formData, { method: "post" });
  };

  const handleGenerateBgm = () => {
    const finalPrompt = bgmPrompt.trim() || caption.substring(0, 50).trim() || "Epic cinematic style, orchestral, high quality";
    const formData = new FormData();
    formData.append("intent", "aiGenerateMusic");
    formData.append("prompt", finalPrompt);
    formData.append("model", bgmModel);
    fetcher.submit(formData, { method: "post" });
  };

  return (
    <div className="space-y-10 pb-20">
      <audio ref={audioRef} onEnded={() => setPlayingVoice(null)} className="hidden" />
      <header className="flex justify-between items-center px-4">
        <div><h2 className="text-3xl font-black tracking-tight flex items-center gap-3 text-slate-800 dark:text-white uppercase italic"><Sparkles className="text-blue-500 w-8 h-8 fill-current" />{t("create.title")}</h2><p className="text-slate-500 mt-2 font-medium">{t("create.subtitle")}</p></div>
        <div className="flex items-center gap-4 bg-white/40 dark:bg-white/5 p-2 rounded-2xl border border-slate-200 dark:border-white/5">{[1, 2, 3, 4].map(s => (<div key={s} className={cn("w-10 h-10 rounded-xl flex items-center justify-center text-xs font-black transition-all", step === s ? "bg-blue-600 text-white shadow-lg scale-110" : "text-slate-400")}>{s}</div>))}</div>
      </header>

      <div className="bg-white/60 dark:bg-slate-900/40 backdrop-blur-xl border border-slate-200 dark:border-white/5 rounded-[2.5rem] p-10 shadow-2xl min-h-[600px] flex flex-col transition-all">
        {step === 1 && (
          <div className="space-y-6 animate-in fade-in slide-in-from-right-4 duration-500 flex-1">
                <div className="space-y-3">
                  <div className="flex justify-between items-end">
                    <label className="flex items-center gap-2 text-xs font-black uppercase tracking-widest text-slate-400"><Type className="w-4 h-4 text-blue-500" />{t("create.caption")}</label>
                    <div className="flex gap-2">
                       <button onClick={() => { setCaption(""); localStorage.removeItem("syntha-draft-caption"); }} className="px-3 py-1.5 bg-slate-100 dark:bg-white/5 text-slate-400 rounded-lg text-[10px] font-black hover:text-red-500 transition-all">Clear</button>
                       <button onClick={() => handleAISmartWrite("vocal")} className="flex items-center gap-2 px-3 py-1.5 bg-blue-500/10 text-blue-500 rounded-lg text-[10px] font-black hover:bg-blue-600 hover:text-white transition-all">{isAIOptimizing ? <Loader2 className="w-3 h-3 animate-spin" /> : <Brain className="w-3 h-3" />} AI_Brain_Write</button>
                    </div>
                  </div>
                  <textarea value={caption} onChange={(e) => setCaption(e.target.value)} className="w-full bg-slate-50 dark:bg-black/40 border border-slate-200 dark:border-white/5 rounded-2xl p-6 min-h-[120px] outline-none focus:ring-4 focus:ring-blue-500/10 focus:border-blue-500 transition-all text-sm leading-relaxed" placeholder={t("create.caption_placeholder")} />
                </div>

                <div className="space-y-4">
                   <div className="flex justify-between items-end">
                      <label className="flex items-center gap-2 text-xs font-black uppercase tracking-widest text-slate-400"><Globe2 className="w-4 h-4 text-orange-500" />Subtitles Config</label>
                      {subtitleType === "BILIN" && (
                         <button onClick={handleTranslate} className="flex items-center gap-2 px-3 py-1.5 bg-orange-500/10 text-orange-500 rounded-lg text-[10px] font-black hover:bg-orange-600 hover:text-white transition-all">{isAITranslating ? <Loader2 className="w-3 h-3 animate-spin" /> : <RefreshCw className="w-3 h-3" />} Auto_Translate</button>
                      )}
                   </div>
                   <div className="grid grid-cols-3 gap-3">
                      {["NONE", "CN", "BILIN"].map(type => (
                        <button key={type} onClick={() => setSubtitleType(type)} className={cn("py-4 rounded-xl border-2 font-black text-[10px] uppercase transition-all", subtitleType === type ? "bg-orange-600 border-orange-500 text-white shadow-lg" : "bg-slate-50 dark:bg-white/5 border-transparent text-slate-400 hover:border-slate-200")}>{type === 'BILIN' ? 'Bilingual' : type}</button>
                      ))}
                   </div>
                   {subtitleType === "BILIN" && (
                     <textarea value={captionEn} onChange={(e) => setCaptionEn(e.target.value)} className="w-full bg-orange-50/30 dark:bg-orange-950/10 border border-orange-200/50 dark:border-orange-500/20 rounded-2xl p-4 min-h-[80px] outline-none text-xs leading-relaxed italic text-orange-600 dark:text-orange-300 animate-in slide-in-from-top-2 duration-300" placeholder="English translation will appear here..." />
                   )}
                </div>
                
                <div className="space-y-4">
                  <label className="flex items-center gap-2 text-xs font-black uppercase tracking-widest text-slate-400"><Maximize2 className="w-4 h-4 text-purple-500" />Output Resolution</label>
                  <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
                    {resOptions.map((opt) => (
                      <button key={opt.value} onClick={() => setResolution(opt.value)} className={cn("p-4 rounded-xl border-2 text-left transition-all", resolution === opt.value ? "bg-purple-600 border-purple-500 text-white shadow-lg" : "bg-slate-50 dark:bg-black/20 border-transparent text-slate-500 hover:border-slate-200")}>
                        <div className="text-[9px] font-black flex justify-between"><span>{opt.ratio}</span>{resolution === opt.value && <Check className="w-3 h-3 stroke-[4]" />}</div>
                        <div className="text-[11px] font-bold mt-1">{opt.label}</div>
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-3">
                  <div className="flex justify-between items-end">
                    <label className="flex items-center gap-2 text-xs font-black uppercase tracking-widest text-slate-400"><ImageIcon className="w-4 h-4 text-emerald-500" />Visual Prompt (Multiple Lines Support)</label>
                    <div className="flex gap-2">
                       <button onClick={() => { setImagePrompt(""); localStorage.removeItem("syntha-draft-prompt"); }} className="px-3 py-1.5 bg-slate-100 dark:bg-white/5 text-slate-400 rounded-lg text-[10px] font-black hover:text-red-500 transition-all">Clear</button>
                       <button onClick={() => handleAISmartWrite("director")} className="flex items-center gap-2 px-3 py-1.5 bg-emerald-500/10 text-emerald-500 rounded-lg text-[10px] font-black hover:bg-emerald-600 hover:text-white transition-all">{isAIOptimizing ? <Loader2 className="w-3 h-3 animate-spin" /> : <Video className="w-3 h-3" />} Director_Mode</button>
                       <button onClick={() => handleAISmartWrite("prompt")} className="flex items-center gap-2 px-3 py-1.5 bg-emerald-500/10 text-emerald-500 rounded-lg text-[10px] font-black hover:bg-emerald-600 hover:text-white transition-all">{isAIOptimizing ? <Loader2 className="w-3 h-3 animate-spin" /> : <Wand2 className="w-3 h-3" />} Magic_Prompt</button>
                    </div>
                  </div>
                  <textarea value={imagePrompt} onChange={(e) => setImagePrompt(e.target.value)} className="w-full bg-slate-50 dark:bg-black/40 border border-slate-200 dark:border-white/5 rounded-2xl p-6 min-h-[120px] outline-none focus:ring-4 focus:ring-emerald-500/10 focus:border-emerald-500 transition-all text-sm leading-relaxed" placeholder="One prompt per line. Each line generates a new consecutive scene in the video." />
                </div>
          </div>
        )}

        {step === 2 && (
          <div className="space-y-10 animate-in fade-in slide-in-from-right-4 duration-500 flex-1">
                <div className="space-y-6">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    <div className="space-y-3"><label className="flex items-center gap-2 text-[10px] font-black uppercase text-slate-400 tracking-widest px-1"><Globe2 className="w-3.5 h-3.5" />Language</label><select value={selectedLang} onChange={(e) => { setSelectedLang(e.target.value); setSelectedRegion("All"); }} className="w-full h-14 bg-slate-50 dark:bg-black/40 border border-slate-200 dark:border-white/5 rounded-2xl px-4 text-xs font-bold appearance-none outline-none focus:ring-4 focus:ring-blue-500/10 transition-all cursor-pointer">{(availableLangs || []).map(l => (<option key={l} value={l}>{l.toUpperCase()}{l === "zh" ? " (中文)" : ""}</option>))}</select></div>
                    <div className="space-y-3"><label className="flex items-center gap-2 text-[10px] font-black uppercase text-slate-400 tracking-widest px-1">{t("gender")}</label><div className="flex gap-2">{(availableGenders || []).map(g => (<button key={g} onClick={() => setSelectedGender(g)} className={cn("flex-1 h-14 rounded-2xl border-2 font-bold text-xs transition-all", selectedGender === g ? "border-blue-500 bg-blue-500/10 text-blue-500 shadow-md" : "border-transparent bg-slate-50 dark:bg-white/5 text-slate-400")}>{t(g.toLowerCase())}</button>))}</div></div>
                  </div>
                  <div className="space-y-3"><label className="flex items-center gap-2 text-[10px] font-black uppercase text-slate-400 tracking-widest px-1"><MapPin className="w-3 h-3" />Region / Accent</label><div className="flex flex-wrap gap-2 max-h-[80px] overflow-y-auto custom-scrollbar pr-2"><button onClick={() => setSelectedRegion("All")} className={cn("px-4 py-2 rounded-lg text-[10px] font-bold border transition-all", selectedRegion === "All" ? "bg-slate-900 dark:bg-white text-white dark:text-black shadow-lg" : "bg-transparent border-slate-200 dark:border-white/10 text-slate-500")}>All_Regions</button>{availableRegions.map(r => (<button key={r} onClick={() => setSelectedRegion(r)} className={cn("px-4 py-2 rounded-lg text-[10px] font-bold border transition-all uppercase", selectedRegion === r ? "bg-blue-600 text-white shadow-lg" : "bg-transparent border-slate-200 dark:border-white/10 text-slate-500")}>{r}</button>))}</div></div>
                  <div className="space-y-3"><label className="flex items-center gap-2 text-[10px] font-black uppercase text-slate-400 tracking-widest px-1"><Mic className="w-3.5 h-3.5 text-orange-500" />Vocal Library ({(filteredVoices || []).length})</label><div className="grid grid-cols-1 md:grid-cols-2 gap-3 overflow-y-auto max-h-[220px] pr-2 custom-scrollbar">{(filteredVoices || []).length > 0 ? (filteredVoices || []).map(v => (<div key={v.id} onClick={() => setSelectedVoice(v.id)} className={cn("p-4 rounded-2xl border-2 transition-all cursor-pointer flex items-center justify-between overflow-hidden", selectedVoice === v.id ? "bg-blue-600 border-blue-500 text-white shadow-xl scale-[1.02]" : "bg-slate-50 dark:bg-black/40 border-transparent hover:border-slate-200 shadow-sm")}><div className="flex items-center gap-3 min-w-0"><button type="button" onClick={(e) => { e.stopPropagation(); togglePreview(v.id, 'voice'); }} className={cn("w-9 h-9 rounded-full shrink-0 flex items-center justify-center transition-all shadow-sm", playingVoice === v.id ? "bg-white text-orange-500 scale-110 shadow-lg" : "bg-white/10 text-slate-400 hover:text-white")}>{playingVoice === v.id ? <Pause className="w-3.5 h-3.5 fill-current" /> : <Play className="w-3.5 h-3.5 fill-current ml-0.5" />}</button><div className="min-w-0"><p className="text-[11px] font-black uppercase truncate">{v.label}</p><p className={cn("text-[9px] font-medium leading-tight line-clamp-2", selectedVoice === v.id ? "text-blue-100" : "text-slate-500")}>{v.desc}</p></div></div>{selectedVoice === v.id && <Check className="w-4 h-4 stroke-[4] shrink-0 ml-2" />}</div>)) : (<div className="col-span-full py-6 text-center text-slate-400 uppercase text-[10px] font-black">No Voices Found</div>)}</div></div>
                </div>
          </div>
        )}

        {step === 3 && (
          <div className="space-y-10 animate-in fade-in slide-in-from-right-4 duration-500 flex-1">
                <div className="space-y-6">
                   <div className="flex justify-between items-center px-1">
                      <label className="flex items-center gap-2 text-[10px] font-black uppercase text-slate-400 tracking-widest"><Music className="w-3.5 h-3.5 text-pink-500" />Background Music</label>
                      <div className="flex bg-slate-100 dark:bg-black/40 p-1 rounded-xl border border-slate-200 dark:border-white/5">
                         <button onClick={() => setBgmMode("generate")} className={cn("px-4 py-1.5 rounded-lg text-[9px] font-black uppercase transition-all", bgmMode === "generate" ? "bg-white dark:bg-slate-800 text-pink-600 shadow-sm" : "text-slate-400")}>Generate New</button>
                         <button onClick={() => setBgmMode("library")} className={cn("px-4 py-1.5 rounded-lg text-[9px] font-black uppercase transition-all", bgmMode === "library" ? "bg-white dark:bg-slate-800 text-pink-600 shadow-sm" : "text-slate-400")}>From Library</button>
                      </div>
                   </div>

                   {bgmMode === "generate" ? (
                     <div className="space-y-6 animate-in fade-in slide-in-from-top-2 duration-300">
                        <div className="grid grid-cols-1 gap-6">
                           <div className="space-y-3">
                              <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest px-1">AI Composer Model</label>
                              <div className="grid grid-cols-2 gap-3">
                                 {[
                                   { id: 'music-2.6', label: 'Music-2.6 (Pro)', desc: 'High Quality' },
                                   { id: 'music-2.6-free', label: 'Music-2.6 (Free)', desc: 'Standard' }
                                 ].map(m => (
                                   <button key={m.id} onClick={() => setBgmModel(m.id)} className={cn("p-5 rounded-2xl border-2 text-left transition-all", bgmModel === m.id ? "bg-pink-600 border-pink-500 text-white shadow-xl" : "bg-slate-50 dark:bg-white/5 border-transparent text-slate-400 hover:border-slate-200")}>
                                      <p className="text-xs font-black uppercase">{m.label}</p>
                                      <p className={cn("text-[9px] font-bold mt-1", bgmModel === m.id ? "text-pink-100" : "text-slate-500")}>{m.desc}</p>
                                   </button>
                                 ))}
                              </div>
                           </div>
                           <div className="space-y-3">
                              <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest px-1">Style & Mood</label>
                              <div className="relative">
                                <input 
                                  value={bgmPrompt} 
                                  onChange={(e) => setBgmPrompt(e.target.value)}
                                  onKeyDown={(e) => { if (e.key === 'Enter' && !isBgmGenerating) { e.preventDefault(); handleGenerateBgm(); } }}
                                  className="w-full h-16 bg-pink-500/5 border border-pink-500/10 rounded-2xl px-6 pr-32 text-sm font-bold outline-none focus:ring-4 focus:ring-pink-500/10 transition-all"
                                  placeholder={caption ? "Use video caption as default mood..." : "Describe the mood (e.g. Epic, Lofi)..."}
                                />
                                <button 
                                  type="button"
                                  onClick={handleGenerateBgm}
                                  disabled={isBgmGenerating}
                                  className="absolute right-2 top-2 bottom-2 px-5 bg-pink-600 text-white rounded-xl text-[10px] font-black uppercase tracking-widest hover:bg-pink-500 disabled:opacity-50 transition-all shadow-lg shadow-pink-500/20"
                                >
                                   {isBgmGenerating ? <Loader2 className="w-4 h-4 animate-spin" /> : "Gen_Now"}
                                </button>
                              </div>
                           </div>
                        </div>
                        <div className="p-6 bg-blue-500/5 border border-blue-500/10 rounded-3xl flex gap-4 items-center">
                           <div className="w-10 h-10 bg-blue-500/10 rounded-full flex items-center justify-center shrink-0"><Info className="w-5 h-5 text-blue-500" /></div>
                           <p className="text-[11px] font-bold leading-relaxed text-blue-600/70 uppercase tracking-tighter">
                             The AI will compose music in the background after submission if you don't click Gen_Now.
                           </p>
                        </div>
                     </div>
                   ) : (
                     <div className="grid grid-cols-1 md:grid-cols-2 gap-3 max-h-[340px] overflow-y-auto pr-2 custom-scrollbar animate-in fade-in slide-in-from-top-2 duration-300">
                        {(bgms || []).length > 0 ? (bgms || []).map((bgm: any) => (
                          <div key={bgm.id} onClick={() => setSelectedBgm(bgm.id)} className={cn("p-5 rounded-2xl border-2 transition-all cursor-pointer flex items-center justify-between", selectedBgm === bgm.id ? "bg-pink-600 border-pink-500 text-white shadow-xl scale-[1.02]" : "bg-slate-50 dark:bg-black/40 border-transparent hover:border-slate-200")}>
                            <div className="flex items-center gap-4 min-w-0">
                                <button type="button" onClick={(e) => { e.stopPropagation(); togglePreview(bgm.filePath, 'bgm'); }} className={cn("w-10 h-10 rounded-full flex items-center justify-center transition-all", playingVoice === bgm.filePath ? "bg-white text-pink-600 shadow-lg" : "bg-white/10")}>{playingVoice === bgm.filePath ? <Pause className="w-4 h-4 fill-current" /> : <Play className="w-4 h-4 fill-current ml-0.5" />}</button>
                                <div className="min-w-0">
                                  <p className="text-[11px] font-black uppercase truncate">{bgm.name || bgm.prompt}</p>
                                  <p className={cn("text-[10px] font-bold", selectedBgm === bgm.id ? "text-pink-100" : "text-slate-500")}>{bgm.duration ? `${bgm.duration}s` : 'AI Generated'}</p>
                                </div>
                            </div>
                            {selectedBgm === bgm.id && <Check className="w-5 h-5 stroke-[4]" />}
                          </div>
                        )) : (
                          <div className="col-span-full py-20 text-center text-slate-400 text-[10px] font-black uppercase tracking-[0.2em] border-2 border-dashed border-slate-200 dark:border-white/5 rounded-3xl">Library Empty</div>
                        )}
                     </div>
                   )}
                </div>
          </div>
        )}

        {step === 4 && ( 
          <div className="space-y-8 animate-in fade-in slide-in-from-right-4 duration-500 flex-1 flex flex-col justify-center text-center">
            <div className="w-24 h-24 bg-blue-500/10 rounded-[2.5rem] flex items-center justify-center mx-auto mb-6 shadow-inner"><Settings2 className="w-10 h-10 text-blue-500" /></div>
            <h3 className="text-xl font-black uppercase italic tracking-tighter text-slate-800 dark:text-white">Ready for Synthesis</h3>
            <div className="max-w-md mx-auto w-full space-y-4 bg-slate-50 dark:bg-black/20 p-8 rounded-[2.5rem] border border-slate-100 dark:border-white/5 shadow-2xl">
               <div className="grid grid-cols-2 gap-4">
                  <div className="p-4 bg-white/40 dark:bg-white/5 rounded-2xl text-left border border-slate-100/50 dark:border-white/5"><p className="text-[9px] font-black text-slate-400 uppercase mb-1">Resolution</p><p className="text-xs font-black text-blue-500 tracking-tighter">{resolution}</p></div>
                  <div className="p-4 bg-white/40 dark:bg-white/5 rounded-2xl text-left border border-slate-100/50 dark:border-white/5"><p className="text-[9px] font-black text-slate-400 uppercase mb-1">Subtitles</p><p className="text-xs font-black text-orange-500 tracking-tighter">{subtitleType}</p></div>
                  <div className="p-4 bg-white/40 dark:bg-white/5 rounded-2xl text-left border border-slate-100/50 dark:border-white/5"><p className="text-[9px] font-black text-slate-400 uppercase mb-1">Vocal_ID</p><p className="text-xs font-black text-indigo-500 truncate tracking-tighter">{(vocals || []).find(v => v.id === selectedVoice)?.label || 'UNSELECTED'}</p></div>
                  <div className="p-4 bg-white/40 dark:bg-white/5 rounded-2xl text-left border border-slate-100/50 dark:border-white/5"><p className="text-[9px] font-black text-slate-400 uppercase mb-1">BGM_Mode</p><p className="text-xs font-black text-pink-500 truncate tracking-tighter">{selectedBgm ? 'From Library' : (bgmPrompt || (caption ? 'Auto-Compose' : 'None'))}</p></div>
               </div>
               <div className="h-px bg-slate-200 dark:bg-white/5 my-2" />
               <div className="text-left space-y-2">
                  <span className="text-[10px] font-black uppercase text-slate-400 tracking-widest px-1">Script_Data</span>
                  <div className="p-4 bg-white/40 dark:bg-white/5 rounded-2xl border border-slate-100/50 dark:border-white/5">
                     <p className="text-[11px] font-medium line-clamp-4 leading-relaxed italic text-slate-600 dark:text-slate-300">"{caption}"</p>
                  </div>
               </div>
            </div>
          </div> 
        )}

        <div className="flex gap-4 mt-10 pt-8 border-t border-slate-100 dark:border-white/5">
           {step > 1 && ( <button onClick={() => setStep(step - 1)} className="flex-1 py-5 rounded-2xl bg-slate-100 dark:bg-white/5 font-black text-[10px] uppercase tracking-widest flex items-center justify-center gap-2 hover:bg-slate-200 transition-all"><ChevronLeft className="w-4 h-4" /> PREV</button> )}
           {step < 4 ? ( 
             <button onClick={() => setStep(step + 1)} disabled={!caption || !imagePrompt} className="flex-[2] py-5 rounded-2xl bg-blue-600 text-white font-black text-[10px] uppercase tracking-widest flex items-center justify-center gap-2 hover:bg-blue-500 transition-all shadow-xl shadow-blue-500/20 disabled:opacity-50">{t("step_next")} <ChevronRight className="w-4 h-4" /></button> 
           ) : (
             <button onClick={handleManualSubmit} disabled={isSubmitting || !selectedVoice} className="flex-[2] py-5 rounded-2xl bg-gradient-to-r from-blue-600 to-indigo-600 text-white font-black text-[10px] uppercase tracking-widest flex items-center justify-center gap-2 hover:opacity-90 transition-all shadow-xl shadow-blue-500/20">{isSubmitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Zap className="w-4 h-4 fill-current" />}{t("create.submit")}</button>
           )}
        </div>
      </div>
    </div>
  );
}
