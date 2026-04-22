import { json, type LoaderFunctionArgs } from "@remix-run/node";
import { prisma } from "~/services/db.server";
import axios from "axios";

export async function loader({ request }: LoaderFunctionArgs) {
  const config = await prisma.systemConfig.findUnique({ where: { id: 'global' } });
  
  const status = {
    comfy: false,
    tts: false,
  };

  if (config?.comfyUrl) {
    try {
      // 后端请求后端，无视 CORS
      await axios.get(`${config.comfyUrl.replace(/\/$/, "")}/system_stats`, { timeout: 2000 });
      status.comfy = true;
    } catch (e) {
      status.comfy = false;
    }
  }

  if (config?.ttsUrl) {
    try {
      await axios.get(config.ttsUrl.replace(/\/$/, ""), { timeout: 2000 });
      status.tts = true;
    } catch (e) {
      status.tts = false;
    }
  }

  return json(status);
}
