import { LoaderFunctionArgs } from "@remix-run/node";
import fs from "fs";
import path from "path";
import axios from "axios";

export async function loader({ request }: LoaderFunctionArgs) {
  const url = new URL(request.url);
  const filePath = url.searchParams.get("path");

  if (!filePath) {
    return new Response("Path Required", { status: 400 });
  }

  // Handle Remote URL (Proxy)
  if (filePath.startsWith("http")) {
    try {
      const response = await axios({
        method: 'get',
        url: filePath,
        responseType: 'stream',
        headers: {
          Range: request.headers.get("Range") || undefined,
        }
      });

      // 智能探测 MIME 类型，防止 S3 返回 octet-stream 导致时长显示 0s
      const ext = path.extname(new URL(filePath).pathname).toLowerCase();
      const mimeMap: Record<string, string> = {
        ".mp4": "video/mp4",
        ".mp3": "audio/mpeg",
        ".wav": "audio/wav",
        ".png": "image/png",
        ".jpg": "image/jpeg"
      };
      
      const headers = new Headers();
      // 优先使用我们根据后缀判断的类型，如果没有则回退到响应头
      headers.set("Content-Type", mimeMap[ext] || response.headers["content-type"] || "application/octet-stream");
      
      if (response.headers["content-length"]) headers.set("Content-Length", response.headers["content-length"]);
      if (response.headers["content-range"]) headers.set("Content-Range", response.headers["content-range"]);
      headers.set("Accept-Ranges", "bytes"); // 强制开启 Range 支持

      return new Response(response.data as any, {
        status: response.status,
        headers,
      });
    } catch (e: any) {
      console.error("[Asset Proxy Error]:", e.message);
      return new Response("Error fetching remote asset", { status: 500 });
    }
  }

  // Handle Local File
  if (!fs.existsSync(filePath)) {
    return new Response("File Not Found", { status: 404 });
  }

  const stat = fs.statSync(filePath);
  const fileSize = stat.size;
  const range = request.headers.get("range");

  const ext = path.extname(filePath).toLowerCase();
  const mimeMap: Record<string, string> = {
    ".mp4": "video/mp4",
    ".mp3": "audio/mpeg",
    ".wav": "audio/wav",
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg"
  };
  const contentType = mimeMap[ext] || "application/octet-stream";

  // 统一支持流式 Range Request
  if (range) {
    const parts = range.replace(/bytes=/, "").split("-");
    const start = parseInt(parts[0], 10);
    const end = parts[1] ? parseInt(parts[1], 10) : fileSize - 1;
    
    if (start >= fileSize) {
      return new Response("Requested range not satisfiable", { status: 416 });
    }

    const chunksize = end - start + 1;
    const file = fs.createReadStream(filePath, { start, end });
    
    return new Response(file as any, {
      status: 206,
      headers: {
        "Content-Range": `bytes ${start}-${end}/${fileSize}`,
        "Accept-Ranges": "bytes",
        "Content-Length": chunksize.toString(),
        "Content-Type": contentType,
      },
    });
  }

  const file = fs.createReadStream(filePath);
  return new Response(file as any, {
    headers: {
      "Content-Length": fileSize.toString(),
      "Content-Type": contentType,
      "Accept-Ranges": "bytes",
    },
  });
}
