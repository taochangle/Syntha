import { LoaderFunctionArgs } from "@remix-run/node";
import fs from "fs";
import path from "path";

export async function loader({ request }: LoaderFunctionArgs) {
  const url = new URL(request.url);
  const voicePath = url.searchParams.get("path");

  if (!voicePath || !voicePath.startsWith("/Volumes/970EVO")) {
    return new Response("Invalid Path", { status: 400 });
  }

  if (!fs.existsSync(voicePath)) {
    return new Response("File Not Found", { status: 404 });
  }

  const file = fs.readFileSync(voicePath);
  return new Response(file, {
    headers: {
      "Content-Type": "audio/wav",
      "Content-Length": file.length.toString(),
    },
  });
}
