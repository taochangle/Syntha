import axios from 'axios';
import ffmpeg from 'fluent-ffmpeg';
import path from 'path';
import fs from 'fs';
import { PrismaClient } from '@prisma/client';
import { emitter } from './emitter.server';
import { SocialPublisher } from './publisher.server';

const prisma = new PrismaClient();
const publisher = new SocialPublisher();

export class TaskCoordinator {
  async runTask(taskId: string) {
    const task = await prisma.task.findUnique({ where: { id: taskId } });
    if (!task) return;

    const updateStatus = async (status: string, progress: number, extra = {}) => {
      await prisma.task.update({ where: { id: taskId }, data: { status, progress } });
      emitter.emit("task-update", { taskId, status, progress, ...extra });
    };

    try {
      // 1. Image Generation
      await updateStatus('IMAGE_GEN', 10);
      const mockImagePath = path.join(process.env.ASSETS_DIR!, 'mock_image.png');
      if (!fs.existsSync(mockImagePath)) fs.writeFileSync(mockImagePath, 'placeholder');
      await prisma.asset.create({ data: { taskId, type: 'IMAGE', filePath: mockImagePath } });
      await updateStatus('IMAGE_GEN', 40);

      // 2. Audio Generation
      await updateStatus('AUDIO_GEN', 50);
      const ttsRes = await axios.post(`${process.env.F5_TTS_API}/generate_audio`, {
        text: task.title,
        ref_audio_path: task.voiceRefPath
      });
      const audioPath = ttsRes.data.audio_path;
      await prisma.asset.create({ data: { taskId, type: 'AUDIO', filePath: audioPath } });

      // 3. Video Synthesis
      await updateStatus('VIDEO_SYNTH', 70);
      const videoPath = path.join(process.env.OUTPUT_DIR!, `video_${taskId}.mp4`);
      await this.synthesizeVideo(mockImagePath, audioPath, videoPath);
      await prisma.asset.create({ data: { taskId, type: 'VIDEO', filePath: videoPath } });

      // 4. Publishing
      await updateStatus('PUBLISHING', 90);
      await publisher.publish('douyin', videoPath, task.title, (msg) => {
        emitter.emit("task-update", { taskId, status: 'PUBLISHING', progress: 95, message: msg });
      });

      await updateStatus('COMPLETED', 100, { videoPath });

    } catch (error: any) {
      console.error(`Task ${taskId} failed:`, error.message);
      await updateStatus('FAILED', 0, { error: error.message });
    }
  }

  private synthesizeVideo(imagePath: string, audioPath: string, outputPath: string) {
    return new Promise((resolve, reject) => {
      ffmpeg()
        .input(imagePath).loop(1)
        .input(audioPath)
        .videoFilters([{
          filter: 'zoompan',
          options: { z: 'min(zoom+0.0015,1.5)', d: '125', s: '1080x1920' }
        }])
        .outputOptions(['-shortest', '-pix_fmt yuv420p'])
        .on('end', resolve)
        .on('error', reject)
        .save(outputPath);
    });
  }
}
