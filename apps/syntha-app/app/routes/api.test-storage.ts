import { json, type LoaderFunctionArgs } from "@remix-run/node";
import { ListBucketsCommand, S3Client } from "@aws-sdk/client-s3";
import path from "path";
import dotenv from "dotenv";

// 加载根目录 .env
dotenv.config({ path: path.join(process.cwd(), "../../.env") });

export async function loader({ request }: LoaderFunctionArgs) {
  const endpoint = process.env.RUSTFS_ENDPOINT || "http://127.0.0.1:9000";
  const accessKey = process.env.RUSTFS_ACCESS_KEY || "";
  const secretKey = process.env.RUSTFS_SECRET_KEY || "";
  const bucket = process.env.RUSTFS_BUCKET || "syntha-assets";

  const client = new S3Client({
    endpoint: endpoint.replace(/\/$/, ""),
    region: "auto",
    credentials: {
      accessKeyId: accessKey,
      secretAccessKey: secretKey,
    },
    forcePathStyle: true,
  });

  try {
    console.log(`[Diagnostic] Node.js testing S3 connection to: ${endpoint}`);
    const result = await client.send(new ListBucketsCommand({}));
    
    return json({
      status: "success",
      message: "Node.js S3 Client Connected Successfully!",
      buckets: result.Buckets?.map(b => b.Name),
      env_check: {
        endpoint,
        bucket,
        key_provided: accessKey.length > 0
      }
    });
  } catch (error: any) {
    console.error("[Diagnostic Error]:", error);
    return json({
      status: "error",
      message: error.message,
      code: error.$metadata?.httpStatusCode,
      tip: "Please verify AccessKey/SecretKey and ensure RustFS is running."
    }, { status: 500 });
  }
}
