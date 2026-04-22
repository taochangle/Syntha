import { LoaderFunctionArgs } from "@remix-run/node";
import { eventStream } from "remix-utils/sse/server";
import { emitter } from "~/services/emitter.server";
import { prisma } from "~/services/db.server";

export async function loader({ request }: LoaderFunctionArgs) {
  return eventStream(request.signal, (send) => {
    // 1. 建立连接时，立即发送一次当前正在进行中的任务状态
    const pushCurrentStatus = async () => {
      const activeTasks = await prisma.task.findMany({
        where: {
          status: { notIn: ["COMPLETED", "FAILED"] }
        }
      });

      for (const task of activeTasks) {
        // 尝试解析保存在 errorMessage 中的状态消息和子进度
        let message = undefined;
        let subProgress = undefined;
        if (task.errorMessage?.startsWith("STATUS|")) {
           const parts = task.errorMessage.split("|");
           message = parts[1];
           subProgress = parts[2] ? parseInt(parts[2], 10) : undefined;
        }

        send({
          data: JSON.stringify({
            taskId: task.id,
            status: task.status,
            progress: task.progress,
            message: message,
            subProgress: subProgress
          })
        });
      }
    };

    pushCurrentStatus();

    // 2. 增加心跳机制，每 15 秒发送一次，防止连接断开
    const heartbeat = setInterval(() => {
      send({ event: "ping", data: "heartbeat" });
    }, 15000);

    // 3. 监听后续实时更新
    const handler = (data: any) => {
      send({ data: JSON.stringify(data) });
    };

    emitter.on("task-update", handler);
    return () => {
      clearInterval(heartbeat);
      emitter.off("task-update", handler);
    };
  });
}
