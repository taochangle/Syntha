import { LoaderFunctionArgs } from "@remix-run/node";
import fs from "fs";
import path from "path";

export async function loader({ request }: LoaderFunctionArgs) {
  const url = new URL(request.url);
  const filePath = url.searchParams.get("path");

  if (!filePath || !fs.existsSync(filePath)) {
    return new Response("File Not Found", { status: 404 });
  }

  const stat = fs.statSync(filePath);
  const fileSize = stat.size;
  const range = request.headers.get("range");

  const ext = path.extname(filePath).toLowerCase();
  const contentType = ext === ".mp4" ? "video/mp4" : ext === ".png" ? "image/png" : "application/octet-stream";

  // 支持视频流拖拽 (Range Request)
  if (range) {
    const parts = range.replace(/bytes=/, "").split("-");
    const start = parseInt(parts[0], 10);
    const end = parts[1] ? parseInt(parts[1], 10) : fileSize - 1;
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
    },
  });
}
