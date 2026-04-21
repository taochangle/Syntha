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

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-10">
        {tasks.map((task) => {
          const videoAsset = task.assets.find(a => a.type === "VIDEO");
          const imageAsset = task.assets.find(a => a.type === "IMAGE");
          
          return (
            <div key={task.id} className="group bg-white/60 dark:bg-slate-900/40 backdrop-blur-xl border border-slate-200 dark:border-white/5 rounded-[2.5rem] overflow-hidden shadow-2xl transition-all hover:translate-y-[-4px]">
              {/* Thumbnail with Play Trigger */}
              <div 
                className="relative aspect-[9/16] bg-slate-950 cursor-pointer overflow-hidden"
                onClick={() => videoAsset && setPreviewVideo(videoAsset.filePath)}
              >
                {imageAsset ? (
                  <img 
                    src={`/resources/asset?path=${encodeURIComponent(imageAsset.filePath)}`}
                    className="w-full h-full object-cover opacity-60 group-hover:opacity-80 transition-all duration-700 group-hover:scale-110"
                    alt={task.title}
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center"><FileVideo className="w-12 h-12 text-slate-800" /></div>
                )}
                <div className="absolute inset-0 flex items-center justify-center">
                  <div className="w-20 h-20 bg-white/10 backdrop-blur-xl border border-white/20 rounded-full flex items-center justify-center shadow-2xl scale-90 group-hover:scale-100 transition-transform duration-500">
                    <Play className="w-8 h-8 text-white fill-current ml-1" />
                  </div>
                </div>
              </div>

              <div className="p-8 space-y-6">
                <h3 className="text-lg font-black leading-tight line-clamp-2">{task.title}</h3>
                <div className="flex gap-3">
                   <button className="flex-1 py-4 bg-slate-100 dark:bg-white/5 rounded-2xl text-[10px] font-black uppercase tracking-widest hover:bg-slate-200 transition-colors flex items-center justify-center gap-2">
                      <Download className="w-4 h-4" /> Download
                   </button>
                   <button className="p-4 bg-blue-600 hover:bg-blue-500 text-white rounded-2xl transition-all shadow-lg shadow-blue-500/20">
                      <Share2 className="w-5 h-5" />
                   </button>
                </div>
              </div>
            </div>
          );
        })}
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
