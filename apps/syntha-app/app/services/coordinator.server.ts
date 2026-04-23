import axios from 'axios';
import ffmpeg from 'fluent-ffmpeg';
import path from 'path';
import fs from 'fs';
import os from 'os';
import WebSocket from 'ws';
import { v4 as uuidv4 } from 'uuid';
import { prisma } from './db.server';
import { emitter } from './emitter.server';
import { storage } from './storage.server';

export class TaskCoordinator {
  async runTask(taskId: string, startFrom: string = "IMAGE_GEN") {
    const task = await prisma.task.findUnique({ 
      where: { id: taskId },
      include: { assets: true, bgm: true }
    });
    if (!task) return;

    let currentProgress = task.progress;

    const updateStatus = async (status: string, progress: number, message?: string, subProgress?: number, isError: boolean = false, assets?: any[], bgm?: any) => {
      currentStatus = status;
      currentProgress = progress;
      await prisma.task.update({ 
        where: { id: taskId }, 
        data: { 
          status: isError ? "FAILED" : status, 
          progress,
          errorMessage: isError ? `ERROR|${status}|${message}` : (message ? `STATUS|${message}|${subProgress || 0}` : null)
        } 
      });
      emitter.emit("task-update", { taskId, status: isError ? "FAILED" : status, progress, message, subProgress, assets, bgm });
    };

    const saveAsset = async (type: string, filePath: string) => {
      const existing = await prisma.asset.findFirst({ where: { taskId, type } });
      if (existing) {
        await prisma.asset.update({ where: { id: existing.id }, data: { filePath } });
      } else {
        await prisma.asset.create({ data: { taskId, type, filePath } });
      }
    };

    let currentStatus = startFrom;

    try {
      const config = await prisma.systemConfig.findUnique({ where: { id: 'global' } });
      const ttsApi = config?.ttsUrl || process.env.EDGE_TTS_API || 'http://127.0.0.1:8100';
      const comfyApi = config?.comfyUrl || process.env.COMFYUI_API || 'http://127.0.0.1:8200';
      const mediaApi = config?.llmUrl?.replace(":8101", ":8104") || "http://127.0.0.1:8104";

      const currentTask = await prisma.task.findUnique({ where: { id: taskId }, include: { assets: true, bgm: true } });
      if (!currentTask) return;

      const prompts = currentTask.imagePrompt.split('\n').map(p => p.trim()).filter(p => p.length > 0);
      let imageAssets = currentTask.assets.filter(a => a.type.startsWith("IMAGE")).sort((a, b) => a.type.localeCompare(b.type));
      let imagePaths = imageAssets.map(a => a.filePath);
      let audioPath = currentTask.assets.find(a => a.type === "AUDIO")?.filePath;

      let startStage = startFrom;
      if (startFrom?.startsWith("ERROR|")) {
        startStage = startFrom.split("|")[1];
      } else if (startFrom === "FAILED" || startFrom === "PENDING") {
        startStage = "BGM_GEN";
      }
      
      console.log(`[Coordinator] Task ${taskId} resuming from ${startStage}. Assets: Imgs=${imagePaths.length}/${prompts.length}, Audio=${!!audioPath}`);

      // --- 0. 背景音乐生成 (BGM_GEN) ---
      const isBgmRetry = (startStage === "BGM_GEN");
      const needsBgm = isBgmRetry || (currentTask.bgmPrompt && !currentTask.bgmId);
      
      if (needsBgm) {
        currentStatus = "BGM_GEN";
        const finalBgmPrompt = currentTask.bgmPrompt || currentTask.title.substring(0, 50).trim() || "Epic cinematic style";
        await updateStatus('BGM_GEN', 2, `正在生成背景音乐: ${finalBgmPrompt.substring(0, 15)}...`, 10);
        try {
          const model = currentTask.bgmModel === "music-01" ? "music-2.6" : (currentTask.bgmModel || "music-2.6");
          console.log(`[Coordinator] Requesting BGM from media-service (model: ${model})...`);
          const bgmRes = await axios.post(`${mediaApi}/generate_bgm`, { prompt: finalBgmPrompt, model: model }, { timeout: 300000 });
          const musicData = bgmRes.data;
          
          let cloudPath = "";
          if (musicData.audio_url) {
             const tempBgm = path.join(os.tmpdir(), `syntha_bgm_${uuidv4()}.mp3`);
             const res = await axios({ url: musicData.audio_url, responseType: 'stream' });
             const writer = fs.createWriteStream(tempBgm);
             res.data.pipe(writer);
             await new Promise((rs, rj) => { writer.on('finish', rs); writer.on('error', rj); });
             
             const stats = fs.statSync(tempBgm);
             console.log(`[Coordinator] BGM Downloaded, size: ${stats.size} bytes`);
             if (stats.size < 1000) throw new Error(`BGM 文件过小 (${stats.size}B)，可能未正确下载`);
             
             cloudPath = await storage.upload(tempBgm, `bgm/${uuidv4()}.mp3`);
          } else if (musicData.local_path) {
             cloudPath = await storage.upload(musicData.local_path, `bgm/${uuidv4()}.mp3`);
          }
          
          const bgm = await prisma.bgm.create({
            data: { prompt: finalBgmPrompt, filePath: cloudPath, duration: Math.floor(musicData.duration || 0), name: finalBgmPrompt.substring(0, 20) }
          });
          await prisma.task.update({ where: { id: taskId }, data: { bgmId: bgm.id } });
          await updateStatus('BGM_GEN', 5, '背景音乐已就绪', 100, false, undefined, bgm);
        } catch (e: any) {
          const detailedError = e.response?.data?.detail || e.message;
          console.error("[Coordinator BGM Error]:", detailedError);
          throw new Error(detailedError);
        }
      }

      // --- 1. 图像生成 (ComfyUI) ---
      if (startStage === "BGM_GEN" || startStage === "IMAGE_GEN" || imagePaths.length < prompts.length) {
        currentStatus = "IMAGE_GEN";
        await updateStatus('IMAGE_GEN', 5, '开始多图序列生成...', 0);
        for (let i = 0; i < prompts.length; i++) {
           const assetType = `IMAGE_${String(i).padStart(3, '0')}`;
           const existing = currentTask.assets.find(a => a.type === assetType);
           if (startStage === "IMAGE_GEN" || !existing) {
             const subMsg = `正在生成第 ${i + 1}/${prompts.length} 张图...`;
             await updateStatus('IMAGE_GEN', 5 + Math.floor((i / prompts.length) * 35), subMsg, Math.floor((i / prompts.length) * 100));
             const localImg = await this.generateComfyImage(comfyApi, prompts[i], currentProgress, (s: string, p: number, m: string, sub: number) => {
                const globalP = 5 + Math.floor((i / prompts.length) * 35) + Math.floor((sub / 100) * (35 / prompts.length));
                updateStatus(s, globalP, `[${i+1}/${prompts.length}] ${m}`, sub);
             });
             const cloudPath = await storage.upload(localImg, `tasks/${taskId}/image_v${i}.png`);
             await saveAsset(assetType, cloudPath);
           }
        }
        const finalAssets = await prisma.asset.findMany({ where: { taskId, type: { startsWith: 'IMAGE_' } }, orderBy: { type: 'asc' } });
        imagePaths = finalAssets.map(a => a.filePath);
        await updateStatus('IMAGE_GEN', 40, `序列生成完成 (${imagePaths.length} 图)`, 100, false, finalAssets);
      }

      // --- 2. 语音合成 (Edge-TTS) ---
      if (startStage === "BGM_GEN" || startStage === "IMAGE_GEN" || startStage === "AUDIO_GEN" || !audioPath) {
        currentStatus = "AUDIO_GEN";
        await updateStatus('AUDIO_GEN', 50, '正在生成云端配音流...', 10);
        const ttsRes = await axios.post(`${ttsApi}/generate_audio`, {
          text: currentTask.title,
          voice: currentTask.voiceRefPath || "zh-CN-XiaoxiaoNeural"
        }, { timeout: 120000 });
        const ttsResult = ttsRes.data.audio_path;
        audioPath = ttsResult.startsWith("http") ? ttsResult : await storage.upload(ttsResult, `tasks/${taskId}/audio_v1.wav`);
        await saveAsset('AUDIO', audioPath);
        const audioAsset = await prisma.asset.findFirst({ where: { taskId, type: 'AUDIO' } });
        await updateStatus('AUDIO_GEN', 65, '配音已就绪 (Cloud)', 100, false, audioAsset ? [audioAsset] : []);
      }

      // --- 3. 视频合成 (FFmpeg) ---
      const existingVideo = currentTask.assets.find(a => a.type === "VIDEO")?.filePath;
      if (startStage === "BGM_GEN" || startStage === "IMAGE_GEN" || startStage === "AUDIO_GEN" || startStage === "VIDEO_SYNTH" || !existingVideo) {
        currentStatus = "VIDEO_SYNTH";
        await updateStatus('VIDEO_SYNTH', 70, '执行多图序列合成渲染...', 0);
        const tempVideo = path.join(os.tmpdir(), `syntha_render_${taskId}.mp4`);
        if (fs.existsSync(tempVideo)) fs.unlinkSync(tempVideo);
        
        await this.synthesizeVideo(imagePaths, audioPath!, tempVideo, currentTask, (sub: number) => {
          updateStatus('VIDEO_SYNTH', 70 + Math.floor(sub * 0.25), `正在编码视频帧...`, sub);
        });
        const finalVideoUrl = await storage.upload(tempVideo, `tasks/${taskId}/video_final.mp4`);
        await saveAsset('VIDEO', finalVideoUrl);
      }
      await updateStatus('COMPLETED', 100, '任务完成，本地临时文件已清理', 100);
    } catch (error: any) {
      const detailedError = error.response?.data?.detail || error.message || "Node Fault";
      console.error(`[Coordinator Error]:`, detailedError);
      await updateStatus(currentStatus, currentProgress, detailedError, undefined, true);
    }
  }

