import { LoaderFunctionArgs } from "@remix-run/node";
import { eventStream } from "remix-utils/sse/server";
import { emitter } from "~/services/emitter.server";

export async function loader({ request }: LoaderFunctionArgs) {
  return eventStream(request.signal, (send) => {
    const handler = (data: any) => {
      send({ data: JSON.stringify(data) });
    };

    emitter.on("task-update", handler);
    return () => {
      emitter.off("task-update", handler);
    };
  });
}
