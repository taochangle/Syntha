import { json, type LoaderFunctionArgs } from "@remix-run/node";
import { prisma } from "~/services/db.server";
import axios from "axios";

export async function loader({ request }: LoaderFunctionArgs) {
  const config = await prisma.systemConfig.findUnique({ where: { id: 'global' } });
  
  const status = {
    comfy: false,
    tts: false,
    media: false,
  };

  if (config?.comfyUrl) {
    try {
      await axios.get(`${config.comfyUrl.replace(/\/$/, "")}/system_stats`, { timeout: 2000 });
      status.comfy = true;
    } catch (e) {}
  }

  if (config?.ttsUrl) {
    try {
      await axios.get(config.ttsUrl.replace(/\/$/, ""), { timeout: 2000 });
      status.tts = true;
    } catch (e) {}
  }

  try {
    const mediaUrl = config?.llmUrl?.replace(":8101", ":8104") || "http://127.0.0.1:8104";
    await axios.get(`${mediaUrl}/health`, { timeout: 2000 });
    status.media = true;
  } catch (e) {}

  return json(status);
}