  private async generateComfyImage(baseUrl: string, prompt: string, currentProgress: number, onProgress: Function): Promise<string> {
    const clientId = uuidv4();
    const wsUrl = baseUrl.replace('http', 'ws') + `/ws?clientId=${clientId}`;
    const ws = new WebSocket(wsUrl);
    const [width, height] = (prompt.match(/RES:(\d+)x(\d+)/)?.[0] || "RES:720x1280").replace("RES:", "").split("x").map(Number);
    const workflowPath = path.join(process.cwd(), 'app/workflows/anima_workflow.json');
    const workflow = JSON.parse(fs.readFileSync(workflowPath, 'utf8'));
    workflow["60:11"].inputs.text = prompt.split("RES:")[0];
    workflow["60:19"].inputs.seed = Math.floor(Math.random() * 1000000000);
    workflow["60:28"].inputs.width = width;
    workflow["60:28"].inputs.height = height;

    return new Promise((resolve, reject) => {
      ws.on('open', async () => {
        try { await axios.post(`${baseUrl}/prompt`, { prompt: workflow, client_id: clientId }); }
        catch (e) { reject(new Error('ComfyUI 无法响应')); }
      });
      ws.on('message', async (data: string) => {
        const msg = JSON.parse(data.toString());
        if (msg.type === 'progress') {
          const sub = Math.floor((msg.data.value / msg.data.max) * 100);
          onProgress('IMAGE_GEN', currentProgress, `采样中: ${msg.data.value}/${msg.data.max}`, sub);
        }
        if (msg.type === 'status') {
          if (msg.data.status.executing === null) onProgress('IMAGE_GEN', currentProgress, 'ComfyUI 正在等待队列', 0);
        }
        if (msg.type === 'executing') {
          onProgress('IMAGE_GEN', currentProgress, `节点执行中: ID_${msg.data.node}`, 0);
        }
        if (msg.type === 'executed' && String(msg.data.node) === '46') {
          const imgData = msg.data.output.images[0];
          const viewUrl = `${baseUrl}/view?filename=${imgData.filename}&subfolder=${imgData.subfolder}&type=output`;
          const localPath = path.join(os.tmpdir(), `syntha_img_raw_${clientId}.png`);
          const response = await axios({ url: viewUrl, method: 'GET', responseType: 'stream' });
          const writer = fs.createWriteStream(localPath);
          response.data.pipe(writer);
          writer.on('finish', () => { ws.close(); resolve(localPath); });
        }
      });
      setTimeout(() => { ws.close(); reject(new Error('ComfyUI 超时')); }, 1200000); 
    });
  }

