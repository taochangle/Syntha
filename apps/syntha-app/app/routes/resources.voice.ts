import { LoaderFunctionArgs } from "@remix-run/node";
import fs from "fs";
import axios from "axios";
import { prisma } from "~/services/db.server";

export async function loader({ request }: LoaderFunctionArgs) {
  const url = new URL(request.url);
  const voicePath = url.searchParams.get("path");
  const type = url.searchParams.get("type");

  if (!voicePath) return new Response("Missing Path", { status: 400 });

  // 1. 处理 Edge-TTS 预览 (转发请求)
  if (type === "edge") {
    try {
      const config = await prisma.systemConfig.findUnique({ where: { id: "global" } });
      const ttsApi = config?.ttsUrl || process.env.EDGE_TTS_API || "http://127.0.0.1:8100";

      // 代理请求到 Python 后端，设置 arraybuffer
      const response = await axios.get(`${ttsApi}/preview`, {


        params: { voice: voicePath },
        responseType: "arraybuffer",
        timeout: 10000 // 设置 10 秒超时
      });

      return new Response(response.data, {
        headers: {
          "Content-Type": "audio/mpeg",
          "Content-Length": response.data.byteLength.toString(),
          "Cache-Control": "public, max-age=3600"
        },
      });
    } catch (e: any) {
      const errorMsg = e.response?.data?.detail || e.message;
      console.error("[TTS Proxy Error]:", errorMsg);
      return new Response(`TTS Service Error: ${errorMsg}`, { status: 502 });
    }
  }

  // 2. 本地/对象存储文件流回放
  if (voicePath.startsWith("http")) {
    // 如果是对象存储 URL，直接 302 重定向
    return Response.redirect(voicePath, 302);
  }

  if (fs.existsSync(voicePath)) {
    const file = fs.readFileSync(voicePath);
    return new Response(file, {
      headers: { "Content-Type": "audio/wav" },
    });
  }

  return new Response("Not Found", { status: 404 });
}
