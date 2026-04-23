import { S3Client, HeadObjectCommand } from "@aws-sdk/client-s3";
import dotenv from "dotenv";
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
  const key = "bgm/a1959f3d-e76d-4eb7-bddb-947760f11fc1.mp3";
  try {
    const data = await s3.send(new HeadObjectCommand({
      Bucket: process.env.RUSTFS_BUCKET,
      Key: key,
    }));
    console.log("BGM_SIZE:" + data.ContentLength);
    console.log("CONTENT_TYPE:" + data.ContentType);
  } catch (e) {
    console.log("ERROR:" + e.message);
  }
}
run();
