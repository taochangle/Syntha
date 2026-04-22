import { useState } from "react";
import { json, type ActionFunctionArgs } from "@remix-run/node";
import { useLoaderData, useFetcher } from "@remix-run/react";
import { 
  Play, 
  Download, 
  Share2, 
  FileVideo,
  X,
  Send,
  Users,
} from "lucide-react";
import { cn } from "~/utils/ui";
import { prisma } from "~/services/db.server";
import { useTranslation } from "react-i18next";

export async function loader() {
  const [tasks, accounts] = await Promise.all([
    prisma.task.findMany({
      where: { status: "COMPLETED" },
      include: { assets: true, publishRecords: { include: { account: true } } },
      orderBy: { createdAt: "desc" },
    }),
    prisma.socialAccount.findMany({ where: { isActive: true } })
  ]);
  return json({ tasks, accounts });
}

export default function Gallery() {
  const { t } = useTranslation();
  const { tasks, accounts } = useLoaderData<typeof loader>();
  const [previewVideo, setPreviewVideo] = useState<string | null>(null);

  return (
    <div className="space-y-12">
      <header>
        <h2 className="text-4xl font-black tracking-tight flex items-center gap-4 text-slate-800 dark:text-white">
          <FileVideo className="text-orange-500 w-10 h-10" />
          {t("gallery.title")}
        </h2>
        <p className="text-slate-500 mt-2 font-medium">{t("gallery.subtitle")}</p>
      </header>

      {tasks.length === 0 && (
        <div className="py-32 bg-slate-50/50 dark:bg-slate-900/20 border-2 border-dashed border-slate-200 dark:border-white/5 rounded-[3rem] text-center">
           <p className="text-slate-500 font-bold">{t("gallery.no_assets")}</p>
        </div>
      )}

      <div className="bg-white/60 dark:bg-slate-900/40 backdrop-blur-xl border border-slate-200 dark:border-white/5 rounded-[2.5rem] overflow-hidden shadow-2xl">
        <div className="overflow-x-auto">
          <table className="w-full border-collapse">
            <thead>
              <tr className="border-b border-slate-100 dark:border-white/5 text-[10px] font-black uppercase text-slate-400 tracking-[0.2em]">
                <th className="px-8 py-6 text-left w-24">Preview</th>
                <th className="px-6 py-6 text-left">Task Title / ID</th>
                <th className="px-6 py-6 text-left w-40">Created At</th>
                <th className="px-8 py-6 text-right w-48">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-white/5">
              {tasks.map((task) => {
                const videoAsset = task.assets.find(a => a.type === "VIDEO");
                const imageAsset = task.assets.find(a => a.type.startsWith("IMAGE"));
                
                return (
                  <tr key={task.id} className="group hover:bg-slate-50/50 dark:hover:bg-white/5 transition-colors">
                    <td className="px-8 py-4">
                       <div 
                         className="relative w-16 h-16 rounded-xl bg-slate-950 overflow-hidden cursor-pointer shadow-lg group-hover:scale-110 transition-all duration-500"
                         onClick={() => videoAsset && setPreviewVideo(videoAsset.filePath)}
                       >
                         {imageAsset ? (
                           <img 
                             src={`/resources/asset?path=${encodeURIComponent(imageAsset.filePath)}`}
                             className="w-full h-full object-cover opacity-80"
                             alt=""
                           />
                         ) : (
                           <div className="w-full h-full flex items-center justify-center"><FileVideo className="w-6 h-6 text-slate-700" /></div>
                         )}
                         <div className="absolute inset-0 flex items-center justify-center bg-black/20 opacity-0 group-hover:opacity-100 transition-opacity">
                            <Play className="w-5 h-5 text-white fill-current" />
                         </div>
                       </div>
                    </td>
                    <td className="px-6 py-4">
                       <div className="flex flex-col gap-1">
                          <span className="text-sm font-black text-slate-800 dark:text-slate-100 leading-tight line-clamp-1">{task.title}</span>
                          <span className="text-[9px] font-mono font-bold text-slate-400 uppercase tracking-tighter">{task.id}</span>
                       </div>
                    </td>
                    <td className="px-6 py-4">
                       <span className="text-[10px] font-bold text-slate-500">{new Date(task.createdAt).toLocaleString()}</span>
                    </td>
                    <td className="px-8 py-4 text-right">
                       <div className="flex gap-2 justify-end">
                          <a 
                            href={`/resources/asset?path=${encodeURIComponent(videoAsset?.filePath || '')}&download=1`} 
                            download 
                            className="p-2.5 bg-slate-100 dark:bg-white/5 text-slate-500 hover:text-slate-900 dark:hover:text-white rounded-lg transition-all"
                            title="Download"
                          >
                             <Download className="w-4 h-4" />
                          </a>
                          <button className="p-2.5 bg-blue-500/10 text-blue-500 hover:bg-blue-500 hover:text-white rounded-lg transition-all shadow-sm">
                             <Share2 className="w-4 h-4" />
                          </button>
                       </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Video Preview Modal */}
      {previewVideo && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-6 md:p-20">
          <div className="absolute inset-0 bg-slate-950/90 backdrop-blur-xl" onClick={() => setPreviewVideo(null)} />
          <div className="relative w-full max-w-sm aspect-[9/16] bg-black rounded-[3rem] overflow-hidden shadow-2xl border border-white/10 animate-in zoom-in-95 duration-300">
            <button 
              onClick={() => setPreviewVideo(null)}
              className="absolute top-8 right-8 z-10 p-3 bg-black/50 backdrop-blur-xl border border-white/10 rounded-full text-white hover:bg-white/10 transition-colors"
            >
              <X className="w-6 h-6" />
            </button>
            <video 
              src={`/resources/asset?path=${encodeURIComponent(previewVideo)}`}
              className="w-full h-full object-contain"
              controls
              autoPlay
            />
          </div>
        </div>
      )}
    </div>
  );
}
