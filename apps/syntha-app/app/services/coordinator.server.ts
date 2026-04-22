import axios from 'axios';
import ffmpeg from 'fluent-ffmpeg';
import path from 'path';
import fs from 'fs';
import WebSocket from 'ws';
import { v4 as uuidv4 } from 'uuid';
import { prisma } from './db.server';
import { emitter } from './emitter.server';
import { storage } from './storage.server';

export class TaskCoordinator {
  async runTask(taskId: string, startFrom: string = "IMAGE_GEN") {
    const task = await prisma.task.findUnique({ 
      where: { id: taskId },
      include: { assets: true }
    });
    if (!task) return;

    let currentProgress = task.progress;

    const updateStatus = async (status: string, progress: number, message?: string, subProgress?: number, isError: boolean = false, assets?: any[]) => {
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
      emitter.emit("task-update", { taskId, status: isError ? "FAILED" : status, progress, message, subProgress, assets });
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
      const comfyApi = config?.comfyUrl || process.env.COMFYUI_API || 'http://127.0.0.1:8200';
      const ttsApi = config?.ttsUrl || process.env.EDGE_TTS_API || 'http://127.0.0.1:8100';

      const currentTask = await prisma.task.findUnique({ where: { id: taskId }, include: { assets: true } });
      if (!currentTask) return;

      const prompts = currentTask.imagePrompt.split('\n').map(p => p.trim()).filter(p => p.length > 0);
      let imageAssets = currentTask.assets.filter(a => a.type.startsWith("IMAGE"));
      imageAssets.sort((a, b) => a.type.localeCompare(b.type));
      let imagePaths = imageAssets.map(a => a.filePath);
      let audioPath = currentTask.assets.find(a => a.type === "AUDIO")?.filePath;

      let startStage = startFrom;
      if (startFrom?.startsWith("ERROR|")) {
        startStage = startFrom.split("|")[1];
      } else if (startFrom === "FAILED") {
        startStage = "IMAGE_GEN";
      }
      
      console.log(`[Coordinator] Task ${taskId} resuming from ${startStage}. Assets: Imgs=${imagePaths.length}/${prompts.length}, Audio=${!!audioPath}`);

      // --- 1. 图像生成 (ComfyUI) ---
      if (startStage === "IMAGE_GEN" || imagePaths.length < prompts.length) {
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
      if (startStage === "IMAGE_GEN" || startStage === "AUDIO_GEN" || !audioPath) {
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
      if (startStage === "IMAGE_GEN" || startStage === "AUDIO_GEN" || startStage === "VIDEO_SYNTH" || !existingVideo) {
        await updateStatus('VIDEO_SYNTH', 70, '执行多图序列合成渲染...', 0);
        
        const renderDir = path.join(process.cwd(), 'temp_renders');
        if (!fs.existsSync(renderDir)) fs.mkdirSync(renderDir, { recursive: true });
        const tempVideo = path.join(renderDir, `render_${taskId}.mp4`);
        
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
          const localPath = path.join(process.cwd(), `temp_img_${clientId}.png`);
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
      // 1. 预下载所有资源到本地
      console.log(`[FFmpeg] 准备本地化资源...`);
      for (let i = 0; i < imagePaths.length; i++) {
        const localPath = path.join(tempDir, `img_${Date.now()}_${i}.png`);
        const res = await axios({ url: imagePaths[i], responseType: 'stream' });
        await new Promise((rs, rj) => res.data.pipe(fs.createWriteStream(localPath)).on('finish', rs).on('error', rj));
        localImages.push(localPath);
      }

      localAudio = path.join(tempDir, `audio_${Date.now()}.wav`);
      const audioRes = await axios({ url: audioPath, responseType: 'stream' });
      await new Promise((rs, rj) => audioRes.data.pipe(fs.createWriteStream(localAudio)).on('finish', rs).on('error', rj));

      // 下载 BGM (如果存在)
      const bgmAsset = task.bgmId ? await prisma.bgm.findUnique({ where: { id: task.bgmId } }) : null;
      if (bgmAsset) {
        localBgm = path.join(tempDir, `bgm_${Date.now()}.mp3`);
        const bgmRes = await axios({ url: bgmAsset.filePath, responseType: 'stream' });
        await new Promise((rs, rj) => bgmRes.data.pipe(fs.createWriteStream(localBgm)).on('finish', rs).on('error', rj));
      }

      // 2. 获取时长
      const duration = await new Promise<number>((res, rej) => {
        ffmpeg.ffprobe(localAudio, (err, meta) => err ? rej(err) : res(meta.format.duration || 10));
      });

      const fps = 25;
      const durationPerImg = duration / localImages.length;
      const framesPerImg = Math.ceil(durationPerImg * fps);

      console.log(`[FFmpeg] 开始合成: 时长 ${duration}s, 本地资源已就绪 (${localImages.length} 图, BGM=${!!localBgm})`);

      // 3. 构建滤镜字符串
      let filterStr = "";
      localImages.forEach((_, i) => {
        filterStr += `[${i}:v]scale=1080:1920,zoompan=z='min(zoom+0.0015,1.5)':d=${framesPerImg}:s=1080x1920:fps=${fps},trim=duration=${durationPerImg},setpts=PTS-STARTPTS[v${i}];`;
      });
      filterStr += localImages.map((_, i) => `[v${i}]`).join('') + `concat=n=${localImages.length}:v=1:a=0[vout]`;

      // 4. 字幕处理
      if (task.subtitleType !== "NONE") {
         const cnText = task.title.replace(/:/g, '\\:').replace(/'/g, "'\\\\\\''");
         const enText = (task.captionEn || "").replace(/:/g, '\\:').replace(/'/g, "'\\\\\\''");
         const splitText = (text: string) => text.split(/[，。！？,.!?\n]/).filter(s => s.trim().length > 0);
         const cnChunks = splitText(cnText);
         const enChunks = splitText(enText);
         const maxChunks = Math.max(cnChunks.length, enChunks.length);
         const chunkDur = duration / (maxChunks || 1);

         let subFilters = "";
         for (let i = 0; i < maxChunks; i++) {
            const start = i * chunkDur;
            const end = (i + 1) * chunkDur;
            // 中文字幕
            if (cnChunks[i]) {
              const yPos = task.subtitleType === "BILIN" ? "h-260" : "h-200";
              // 优先寻找苹方字体，指定 fontindex=0 提高 FFmpeg 识别成功率
              const fontPath = process.platform === 'darwin' 
                ? "/System/Library/Fonts/PingFang.ttc" 
                : "/usr/share/fonts/truetype/wqy/wqy-microhei.ttc";
              
              const fontArg = process.platform === 'darwin' 
                ? `fontfile='${fontPath}':fontindex=0` 
                : `fontfile='${fontPath}'`;

              subFilters += `,drawtext=${fontArg}:text='${cnChunks[i]}':fontcolor=white:fontsize=48:box=1:boxcolor=black@0.5:boxborderw=10:x=(w-text_w)/2:y=${yPos}:enable='between(t,${start},${end})'`;
            }
            
            // 英文子字幕 (双语模式)
            if (task.subtitleType === "BILIN" && enChunks[i]) {
              const fontPath = process.platform === 'darwin' 
                ? "/System/Library/Fonts/PingFang.ttc" 
                : "/usr/share/fonts/truetype/wqy/wqy-microhei.ttc";

              const fontArg = process.platform === 'darwin' 
                ? `fontfile='${fontPath}':fontindex=0` 
                : `fontfile='${fontPath}'`;

              subFilters += `,drawtext=${fontArg}:text='${enChunks[i]}':fontcolor=yellow:fontsize=36:box=1:boxcolor=black@0.5:boxborderw=8:x=(w-text_w)/2:y=h-180:enable='between(t,${start},${end})'`;
            }
         }
         if (subFilters) filterStr += `;[vout]${subFilters.substring(1)}[vsub]`;
      }

      // 5. 音频混合与闪避 (Audio Ducking)
      // 输入布局: [0...n-1]图像, [n]人声, [n+1]BGM (可选)
      const ttsIndex = localImages.length;
      const bgmIndex = localImages.length + 1;
      
      if (localBgm) {
         // aout 链: BGM先降低基础音量 -> 根据人声进行压缩(闪避) -> 混合
         // sidechaincompress: 当人声出现时，BGM自动压低
         filterStr += `;[${bgmIndex}:a]volume=0.4[bgm_base]; [bgm_base][${ttsIndex}:a]sidechaincompress=threshold=0.1:ratio=4:attack=5:release=50[bgm_ducked]; [bgm_ducked][${ttsIndex}:a]amix=inputs=2:duration=first[aout]`;
      }

      await new Promise((resolve, reject) => {
        const finalCmd = ffmpeg();
        localImages.forEach(img => finalCmd.input(img).inputOptions(['-loop 1']));
        finalCmd.input(localAudio);
        if (localBgm) {
          finalCmd.input(localBgm).inputOptions(['-stream_loop -1']); // BGM 循环播放
        }

        const videoMap = task.subtitleType !== "NONE" ? "[vsub]" : "[vout]";
        const audioMap = localBgm ? "[aout]" : `${ttsIndex}:a`;

        finalCmd
          .complexFilter(filterStr)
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
