import { S3Client, PutObjectCommand } from "@aws-sdk/client-s3";
import fs from "fs";
import path from "path";
import dotenv from "dotenv";

// 确保加载根目录 .env
dotenv.config({ path: path.join(process.cwd(), "../../.env") });

export class RustFSStorage {
  private client: S3Client;
  private bucket: string;

  constructor() {
    const endpoint = process.env.RUSTFS_ENDPOINT || "http://127.0.0.1:9000";
    this.bucket = process.env.RUSTFS_BUCKET || "syntha-assets";

    this.client = new S3Client({
      endpoint: endpoint.replace(/\/$/, ""),
      region: "auto", // RustFS 通常不需要真实 region
      credentials: {
        accessKeyId: process.env.RUSTFS_ACCESS_KEY || "",
        secretAccessKey: process.env.RUSTFS_SECRET_KEY || "",
      },
      forcePathStyle: true, // 关键：私有云存储必须开启此项
    });
  }

  /**
   * 上传文件，使用 S3 官方协议自动处理签名
   */
  async upload(localPath: string, remoteKey: string): Promise<string> {
    if (!fs.existsSync(localPath)) throw new Error(`文件不存在: ${localPath}`);
    
    const fileBuffer = fs.readFileSync(localPath);
    const cleanKey = remoteKey.replace(/^\//, "");

    try {
      console.log(`[S3/RustFS] 正在上传: ${cleanKey}...`);
      
      await this.client.send(new PutObjectCommand({
        Bucket: this.bucket,
        Key: cleanKey,
        Body: fileBuffer,
        ContentType: this.getContentType(localPath),
      }));

      // 生成访问 URL
      const url = `${process.env.RUSTFS_ENDPOINT?.replace(/\/$/, "")}/${this.bucket}/${cleanKey}`;
      
      // 上传成功后销毁本地临时文件
      try {
        fs.unlinkSync(localPath);
        console.log(`[Cleaner] 已删除临时文件: ${path.basename(localPath)}`);
      } catch(e) {}

      return url;
    } catch (error: any) {
      console.error(`[Storage Error]:`, error.message);
      throw new Error(`对象存储写入失败: ${error.message} (请检查 Key 和 Bucket 权限)`);
    }
  }

  private getContentType(filePath: string): string {
    const ext = path.extname(filePath).toLowerCase();
    const mimeMap: Record<string, string> = {
      ".mp4": "video/mp4",
      ".mp3": "audio/mpeg",
      ".png": "image/png",
      ".wav": "audio/wav",
      ".jpg": "image/jpeg",
      ".jpeg": "image/jpeg",
    };
    return mimeMap[ext] || "application/octet-stream";
  }
}

export const storage = new RustFSStorage();
