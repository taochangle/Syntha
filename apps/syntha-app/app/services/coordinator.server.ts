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

    const updateStatus = async (status: string, progress: number, message?: string, subProgress?: number, isError: boolean = false) => {
      currentStatus = status;
      currentProgress = progress;
      await prisma.task.update({ 
        where: { id: taskId }, 
        data: { 
          status: isError ? "FAILED" : status, 
          progress,
          errorMessage: isError ? `${status}|${message}` : (message ? `STATUS|${message}` : null)
        } 
      });
      emitter.emit("task-update", { taskId, status: isError ? "FAILED" : status, progress, message, subProgress });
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

      let imagePath = task.assets.find(a => a.type === "IMAGE")?.filePath;
      let audioPath = task.assets.find(a => a.type === "AUDIO")?.filePath;

      console.log(`[Coordinator] Task ${taskId} starting from ${startFrom}. Assets found: Image=${!!imagePath}, Audio=${!!audioPath}`);

      // --- 1. 图像生成 (ComfyUI) ---
      if (startFrom === "IMAGE_GEN" || !imagePath) {
        await updateStatus('IMAGE_GEN', 5, '正在调度 ComfyUI 渲染...', 0);
        const localImg = await this.generateComfyImage(comfyApi, task, currentProgress, (s: string, p: number, m: string, sub: number) => updateStatus(s, p, m, sub));
        imagePath = await storage.upload(localImg, `tasks/${taskId}/image_v1.png`);
        await saveAsset('IMAGE', imagePath);
        await updateStatus('IMAGE_GEN', 40, '图像已就绪 (Cloud)', 100);
      } else {
        console.log(`[Coordinator] Skipping IMAGE_GEN, using existing: ${imagePath}`);
      }

      // --- 2. 语音合成 (Edge-TTS) ---
      if (startFrom === "IMAGE_GEN" || startFrom === "AUDIO_GEN" || !audioPath) {
        await updateStatus('AUDIO_GEN', 50, '正在生成云端配音流...', 10);
        const ttsRes = await axios.post(`${ttsApi}/generate_audio`, {
          text: task.title,
          voice: task.voiceRefPath || "zh-CN-XiaoxiaoNeural"
        }, { timeout: 120000 });
        
        const ttsResult = ttsRes.data.audio_path;
        if (ttsResult.startsWith("http")) {
          audioPath = ttsResult;
        } else {
          audioPath = await storage.upload(ttsResult, `tasks/${taskId}/audio_v1.wav`);
        }
        
        await saveAsset('AUDIO', audioPath);
        await updateStatus('AUDIO_GEN', 65, '配音已就绪 (Cloud)', 100);
      } else {
        console.log(`[Coordinator] Skipping AUDIO_GEN, using existing: ${audioPath}`);
      }

      // --- 3. 视频合成 (FFmpeg) ---
      // 只有当从头开始，或者手动指定从视频合成开始，或者视频还不存在时才执行
      const existingVideo = task.assets.find(a => a.type === "VIDEO")?.filePath;
      if (startFrom === "IMAGE_GEN" || startFrom === "AUDIO_GEN" || startFrom === "VIDEO_SYNTH" || !existingVideo) {
        await updateStatus('VIDEO_SYNTH', 70, '执行 1080p 合成渲染...', 0);
        const tempVideo = path.join(process.cwd(), `temp_${taskId}.mp4`);
        await this.synthesizeVideo(imagePath!, audioPath!, tempVideo, (sub: number) => {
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

  private async generateComfyImage(baseUrl: string, task: any, currentProgress: number, onProgress: Function): Promise<string> {
    const clientId = uuidv4();
    const wsUrl = baseUrl.replace('http', 'ws') + `/ws?clientId=${clientId}`;
    const ws = new WebSocket(wsUrl);
    const [width, height] = (task.imagePrompt.match(/RES:(\d+)x(\d+)/)?.[0] || "RES:720x1280").replace("RES:", "").split("x").map(Number);

    const workflowPath = path.join(process.cwd(), 'app/workflows/anima_workflow.json');
    const workflow = JSON.parse(fs.readFileSync(workflowPath, 'utf8'));
    workflow["60:11"].inputs.text = task.imagePrompt.split("RES:")[0];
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
          onProgress('IMAGE_GEN', Math.floor(sub * 0.3) + 5, `采样中: ${msg.data.value}/${msg.data.max}`, sub);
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

  private synthesizeVideo(imagePath: string, audioPath: string, outputPath: string, onProgress?: Function) {
    return new Promise((resolve, reject) => {
      ffmpeg()
        .input(imagePath).loop(10)
        .input(audioPath)
        .videoFilters([{ filter: 'zoompan', options: { z: 'min(zoom+0.0015,1.5)', d: '125', s: '1080x1920' } }])
        .outputOptions(['-shortest', '-pix_fmt yuv420p'])
        .on('progress', (p) => { if (onProgress) onProgress(Math.floor(p.percent || 0)); })
        .on('end', resolve)
        .on('error', reject)
        .save(outputPath);
    });
  }
}
