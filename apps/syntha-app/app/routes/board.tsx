import { useState, useEffect } from "react";
import { json } from "@remix-run/node";
import { useLoaderData } from "@remix-run/react";
import { PrismaClient } from "@prisma/client";
import { 
  CheckCircle2, 
  Circle, 
  Loader2, 
  ExternalLink,
  History,
  Activity
} from "lucide-react";
import { cn } from "~/utils/ui";

const STAGES = [
  { id: "IMAGE_GEN", label: "ComfyUI 图像生成", desc: "正在根据 Prompt 生成 1080x1920 视觉序列" },
  { id: "AUDIO_GEN", label: "F5-TTS 语音合成", desc: "正在克隆音色并生成同步音频流" },
  { id: "VIDEO_SYNTH", label: "FFmpeg 视频合成", desc: "正在执行音画对齐与 Zoom-in 滤镜渲染" },
  { id: "PUBLISHING", label: "社交平台发布", desc: "正在通过 Playwright 自动化上载视频" },
  { id: "COMPLETED", label: "发布成功", desc: "任务已完成，资产已持久化至 Gallery" },
];

export async function loader() {
  const prisma = new PrismaClient();
  const tasks = await prisma.task.findMany({
    orderBy: { createdAt: "desc" },
    take: 5
  });
  return json({ tasks });
}

export default function Board() {
  const { tasks: initialTasks } = useLoaderData<typeof loader>();
  const [tasks, setTasks] = useState(initialTasks);

  useEffect(() => {
    const eventSource = new EventSource("/api/events");
    eventSource.onmessage = (event) => {
      const update = JSON.parse(event.data);
      setTasks((prev) => 
        prev.map((t) => (t.id === update.taskId ? { ...t, ...update } : t))
      );
    };
    return () => eventSource.close();
  }, []);

  return (
    <div className="space-y-10">
      <header className="flex justify-between items-end">
        <div>
          <h2 className="text-3xl font-black tracking-tight flex items-center gap-3">
            <Activity className="text-emerald-500 w-8 h-8" />
            Live Status Board
          </h2>
          <p className="text-slate-500 mt-2 font-medium">Real-time monitoring of active AI orchestration pipelines.</p>
        </div>
        <div className="bg-slate-100 dark:bg-slate-800 px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 flex items-center gap-2 text-xs font-bold text-slate-500">
          <History className="w-4 h-4" />
          Last 5 Tasks
        </div>
      </header>

      <div className="grid grid-cols-1 gap-8">
        {tasks.map((task) => (
          <div key={task.id} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-8 shadow-sm transition-all hover:shadow-md">
            <div className="flex flex-col lg:flex-row gap-12">
              {/* Task Info */}
              <div className="lg:w-1/3 space-y-6">
                <div>
                  <div className="text-[10px] font-black uppercase tracking-widest text-blue-600 mb-1">Current Task</div>
                  <h3 className="text-xl font-bold leading-tight text-slate-800 dark:text-slate-200">{task.title}</h3>
                  <p className="text-xs text-slate-400 font-mono mt-2">UUID: {task.id}</p>
                </div>

                <div className="p-4 bg-slate-50 dark:bg-slate-950 rounded-2xl border border-slate-100 dark:border-slate-800 space-y-3">
                  <div className="flex justify-between text-[10px] font-black uppercase tracking-widest text-slate-400">
                    <span>Overall Progress</span>
                    <span>{task.progress}%</span>
                  </div>
                  <div className="w-full h-2 bg-slate-200 dark:bg-slate-800 rounded-full overflow-hidden">
                    <div 
                      className="h-full bg-gradient-to-r from-blue-600 to-emerald-400 transition-all duration-700 ease-out"
                      style={{ width: `${task.progress}%` }}
                    />
                  </div>
                </div>

                {task.status === "COMPLETED" && (
                  <button className="w-full py-3 bg-slate-900 dark:bg-white text-white dark:text-slate-900 rounded-xl text-xs font-bold flex items-center justify-center gap-2 hover:opacity-90 transition-opacity">
                    <ExternalLink className="w-4 h-4" />
                    Preview Final Video
                  </button>
                )}
              </div>

              {/* Stepper Logic */}
              <div className="flex-1 relative">
                <div className="absolute left-[19px] top-2 bottom-2 w-0.5 bg-slate-100 dark:bg-slate-800" />
                
                <div className="space-y-8 relative">
                  {STAGES.map((stage, idx) => {
                    const isCompleted = task.progress >= ((idx + 1) / STAGES.length) * 100 || task.status === "COMPLETED";
                    const isCurrent = task.status === stage.id || (task.status === "PENDING" && idx === 0);
                    
                    return (
                      <div key={stage.id} className="flex gap-6 group">
                        <div className="relative z-10">
                          <div className={cn(
                            "w-10 h-10 rounded-full flex items-center justify-center transition-all duration-500 border-4",
                            isCompleted ? "bg-emerald-500 border-emerald-100 dark:border-emerald-900/30 text-white" : 
                            isCurrent ? "bg-blue-600 border-blue-100 dark:border-blue-900/30 text-white animate-pulse-subtle" :
                            "bg-white dark:bg-slate-900 border-slate-100 dark:border-slate-800 text-slate-300"
                          )}>
                            {isCompleted ? <CheckCircle2 className="w-5 h-5" /> : 
                             isCurrent ? <Loader2 className="w-5 h-5 animate-spin" /> : 
                             <Circle className="w-5 h-5 fill-current" />}
                          </div>
                        </div>

                        <div className="flex-1 pt-1">
                          <h4 className={cn(
                            "font-bold text-sm transition-colors",
                            isCompleted ? "text-emerald-500" : isCurrent ? "text-blue-600 dark:text-blue-400" : "text-slate-400"
                          )}>
                            {stage.label}
                          </h4>
                          <p className="text-xs text-slate-500 dark:text-slate-500 mt-1 font-medium leading-relaxed">
                            {isCurrent ? (task.message || stage.desc) : stage.desc}
                          </p>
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
    </div>
  );
}
