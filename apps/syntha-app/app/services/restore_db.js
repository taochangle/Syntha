import { PrismaClient } from "@prisma/client";
const prisma = new PrismaClient();

async function run() {
  console.log("Restoring core tasks...");
  
  // 1. 恢复西游记 Demo 任务
  await prisma.task.upsert({
    where: { id: "cmo8h1yvd0007n8k187d9jd38" },
    update: {},
    create: {
      id: "cmo8h1yvd0007n8k187d9jd38",
      title: "在东胜神洲傲来国有一座花果山。山上有一块仙石，自开天辟地以来，吸收天地精华、日月灵气。一日，仙石崩裂，产下一粒石卵，化作一个石猴。这石猴眼运金光，射冲斗府，拜谢四方。从此，他在这花果山中与众猴嬉戏，开始了非凡的传奇。",
      imagePrompt: "A mystical giant peak of Mount Huaguo...\nThe giant mystical stone exploding...\nA small monkey made of stone...",
      voiceRefPath: "zh-CN-YunjianNeural",
      subtitleType: "CN",
      status: "COMPLETED",
      progress: 100,
      errorMessage: "STATUS|任务完成，本地临时文件已清理|100"
    }
  });

  // 2. 为该任务恢复 Assets (根据 S3 结构)
  const taskId = "cmo8h1yvd0007n8k187d9jd38";
  const baseUrl = "http://127.0.0.1:9000/syntha-assets";
  
  for(let i=0; i<5; i++) {
    await prisma.asset.create({
      data: { taskId, type: "IMAGE_00" + i, filePath: `${baseUrl}/tasks/${taskId}/image_v${i}.png` }
    });
  }
  await prisma.asset.create({
    data: { taskId, type: "VIDEO", filePath: `${baseUrl}/tasks/${taskId}/video_final.mp4` }
  });

  console.log("Core task restored.");
}

run();
