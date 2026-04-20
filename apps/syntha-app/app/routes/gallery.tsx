import { json } from "@remix-run/node";
import { useLoaderData } from "@remix-run/react";
import { PrismaClient } from "@prisma/client";
import { 
  Play, 
  Download, 
  Share2, 
  Clock, 
  FileVideo,
  MoreVertical,
  Search,
  Filter
} from "lucide-react";
import { cn } from "~/utils/ui";

export async function loader() {
  const prisma = new PrismaClient();
  // 只查询已完成且有资产的任务
  const tasks = await prisma.task.findMany({
    where: { status: "COMPLETED" },
    include: { assets: true },
    orderBy: { createdAt: "desc" },
  });
  return json({ tasks });
}

export default function Gallery() {
  const { tasks } = useLoaderData<typeof loader>();

  return (
    <div className="space-y-10">
      {/* Header with Search/Filter */}
      <header className="flex flex-col md:flex-row md:items-center justify-between gap-6">
        <div>
          <h2 className="text-3xl font-black tracking-tight flex items-center gap-3">
            <FileVideo className="text-orange-500 w-8 h-8" />
            Media Gallery
          </h2>
          <p className="text-slate-500 mt-2 font-medium">Explore and manage your AI-generated masterpieces.</p>
        </div>

        <div className="flex items-center gap-3">
          <div className="relative group">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 group-focus-within:text-blue-500 transition-colors" />
            <input 
              type="text" 
              placeholder="Search content..." 
              className="pl-10 pr-4 py-2.5 bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl text-sm focus:ring-4 focus:ring-blue-500/10 outline-none w-64 transition-all"
            />
          </div>
          <button className="p-2.5 bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl hover:bg-slate-200 dark:hover:bg-slate-800 transition-colors">
            <Filter className="w-5 h-5 text-slate-500" />
          </button>
        </div>
      </header>

      {/* Grid Layout */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-8">
        {tasks.length === 0 && (
          <div className="col-span-full py-20 bg-slate-50 dark:bg-slate-900/50 border-2 border-dashed border-slate-200 dark:border-slate-800 rounded-3xl text-center">
            <div className="w-16 h-16 bg-slate-100 dark:bg-slate-800 rounded-full flex items-center justify-center mx-auto mb-4">
               <FileVideo className="w-8 h-8 text-slate-400" />
            </div>
            <p className="text-slate-500 font-bold">No generated assets found yet.</p>
            <p className="text-slate-400 text-xs mt-1">Complete your first task to see results here.</p>
          </div>
        )}

        {tasks.map((task) => {
          const videoAsset = task.assets.find(a => a.type === "VIDEO");
          const imageAsset = task.assets.find(a => a.type === "IMAGE");
          
          return (
            <div key={task.id} className="group bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl overflow-hidden shadow-sm hover:shadow-xl hover:-translate-y-1 transition-all duration-300">
              {/* Thumbnail Area */}
              <div className="relative aspect-[9/16] bg-slate-950 overflow-hidden">
                {imageAsset ? (
                   <img 
                    src={`https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?q=80&w=2564&auto=format&fit=crop`} // 模拟封面，真实场景建议用本地资源路由
                    alt={task.title}
                    className="w-full h-full object-cover opacity-80 group-hover:opacity-100 group-hover:scale-105 transition-all duration-500"
                   />
                ) : (
                  <div className="w-full h-full flex items-center justify-center text-slate-700">
                    <FileVideo className="w-12 h-12 opacity-20" />
                  </div>
                )}
                
                {/* Overlay Play Button */}
                <div className="absolute inset-0 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
                   <div className="w-16 h-16 bg-white/20 backdrop-blur-md border border-white/30 rounded-full flex items-center justify-center shadow-2xl scale-75 group-hover:scale-100 transition-transform">
                      <Play className="w-6 h-6 text-white fill-current ml-1" />
                   </div>
                </div>

                <div className="absolute top-4 left-4">
                  <span className="px-3 py-1 bg-black/40 backdrop-blur-md border border-white/10 text-[10px] font-black text-white rounded-full uppercase tracking-widest">
                    Vertical HD
                  </span>
                </div>
              </div>

              {/* Content Area */}
              <div className="p-6 space-y-4">
                <div className="flex justify-between items-start gap-4">
                  <h3 className="font-bold text-sm leading-snug line-clamp-2 text-slate-800 dark:text-slate-200">
                    {task.title}
                  </h3>
                  <button className="text-slate-400 hover:text-slate-900 dark:hover:text-white transition-colors">
                    <MoreVertical className="w-5 h-5" />
                  </button>
                </div>

                <div className="flex items-center gap-3 text-[10px] font-bold text-slate-500 uppercase tracking-wider">
                  <div className="flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5 text-blue-500" />
                    {new Date(task.createdAt).toLocaleDateString()}
                  </div>
                  <span className="w-1 h-1 bg-slate-300 rounded-full" />
                  <div className="flex items-center gap-1.5">
                    <Share2 className="w-3.5 h-3.5 text-emerald-500" />
                    Published
                  </div>
                </div>

                <div className="pt-2 flex gap-2">
                  <button className="flex-1 py-2.5 bg-slate-900 dark:bg-white text-white dark:text-slate-900 rounded-xl text-[10px] font-black uppercase tracking-widest hover:opacity-90 transition-opacity flex items-center justify-center gap-2">
                    <Download className="w-3.5 h-3.5" />
                    Download
                  </button>
                  <button className="p-2.5 border border-slate-200 dark:border-slate-800 rounded-xl hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors">
                    <Share2 className="w-4 h-4 text-slate-600" />
                  </button>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
