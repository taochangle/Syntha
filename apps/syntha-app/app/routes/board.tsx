import { useState, useEffect } from "react";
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
  RefreshCw
} from "lucide-react";
import { cn } from "~/utils/ui";
import { prisma } from "~/services/db.server";
import { useTranslation } from "react-i18next";
import { TaskCoordinator } from "~/services/coordinator.server";

const STAGES = [
  { id: "IMAGE_GEN", label: "ComfyUI 图像生成", idle: "等待分配图像生成节点", done: "视觉序列生成成功并已持久化" },
  { id: "AUDIO_GEN", label: "Edge-TTS 语音合成", idle: "等待配音引擎调度", done: "全云端配音流合成完毕" },
  { id: "VIDEO_SYNTH", label: "FFmpeg 视频合成", idle: "等待执行渲染对齐", done: "高清视频作品已渲染就绪" },
  { id: "COMPLETED", label: "流水线任务成功", idle: "任务流程圆满结束", done: "资产已在分发中心可见" },
];

export async function loader() {
  const tasks = await prisma.task.findMany({ orderBy: { createdAt: "desc" }, take: 15 });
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

  return json({ success: false });
}

export default function Board() {
  const { t } = useTranslation();
  const { tasks: initialTasks } = useLoaderData<typeof loader>();
  const [tasks, setTasks] = useState(initialTasks);
  const fetcher = useFetcher();

  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [retryMenuId, setRetryMenuId] = useState<string | null>(null);

  useEffect(() => {
    const eventSource = new EventSource("/api/events");
    eventSource.onmessage = (event) => {
      const update = JSON.parse(event.data);
      setTasks((prev) => prev.map((t) => (t.id === update.taskId ? { ...t, ...update } : t)));
    };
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
               {(task.status === "FAILED" || task.status === "COMPLETED") && (
                 <div className="relative">
                    <button onClick={() => setRetryMenuId(retryMenuId === task.id ? null : task.id)} className="p-3 bg-blue-500/10 text-blue-500 hover:bg-blue-500 hover:text-white rounded-xl transition-all border border-blue-500/20"><RotateCcw className="w-4 h-4" /></button>
                    {retryMenuId === task.id && (
                      <div className="absolute right-0 top-full mt-3 w-56 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-2xl shadow-2xl p-2 animate-in slide-in-from-top-2 duration-200 z-[100]">
                         <button onClick={() => handleRetry(task.id, "IMAGE_GEN")} className="w-full flex items-center gap-3 p-3 hover:bg-slate-100 dark:hover:bg-white/5 rounded-xl text-left"><RefreshCw className="w-4 h-4 text-blue-500" /><div><p className="text-[10px] font-black uppercase">Re-Generate Image</p></div></button>
                         <button onClick={() => handleRetry(task.id, "AUDIO_GEN")} className="w-full flex items-center gap-3 p-3 hover:bg-slate-100 dark:hover:bg-white/5 rounded-xl text-left border-t border-slate-100 dark:border-white/5"><Mic className="w-4 h-4 text-orange-500" /><div><p className="text-[10px] font-black uppercase">Re-Synthesis Voice</p></div></button>
                         <button onClick={() => handleRetry(task.id, "VIDEO_SYNTH")} className="w-full flex items-center gap-3 p-3 hover:bg-slate-100 dark:hover:bg-white/5 rounded-xl text-left border-t border-slate-100 dark:border-white/5"><Video className="w-4 h-4 text-emerald-500" /><div><p className="text-[10px] font-black uppercase">Re-Render Video</p></div></button>
                      </div>
                    )}
                 </div>
               )}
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
                        const failedStage = task.errorMessage?.includes("|") ? task.errorMessage.split("|")[0] : "IMAGE_GEN";
                        handleRetry(task.id, failedStage);
                      }}
                      className="w-full py-3 bg-red-500 text-white rounded-xl text-[10px] font-black uppercase tracking-widest flex items-center justify-center gap-2 hover:bg-red-600 transition-all shadow-lg shadow-red-500/20"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      Retry_{task.errorMessage?.includes("|") ? task.errorMessage.split("|")[0] : "FAILED_PHASE"}
                    </button>
                  </div> 
                )}
              </div>

              <div className="flex-1 relative pl-4">
                <div className="absolute left-[34px] top-4 bottom-4 w-px bg-slate-200 dark:bg-white/5" />
                <div className="space-y-12 relative">
                  {STAGES.map((stage, idx) => {
                    const stageThreshold = ((idx + 1) / STAGES.length) * 100;
                    const isCompleted = task.status === "COMPLETED" || task.progress >= stageThreshold;
                    const isCurrent = task.status === stage.id || (task.status === "PENDING" && idx === 0);
                    
                    // 动态文案逻辑
                    let displayDesc = isCurrent && task.message ? task.message : (isCompleted ? stage.done : stage.idle);
                    
                    // 如果实时消息没有收到（比如刷新），尝试从 errorMessage 解析 STATUS| 消息
                    if (isCurrent && !task.message && task.errorMessage?.startsWith("STATUS|")) {
                      displayDesc = task.errorMessage.split("STATUS|")[1];
                    }

                    return (
                      <div key={stage.id} className="flex gap-8 group">
                        <div className="relative z-10"><div className={cn("w-10 h-10 rounded-2xl flex items-center justify-center transition-all duration-700 border-2 shadow-lg", isCompleted ? "bg-emerald-500 border-emerald-400 text-white rotate-[360deg] shadow-emerald-500/20 scale-110" : isCurrent ? "bg-blue-600 border-blue-400 text-white animate-pulse shadow-blue-500/30 scale-110" : "bg-slate-50 dark:bg-black/20 border-slate-200 dark:border-white/5 text-slate-400")}>{isCompleted ? <CheckCircle2 className="w-5 h-5" /> : isCurrent ? <Loader2 className="w-5 h-5 animate-spin" /> : <Circle className="w-4 h-4 fill-current opacity-20" />}</div></div>
                        <div className="flex-1 pt-1 space-y-3">
                          <h4 className={cn("font-black text-[10px] uppercase tracking-[0.2em] transition-colors", isCompleted ? "text-emerald-500" : isCurrent ? "text-blue-500" : "text-slate-500")}>{stage.label}</h4>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 font-medium leading-relaxed max-w-sm italic">{displayDesc}</p>
                          {isCurrent && task.subProgress !== undefined && task.status !== "COMPLETED" && ( <div className="w-full max-w-xs space-y-1.5 animate-in fade-in slide-in-from-left-2 duration-500"><div className="flex justify-between text-[9px] font-black text-blue-500/80 uppercase"><span>Node_Phase_Progress</span><span>{task.subProgress}%</span></div><div className="w-full h-1 bg-slate-100 dark:bg-white/5 rounded-full overflow-hidden shadow-inner"><div className="h-full bg-blue-500 transition-all duration-500 ease-out" style={{ width: `${task.subProgress}%` }} /></div></div> )}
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
      <style dangerouslySetInnerHTML={{ __html: `@keyframes shimmer { 0% { transform: translateX(-100%); } 100% { transform: translateX(100%); } } .animate-shimmer { animation: shimmer 2s infinite; }`}} />
    </div>
  );
}
