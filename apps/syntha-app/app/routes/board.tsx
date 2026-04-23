import { useState, useEffect, useRef } from "react";
import { json, type ActionFunctionArgs } from "@remix-run/node";
import { useLoaderData, useFetcher } from "@remix-run/react";
import { 
  CheckCircle2, 
  Circle, 
  Loader2, 
  ExternalLink,
  History,
  Activity,
  Trash2,
  AlertCircle,
  X,
  RotateCcw,
  ShieldQuestion,
  ChevronDown,
  Mic,
  Video,
  RefreshCw,
  Copy,
  Music,
  Play,
  Pause
} from "lucide-react";
import { cn } from "~/utils/ui";
import { prisma } from "~/services/db.server";
import { useTranslation } from "react-i18next";
import { TaskCoordinator } from "~/services/coordinator.server";

const STAGES = [
  { id: "BGM_GEN", label: "MiniMax 音乐生成", idle: "等待风格化配乐调度", done: "专属背景音乐已入库" },
  { id: "IMAGE_GEN", label: "ComfyUI 图像生成", idle: "等待分配图像生成节点", done: "视觉序列生成成功并已持久化" },
  { id: "AUDIO_GEN", label: "Edge-TTS 语音合成", idle: "等待配音引擎调度", done: "配音文案已转化为语音流" },
  { id: "VIDEO_SYNTH", label: "FFmpeg 视频合成", idle: "等待执行渲染对齐", done: "高清视频作品已渲染就绪" },
  { id: "COMPLETED", label: "流水线任务成功", idle: "任务流程圆满结束", done: "资产已在分发中心可见" },
];

export async function loader() {
  const tasks = await prisma.task.findMany({ 
    orderBy: { createdAt: "desc" }, 
    take: 15,
    include: { assets: true, bgm: true }
  });
  return json({ tasks });
}

export async function action({ request }: ActionFunctionArgs) {
  const formData = await request.formData();
  const taskId = formData.get("taskId") as string;
  const intent = formData.get("intent");
  const startFrom = formData.get("startFrom") as string || "IMAGE_GEN";

  if (intent === "delete") {
    await prisma.asset.deleteMany({ where: { taskId } });
    await prisma.task.delete({ where: { id: taskId } });
    return json({ success: true });
  }

  if (intent === "retry") {
    const coordinator = new TaskCoordinator();
    coordinator.runTask(taskId, startFrom);
    return json({ success: true });
  }

  if (intent === "clone") {
    const original = await prisma.task.findUnique({ where: { id: taskId } });
    if (original) {
       const clone = await prisma.task.create({
         data: {
           title: original.title,
           captionEn: original.captionEn,
           imagePrompt: original.imagePrompt,
           voiceRefPath: original.voiceRefPath,
           subtitleType: original.subtitleType,
           status: "PENDING",
           progress: 0
         }
       });
       return json({ success: true, clonedId: clone.id });
    }
  }

  return json({ success: false });
}

