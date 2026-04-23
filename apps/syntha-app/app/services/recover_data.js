import { S3Client, ListObjectsV2Command } from "@aws-sdk/client-s3";
import dotenv from "dotenv";
import path from "path";

dotenv.config({ path: "../../.env" });

const s3 = new S3Client({
  endpoint: process.env.RUSTFS_ENDPOINT,
  region: "us-east-1",
  credentials: {
    accessKeyId: process.env.RUSTFS_ACCESS_KEY,
    secretAccessKey: process.env.RUSTFS_SECRET_KEY,
  },
  forcePathStyle: true,
});

async function run() {
  console.log("Scanning bucket: " + process.env.RUSTFS_BUCKET);
  const command = new ListObjectsV2Command({
    Bucket: process.env.RUSTFS_BUCKET,
    Prefix: "tasks/",
  });

  const { Contents } = await s3.send(command);
  const taskIds = new Set();
  
  if (Contents) {
    Contents.forEach(obj => {
      const parts = obj.Key.split("/");
      if (parts[1]) taskIds.add(parts[1]);
    });
  }
  
  console.log("FOUND_TASK_IDS:" + Array.from(taskIds).join(","));
}

run();