  private async synthesizeVideo(imagePaths: string[], audioPath: string, outputPath: string, task: any, onProgress?: Function) {
    const tempDir = path.join(process.cwd(), 'temp_assets');
    if (!fs.existsSync(tempDir)) fs.mkdirSync(tempDir, { recursive: true });
    const localImages: string[] = [];
    let localAudio = "";
    let localBgm = "";

    try {
      console.log(`[FFmpeg] 准备本地化资源...`);
      for (let i = 0; i < imagePaths.length; i++) {
        const localPath = path.join(os.tmpdir(), `syntha_img_${Date.now()}_${i}.png`);
        const res = await axios({ url: imagePaths[i], responseType: 'stream' });
        await new Promise((rs, rj) => res.data.pipe(fs.createWriteStream(localPath)).on('finish', rs).on('error', rj));
        localImages.push(localPath);
      }
      localAudio = path.join(os.tmpdir(), `syntha_audio_${Date.now()}.wav`);
      const audioRes = await axios({ url: audioPath, responseType: 'stream' });
      const audioWriter = fs.createWriteStream(localAudio);
      audioRes.data.pipe(audioWriter);
      await new Promise((rs, rj) => { audioWriter.on('finish', rs); audioWriter.on('error', rj); });

      if (task.bgmId) {
        const bgmAsset = await prisma.bgm.findUnique({ where: { id: task.bgmId } });
        if (bgmAsset) {
          localBgm = path.join(os.tmpdir(), `syntha_bgm_src_${Date.now()}.mp3`);
          const bgmRes = await axios({ url: bgmAsset.filePath, responseType: 'stream' });
          const bgmWriter = fs.createWriteStream(localBgm);
          bgmRes.data.pipe(bgmWriter);
          await new Promise((rs, rj) => { bgmWriter.on('finish', rs); bgmWriter.on('error', rj); });
          
          const stats = fs.statSync(localBgm);
          console.log(`[FFmpeg] Localized BGM size: ${stats.size} bytes`);
          if (stats.size < 1000) throw new Error("Localized BGM file is empty or corrupted.");
        }
      }

      const duration = await new Promise<number>((res, rej) => {
        ffmpeg.ffprobe(localAudio, (err, meta) => err ? rej(err) : res(meta.format.duration || 10));
      });

      const fps = 25;
      const durationPerImg = duration / localImages.length;
      const framesPerImg = Math.ceil(durationPerImg * fps);

      let filterStr = "";
      localImages.forEach((_, i) => {
        const fontPath = process.platform === 'darwin' ? "/System/Library/Fonts/PingFang.ttc" : "/usr/share/fonts/truetype/wqy/wqy-microhei.ttc";
        filterStr += `[${i}:v]scale=1080:1920,zoompan=z='min(zoom+0.0015,1.5)':d=${framesPerImg}:s=1080x1920:fps=${fps},trim=duration=${durationPerImg},setpts=PTS-STARTPTS[v${i}];`;
      });
      filterStr += localImages.map((_, i) => `[v${i}]`).join('') + `concat=n=${localImages.length}:v=1:a=0[vout]`;

      if (task.subtitleType !== "NONE") {
         const splitText = (text: string) => text.split(/[，。！？,.!?\n]/).filter(s => s.trim().length > 0);
         const cnChunks = splitText(task.title);
         const enChunks = splitText(task.captionEn || "");
         const maxChunks = Math.max(cnChunks.length, enChunks.length);
         const chunkDur = duration / (maxChunks || 1);
         let subFilters = "";
         const fontPath = process.platform === 'darwin' ? "/System/Library/Fonts/PingFang.ttc" : "/usr/share/fonts/truetype/wqy/wqy-microhei.ttc";

         for (let i = 0; i < maxChunks; i++) {
            const start = i * chunkDur;
            const end = (i + 1) * chunkDur;
            if (cnChunks[i]) {
              const safeTxt = cnChunks[i].replace(/:/g, '\\:').replace(/'/g, "'\\\\\\''");
              const yPos = task.subtitleType === "BILIN" ? "h-260" : "h-200";
              subFilters += `,drawtext=fontfile='${fontPath}':text='${safeTxt}':fontcolor=white:fontsize=48:box=1:boxcolor=black@0.5:boxborderw=10:x=(w-text_w)/2:y=${yPos}:enable='between(t,${start},${end})'`;
            }
            if (task.subtitleType === "BILIN" && enChunks[i]) {
              const safeTxt = enChunks[i].replace(/:/g, '\\:').replace(/'/g, "'\\\\\\''");
              subFilters += `,drawtext=fontfile='${fontPath}':text='${safeTxt}':fontcolor=yellow:fontsize=36:box=1:boxcolor=black@0.5:boxborderw=8:x=(w-text_w)/2:y=h-180:enable='between(t,${start},${end})'`;
            }
         }
         if (subFilters) filterStr += `;[vout]${subFilters.substring(1)}[vsub]`;
      }

      const ttsIndex = localImages.length;
      const bgmIndex = localImages.length + 1;
      const audioMap = localBgm ? "[aout]" : `${ttsIndex}:a`;
      if (localBgm) {
         // 强制移除所有空格
         filterStr += `;[${bgmIndex}:a]volume=0.4[bgm_base];[bgm_base][${ttsIndex}:a]sidechaincompress=threshold=0.1:ratio=4:attack=5:release=50[bgm_ducked];[bgm_ducked][${ttsIndex}:a]amix=inputs=2:duration=first[aout]`;
      }

      await new Promise((resolve, reject) => {
        const finalCmd = ffmpeg();
        localImages.forEach(img => finalCmd.input(img).inputOptions(['-loop 1']));
        finalCmd.input(localAudio);
        if (localBgm) finalCmd.input(localBgm).inputOptions(['-stream_loop -1']);

        const videoMap = task.subtitleType !== "NONE" ? "[vsub]" : "[vout]";

        finalCmd.complexFilter(filterStr)
          .outputOptions([
            `-map ${videoMap}`,
            `-map ${audioMap}`,
            '-shortest',
            '-pix_fmt yuv420p',
            `-r ${fps}`,
            '-c:v libx264',
            '-preset ultrafast',
            '-c:a aac',
            '-b:a 192k'
          ])
          .on('start', (cmdLine) => console.log(`[FFmpeg Command]: ${cmdLine}`))
          .on('progress', (p) => onProgress?.(Math.floor(p.percent || 0)))
          .on('end', resolve)
          .on('error', (err) => reject(err))
          .save(outputPath);
      });
    } finally {
      localImages.forEach(f => { try { fs.unlinkSync(f); } catch(e) {} });
      if (localAudio) { try { fs.unlinkSync(localAudio); } catch(e) {} }
      if (localBgm) { try { fs.unlinkSync(localBgm); } catch(e) {} }
    }
  }
}