export default function Board() {
  const { t } = useTranslation();
  const { tasks: initialTasks } = useLoaderData<typeof loader>();
  const [tasks, setTasks] = useState(initialTasks);
  const fetcher = useFetcher();

  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [retryMenuId, setRetryMenuId] = useState<string | null>(null);
  const [previewImage, setPreviewImage] = useState<string | null>(null);
  const [previewGroup, setPreviewGroup] = useState<string[]>([]);
  const [playingVoice, setPlayingVoice] = useState<string | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const togglePreview = (vId: string, type: 'voice' | 'bgm' = 'voice') => {
    const path = type === 'voice' ? `/resources/voice?path=${encodeURIComponent(vId)}&type=edge` : `/resources/asset?path=${encodeURIComponent(vId)}`;
    if (playingVoice === vId) {
      audioRef.current?.pause();
      setPlayingVoice(null);
    } else {
      setPlayingVoice(vId);
      if (audioRef.current) {
        audioRef.current.src = path;
        audioRef.current.play();
      }
    }
  };

  // 键盘支持
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (!previewImage || previewGroup.length <= 1) return;
      const currentIndex = previewGroup.indexOf(previewImage);
      if (e.key === "ArrowRight") {
        const nextIndex = (currentIndex + 1) % previewGroup.length;
        setPreviewImage(previewGroup[nextIndex]);
      } else if (e.key === "ArrowLeft") {
        const prevIndex = (currentIndex - 1 + previewGroup.length) % previewGroup.length;
        setPreviewImage(previewGroup[prevIndex]);
      } else if (e.key === "Escape") {
        setPreviewImage(null);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [previewImage, previewGroup]);

  useEffect(() => {
    // 增加时间戳防止浏览器缓存 SSE 连接
    const eventSource = new EventSource(`/api/events?t=${Date.now()}`);
    
    eventSource.onmessage = (event) => {
      try {
        const update = JSON.parse(event.data);
        console.log("SSE Update Received:", update);
        setTasks((prev) => prev.map((t) => {
           if (t.id === update.taskId) {
             // 智能合并资产，防止重复
             const existingAssets = t.assets || [];
             const existingAssetIds = new Set(existingAssets.map((a:any) => a.id));
             const newAssets = (update.assets || []).filter((na:any) => !existingAssetIds.has(na.id));
             
             return { 
               ...t, 
               ...update, 
               assets: [...existingAssets, ...newAssets],
               bgm: update.bgm || t.bgm // 如果 update 中带了新生成的 bgm，则更新
             };
           }
           return t;
        }));
      } catch (e) {}
    };

    // 监听心跳
    eventSource.addEventListener("ping", () => {
      console.log("SSE Heartbeat...");
    });

    return () => eventSource.close();
  }, []);

  useEffect(() => { setTasks(initialTasks); }, [initialTasks]);

  const handleRetry = (taskId: string, startFrom: string) => {
    const formData = new FormData();
    formData.append("taskId", taskId);
    formData.append("intent", "retry");
    formData.append("startFrom", startFrom);
    fetcher.submit(formData, { method: "post" });
    setRetryMenuId(null);
  };

  const handleClone = (taskId: string) => {
    const formData = new FormData();
    formData.append("taskId", taskId);
    formData.append("intent", "clone");
    fetcher.submit(formData, { method: "post" });
    setRetryMenuId(null);
  };

  const handleDelete = (taskId: string) => {
    const formData = new FormData();
    formData.append("taskId", taskId);
    formData.append("intent", "delete");
    fetcher.submit(formData, { method: "post" });
    setConfirmDeleteId(null);
  };

  return (
    <div className="space-y-10 pb-32">
      <header className="flex justify-between items-end px-2">
        <div><h2 className="text-3xl font-black tracking-tight flex items-center gap-3 text-slate-800 dark:text-white uppercase italic"><Activity className="text-emerald-500 w-8 h-8" />{t("nav.board")}</h2><p className="text-slate-500 mt-2 font-medium">Telemetry sync active. Buffers prioritized.</p></div>
        <div className="bg-slate-100 dark:bg-white/5 px-5 py-2.5 rounded-2xl border border-slate-200 dark:border-white/5 flex items-center gap-2 text-[10px] font-black text-slate-400 shadow-sm"><History className="w-4 h-4" /> ACTIVE_NODES: {tasks.length}</div>
      </header>

      <div className="grid grid-cols-1 gap-10">
        {tasks.map((task: any) => (
          <div key={task.id} className="group relative bg-white/60 dark:bg-slate-900/40 backdrop-blur-xl border border-slate-200 dark:border-white/5 rounded-[2.5rem] p-10 shadow-2xl transition-all duration-500 hover:shadow-blue-500/10 overflow-visible">
            
            <div className="absolute top-8 right-8 flex items-center gap-3 z-[60]">
               <div className="relative">
                  <button onClick={() => setRetryMenuId(retryMenuId === task.id ? null : task.id)} className="p-3 bg-blue-500/10 text-blue-500 hover:bg-blue-500 hover:text-white rounded-xl transition-all border border-blue-500/20 shadow-sm"><RotateCcw className="w-4 h-4" /></button>
                  {retryMenuId === task.id && (
                    <div className="absolute right-0 top-full mt-3 w-56 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-2xl shadow-2xl p-2 animate-in slide-in-from-top-2 duration-200 z-[100]">
                       <div className="px-3 py-2 mb-1 border-b border-slate-100 dark:border-white/5"><p className="text-[9px] font-black text-slate-400 uppercase tracking-tighter">Manual_Stage_Override</p></div>
                       <button onClick={() => handleClone(task.id)} className="w-full flex items-center gap-3 p-3 hover:bg-slate-100 dark:hover:bg-white/5 rounded-xl text-left"><Copy className="w-4 h-4 text-purple-500" /><div><p className="text-[10px] font-black uppercase">Clone Task</p></div></button>
                       <button onClick={() => handleRetry(task.id, "BGM_GEN")} className="w-full flex items-center gap-3 p-3 hover:bg-slate-100 dark:hover:bg-white/5 rounded-xl text-left border-t border-slate-100 dark:border-white/5"><Music className="w-4 h-4 text-pink-500" /><div><p className="text-[10px] font-black uppercase">Run: Bgm_Gen</p></div></button>
                       <button onClick={() => handleRetry(task.id, "IMAGE_GEN")} className="w-full flex items-center gap-3 p-3 hover:bg-slate-100 dark:hover:bg-white/5 rounded-xl text-left border-t border-slate-100 dark:border-white/5"><RefreshCw className="w-4 h-4 text-blue-500" /><div><p className="text-[10px] font-black uppercase">Run: Image_Gen</p></div></button>                       <button onClick={() => handleRetry(task.id, "AUDIO_GEN")} className="w-full flex items-center gap-3 p-3 hover:bg-slate-100 dark:hover:bg-white/5 rounded-xl text-left border-t border-slate-100 dark:border-white/5"><Mic className="w-4 h-4 text-orange-500" /><div><p className="text-[10px] font-black uppercase">Run: Audio_Gen</p></div></button>
                       <button onClick={() => handleRetry(task.id, "VIDEO_SYNTH")} className="w-full flex items-center gap-3 p-3 hover:bg-slate-100 dark:hover:bg-white/5 rounded-xl text-left border-t border-slate-100 dark:border-white/5"><Video className="w-4 h-4 text-emerald-500" /><div><p className="text-[10px] font-black uppercase">Run: Video_Synth</p></div></button>
                    </div>
                  )}
               </div>
               <div className="relative">
                  {confirmDeleteId === task.id ? (
                    <div className="absolute right-0 top-0 flex flex-col bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-2xl shadow-2xl p-4 w-48 animate-in zoom-in-95 duration-200">
                       <div className="flex items-center gap-2 text-red-500 mb-3 px-1"><ShieldQuestion className="w-4 h-4" /><span className="text-[10px] font-black uppercase">Terminate?</span></div>
                       <div className="flex gap-2">
                          <button onClick={() => handleDelete(task.id)} className="flex-1 py-2 bg-red-500 text-white text-[10px] font-black rounded-lg">YES</button>
                          <button onClick={() => setConfirmDeleteId(null)} className="flex-1 py-2 bg-slate-100 dark:bg-white/5 text-[10px] font-black rounded-lg text-slate-500">NO</button>
                       </div>
                    </div>
                  ) : (
                    <button onClick={() => setConfirmDeleteId(task.id)} className="p-3 bg-slate-100 dark:bg-white/5 text-slate-400 hover:bg-red-500/10 hover:text-red-500 rounded-xl transition-all border border-transparent hover:border-red-500/20"><Trash2 className="w-4 h-4" /></button>
                  )}
               </div>
            </div>

            <div className="flex flex-col lg:flex-row gap-16">
              <div className="lg:w-1/3 space-y-8">
                <div>
                  <div className="text-[10px] font-black uppercase tracking-widest text-blue-500 mb-2 italic">Ref_Node_Handle</div>
                  <h3 className="text-xl font-bold leading-tight text-slate-800 dark:text-slate-100 line-clamp-2">{task.title}</h3>
                  <div className="mt-4 p-2.5 bg-slate-100 dark:bg-black/40 rounded-xl border border-slate-200 dark:border-white/5 inline-flex items-center gap-2 shadow-inner"><div className="w-1.5 h-1.5 rounded-full bg-blue-500 animate-pulse shadow-[0_0_8px_rgba(59,130,246,0.5)]" /><span className="text-[9px] text-slate-500 font-mono font-bold tracking-tighter uppercase">{task.id}</span></div>
                </div>
                <div className="space-y-4">
                  <div className="flex justify-between text-[10px] font-black uppercase tracking-widest text-slate-400 px-1"><span>Power_Sync</span><span className={cn(task.status === 'FAILED' ? 'text-red-500' : 'text-blue-500')}>{task.progress}%</span></div>
                  <div className="w-full h-2 bg-slate-100 dark:bg-white/5 rounded-full overflow-hidden shadow-inner relative">
                    <div className={cn("h-full transition-all duration-1000 ease-out shadow-lg", task.status === 'FAILED' ? "bg-red-500" : "bg-gradient-to-r from-blue-600 via-indigo-500 to-emerald-400")} style={{ width: `${task.progress}%` }} />
                    <div className="absolute inset-0 bg-gradient-to-r from-transparent via-white/10 to-transparent animate-shimmer" />
                  </div>
                </div>
                {task.status === "COMPLETED" && ( <a href="/gallery" className="w-full py-4 bg-slate-900 dark:bg-white text-white dark:text-slate-900 rounded-2xl text-[10px] font-black uppercase tracking-widest flex items-center justify-center gap-3 shadow-xl hover:opacity-90">Access_Distribution_Center</a> )}
                {task.status === "FAILED" && ( 
                  <div className="p-5 bg-red-500/5 border border-red-500/20 rounded-2xl flex flex-col gap-4 animate-in shake duration-500 shadow-lg shadow-red-500/5">
                    <div className="flex gap-3 text-red-500">
                      <AlertCircle className="w-5 h-5 shrink-0" />
                      <div>
                        <p className="text-[10px] font-black uppercase mb-1 italic tracking-widest text-red-400">PROTOCOL_INTERRUPTED</p>
                        <p className="text-[11px] font-bold leading-relaxed line-clamp-3">
                          {task.errorMessage?.includes("|") ? task.errorMessage.split("|")[1] : (task.errorMessage || 'UNKNOWN_NODE_ERROR')}
                        </p>
                      </div>
                    </div>
                    <button 
                      onClick={() => {
                        const failedStage = task.errorMessage?.startsWith("ERROR|") ? task.errorMessage.split("|")[1] : "IMAGE_GEN";
                        handleRetry(task.id, failedStage);
                      }}
                      className="w-full py-3 bg-red-500 text-white rounded-xl text-[10px] font-black uppercase tracking-widest flex items-center justify-center gap-2 hover:bg-red-600 transition-all shadow-lg shadow-red-500/20"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      Retry_{task.errorMessage?.startsWith("ERROR|") ? task.errorMessage.split("|")[1] : "FAILED_PHASE"}
                    </button>
                  </div> 
                )}
              </div>

              <div className="flex-1 relative pl-4">
                <div className="absolute left-[34px] top-4 bottom-4 w-px bg-slate-200 dark:bg-white/5" />
                <div className="space-y-12 relative">
                  {STAGES.map((stage, idx) => {
                    // 解析当前真正运行或失败的阶段
                    let effectiveStatus = task.status;
                    if (task.status === "FAILED") {
                      if (task.errorMessage?.startsWith("ERROR|")) {
                        effectiveStatus = task.errorMessage.split("|")[1];
                      } else {
                        // 容错逻辑：根据进度百分比推断失败阶段
                        if (task.progress >= 70) effectiveStatus = "VIDEO_SYNTH";
                        else if (task.progress >= 40) effectiveStatus = "AUDIO_GEN";
                        else if (task.progress >= 5) effectiveStatus = "IMAGE_GEN";
                        else effectiveStatus = "BGM_GEN";
                      }
                    }

                    // 阶段产物预览逻辑 (增加空值保护)
                    const assets = task.assets || [];
                    const imageAssets = assets.filter((a:any) => a.type.startsWith("IMAGE")).sort((a:any, b:any) => a.type.localeCompare(b.type));
                    const audioAsset = assets.find((a:any) => a.type === "AUDIO");
                    const videoAsset = assets.find((a:any) => a.type === "VIDEO");

                    const currentStageIdx = STAGES.findIndex(s => s.id === effectiveStatus);
                    
                    // 核心逻辑改进：不仅看 currentStageIdx，还要看资产是否存在
                    const hasImages = imageAssets.length > 0;
                    const hasAudio = !!audioAsset;
                    const hasVideo = !!videoAsset;
                    const hasBgm = !!task.bgm;

                    let isCompleted = task.status === "COMPLETED";
                    if (!isCompleted) {
                      if (stage.id === "BGM_GEN") isCompleted = hasBgm || currentStageIdx > idx;
                      else if (stage.id === "IMAGE_GEN") isCompleted = hasImages || currentStageIdx > idx;
                      else if (stage.id === "AUDIO_GEN") isCompleted = hasAudio || currentStageIdx > idx;
                      else if (stage.id === "VIDEO_SYNTH") isCompleted = hasVideo || currentStageIdx > idx;
                    }

                    const isCurrent = effectiveStatus === stage.id || (task.status === "PENDING" && idx === 0);
                    const isFailedStage = task.status === "FAILED" && effectiveStatus === stage.id;
                    
                    // 动态文案逻辑
                    let displayDesc = stage.idle;
                    if (isCompleted) {
                      displayDesc = stage.done;
                    } else if (isCurrent) {
                      displayDesc = task.message || stage.idle;
                    }
                    
                    // 修正：只有当“当前阶段”与“报错阶段”完全一致时，才显示错误文案
                    if (isFailedStage && task.errorMessage?.startsWith("ERROR|")) {
                      const parts = task.errorMessage.split("|");
                      const errorStage = parts[1];
                      const errorMsg = parts[2];
                      
                      if (errorStage === stage.id) {
                         displayDesc = errorMsg || "Unknown Node Fault";
                      }
                    }

                    // 如果是正在运行的阶段且没有实时 message，尝试从持久化中恢复
                    if (isCurrent && !task.message && task.errorMessage?.startsWith("STATUS|")) {
                      const parts = task.errorMessage.split("|");
                      displayDesc = parts[1];
                    }

                    let displaySubProgress = isCurrent ? task.subProgress : undefined;
                    if (isCurrent && !task.message && task.errorMessage?.startsWith("STATUS|")) {
                       const parts = task.errorMessage.split("|");
                       displaySubProgress = parts[2] !== undefined ? parseInt(parts[2], 10) : undefined;
                    }

                    const showProgressBar = isCurrent && !isFailedStage && displaySubProgress !== undefined && !isNaN(displaySubProgress) && task.status !== "COMPLETED";

                    // BGM 预览逻辑：直接使用 task.bgm，它已通过 loader 和 SSE 更新同步
                    const bgmAsset = (stage.id === "BGM_GEN") ? task.bgm : null;
                    const isBgmMissing = stage.id === "BGM_GEN" && !bgmAsset && isCompleted;

                    return (
                      <div key={stage.id} className="flex gap-8 group">
                        <div className="relative z-10"><div className={cn("w-10 h-10 rounded-2xl flex items-center justify-center transition-all duration-700 border-2 shadow-lg", isCompleted ? "bg-emerald-500 border-emerald-400 text-white rotate-[360deg] shadow-emerald-500/20 scale-110" : isCurrent ? (isFailedStage ? "bg-red-500 border-red-400 text-white" : "bg-blue-600 border-blue-400 text-white animate-pulse shadow-blue-500/30 scale-110") : "bg-slate-50 dark:bg-black/20 border-slate-200 dark:border-white/5 text-slate-400")}>{isCompleted ? <CheckCircle2 className="w-5 h-5" /> : isCurrent ? (isFailedStage ? <X className="w-5 h-5" /> : <Loader2 className="w-5 h-5 animate-spin" />) : <Circle className="w-4 h-4 fill-current opacity-20" />}</div></div>
                        <div className="flex-1 pt-1 space-y-3">
                          <h4 className={cn("font-black text-[10px] uppercase tracking-[0.2em] transition-colors", isCompleted ? "text-emerald-500" : isCurrent ? (isFailedStage ? "text-red-500" : "text-blue-500") : "text-slate-500")}>{stage.label}</h4>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 font-medium leading-relaxed max-w-sm italic">
                            {isBgmMissing ? "BGM_DATA_NOT_FOUND (Try Retry_BGM)" : displayDesc}
                          </p>
                          
                          {/* BGM 预览区域 */}
                          {stage.id === "BGM_GEN" && bgmAsset && (isCompleted || isCurrent) && (
                            <div className="mt-4 animate-in fade-in slide-in-from-top-2 duration-500">
                               <audio 
                                 src={`/resources/asset?path=${encodeURIComponent(bgmAsset.filePath)}`} 
                                 controls 
                                 className="h-8 w-full max-w-[240px] opacity-80 hover:opacity-100 transition-all rounded-lg bg-pink-500/10" 
                               />
                               <div className="mt-2 px-1 flex justify-between items-center max-w-[240px]">
                                  <div className="flex items-center gap-1.5">
                                     <div className="w-1.5 h-1.5 rounded-full bg-pink-500 animate-pulse" />
                                     <span className="text-[9px] font-black text-slate-600 dark:text-pink-400 uppercase tracking-tighter">{bgmAsset.name || 'AI_COMPOSER'}</span>
                                  </div>
                                  <span className="text-[9px] font-mono font-bold text-slate-400 bg-slate-100 dark:bg-white/5 px-1.5 py-0.5 rounded-md">
                                     {bgmAsset.duration ? `${bgmAsset.duration}S` : 'RAW_BUF'}
                                  </span>
                               </div>
                            </div>
                          )}

                          {/* 图片预览区域 */}
                          {stage.id === "IMAGE_GEN" && imageAssets.length > 0 && (isCompleted || isCurrent) && (
                            <div className="flex flex-wrap gap-2 mt-4 animate-in fade-in zoom-in-95 duration-500">
                               {imageAssets.map((img:any) => (
                                 <div 
                                   key={img.id} 
                                   onClick={() => {
                                      setPreviewGroup(imageAssets.map((a:any) => a.filePath));
                                      setPreviewImage(img.filePath);
                                   }}
                                   className="w-12 h-12 rounded-lg bg-slate-900 overflow-hidden cursor-zoom-in border border-white/5 hover:scale-110 transition-transform shadow-lg"
                                 >
                                    <img src={`/resources/asset?path=${encodeURIComponent(img.filePath)}`} className="w-full h-full object-cover opacity-80 hover:opacity-100" alt="" />
                                 </div>
                               ))}
                            </div>
                          )}

                          {/* 音频预览区域 */}
                          {stage.id === "AUDIO_GEN" && audioAsset && (isCompleted || isCurrent) && (
                            <div className="mt-4 animate-in fade-in slide-in-from-top-2 duration-500">
                               <audio 
                                 src={`/resources/asset?path=${encodeURIComponent(audioAsset.filePath)}`} 
                                 controls 
                                 className="h-8 w-full max-w-[240px] opacity-60 hover:opacity-100 transition-opacity" 
                               />
                            </div>
                          )}

                          {showProgressBar && ( <div className="w-full max-w-xs space-y-1.5 animate-in fade-in slide-in-from-left-2 duration-500"><div className="flex justify-between text-[9px] font-black text-blue-500/80 uppercase"><span>Node_Phase_Progress</span><span>{displaySubProgress}%</span></div><div className="w-full h-1 bg-slate-100 dark:bg-white/5 rounded-full overflow-hidden shadow-inner"><div className="h-full bg-blue-500 transition-all duration-500 ease-out" style={{ width: `${displaySubProgress}%` }} /></div></div> )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        ))}
      </div>
      {/* 大图预览 Modal (支持轮播) */}
      {previewImage && (
        <div className="fixed inset-0 z-[200] flex items-center justify-center p-12">
           <div className="absolute inset-0 bg-slate-950/90 backdrop-blur-xl" onClick={() => setPreviewImage(null)} />
           
           <div className="relative max-w-4xl w-full aspect-video bg-black rounded-3xl overflow-hidden shadow-2xl border border-white/10 animate-in zoom-in-95 duration-300">
              <button onClick={() => setPreviewImage(null)} className="absolute top-6 right-6 p-2 bg-black/50 rounded-full text-white hover:bg-white/10 transition-all z-20"><X className="w-6 h-6" /></button>
              
              {/* 导航按钮 */}
              {previewGroup.length > 1 && (
                <>
                  <button 
                    onClick={(e) => {
                      e.stopPropagation();
                      const idx = previewGroup.indexOf(previewImage);
                      setPreviewImage(previewGroup[(idx - 1 + previewGroup.length) % previewGroup.length]);
                    }}
                    className="absolute left-6 top-1/2 -translate-y-1/2 p-4 bg-white/5 hover:bg-white/10 text-white rounded-full transition-all z-20"
                  >
                    <ChevronDown className="w-8 h-8 rotate-90" />
                  </button>
                  <button 
                    onClick={(e) => {
                      e.stopPropagation();
                      const idx = previewGroup.indexOf(previewImage);
                      setPreviewImage(previewGroup[(idx + 1) % previewGroup.length]);
                    }}
                    className="absolute right-6 top-1/2 -translate-y-1/2 p-4 bg-white/5 hover:bg-white/10 text-white rounded-full transition-all z-20"
                  >
                    <ChevronDown className="w-8 h-8 -rotate-90" />
                  </button>
                  <div className="absolute bottom-6 left-1/2 -translate-x-1/2 px-4 py-2 bg-black/50 rounded-full text-[10px] font-black text-white uppercase tracking-widest z-20">
                    {previewGroup.indexOf(previewImage) + 1} / {previewGroup.length}
                  </div>
                </>
              )}

              <img src={`/resources/asset?path=${encodeURIComponent(previewImage)}`} className="w-full h-full object-contain relative z-10" alt="" />
           </div>
        </div>
      )}

      <style dangerouslySetInnerHTML={{ __html: `@keyframes shimmer { 0% { transform: translateX(-100%); } 100% { transform: translateX(100%); } } .animate-shimmer { animation: shimmer 2s infinite; }`}} />
    </div>
  );
}
