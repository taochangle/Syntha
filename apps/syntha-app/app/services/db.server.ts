import { PrismaClient } from "@prisma/client";
import path from "path";
import fs from "fs";
import dotenv from "dotenv";
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// 智能寻找根目录 .env
let currentDir = __dirname;
while (currentDir !== path.parse(currentDir).root) {
  const envPath = path.join(currentDir, ".env");
  if (fs.existsSync(envPath)) {
    dotenv.config({ path: envPath });
    break;
  }
  currentDir = path.dirname(currentDir);
}

// 兜底逻辑：如果根目录没找到，尝试当前工作目录的父级
if (!process.env.DATABASE_URL) {
  dotenv.config({ path: path.join(process.cwd(), "../../.env") });
}

let prisma: PrismaClient;

declare global {
  var __db__: PrismaClient;
}

const dbUrl = process.env.DATABASE_URL;
console.log(`[Database] Initializing Prisma with URL: ${dbUrl}`);

if (process.env.NODE_ENV === "production") {
  prisma = new PrismaClient();
} else {
  if (!global.__db__) {
    global.__db__ = new PrismaClient();
  }
  prisma = global.__db__;
  
  // SQLite 性能与并发优化
  prisma.$connect().then(async () => {
    try {
      // 使用 $queryRawUnsafe 因为这些指令会返回结果
      await prisma.$queryRawUnsafe('PRAGMA journal_mode=WAL;');
      await prisma.$queryRawUnsafe('PRAGMA busy_timeout=5000;');
      console.log("[Database] WAL mode and Busy Timeout enabled.");
    } catch (e) {
      // 忽略重复设置或特定的驱动警告
    }
  });
}

export { prisma };
