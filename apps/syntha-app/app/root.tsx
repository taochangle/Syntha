import {
  Links,
  Meta,
  Outlet,
  Scripts,
  ScrollRestoration,
  useLoaderData,
  useRouteError,
  isRouteErrorResponse,
} from "@remix-run/react";
import type { LinksFunction, LoaderFunctionArgs } from "@remix-run/node";
import { json } from "@remix-run/node";
import styles from "./tailwind.css?url";
import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import i18next from "~/i18next.server";
import { UIShell } from "~/components/UIShell";
import { AlertTriangle } from "lucide-react";
import { prisma } from "~/services/db.server";
import axios from "axios";

export const links: LinksFunction = () => [
  { rel: "stylesheet", href: styles },
];

export async function loader({ request }: LoaderFunctionArgs) {
  const locale = await i18next.getLocale(request);
  const [config, vocalCount] = await Promise.all([
    prisma.systemConfig.findUnique({ where: { id: "global" } }),
    prisma.vocal.count()
  ]);
  
  let finalConfig = config;
  if (!finalConfig) {
    finalConfig = await prisma.systemConfig.create({
      data: { 
        id: "global", 
        comfyUrl: process.env.COMFYUI_API || "http://127.0.0.1:8200", 
        ttsUrl: process.env.EDGE_TTS_API || "http://127.0.0.1:8100",
        llmUrl: process.env.LLM_API || "http://127.0.0.1:8101"
      }
    });
  }
  return json({ locale, config: finalConfig, vocalCount });
}

export async function action({ request }: LoaderFunctionArgs) {
  const formData = await request.formData();
  const intent = formData.get("intent");

  if (intent === "updateConfig") {
    await prisma.systemConfig.update({
      where: { id: "global" },
      data: { 
        comfyUrl: formData.get("comfyUrl") as string, 
        ttsUrl: formData.get("ttsUrl") as string,
        llmUrl: formData.get("llmUrl") as string
      }
    });
    return json({ success: true });
  }

  if (intent === "syncVocals") {
    const config = await prisma.systemConfig.findUnique({ where: { id: "global" } });
    const ttsApi = config?.ttsUrl || process.env.EDGE_TTS_API || "http://127.0.0.1:8100";
    try {
      const res = await axios.get(`${ttsApi}/voices`);
      const voices = res.data;
      for (const v of voices) {
        await prisma.vocal.upsert({
          where: { id: v.id },
          update: { label: v.label, gender: v.gender, lang: v.lang, desc: v.desc },
          create: { id: v.id, label: v.label, gender: v.gender, lang: v.lang, desc: v.desc }
        });
      }
      return json({ success: true, count: voices.length });
    } catch (e: any) {
      return json({ success: false, error: e.message }, { status: 500 });
    }
  }

  return null;
}

export const handle = { i18n: "common" };

export function Document({ children, locale = "zh", title }: { children: React.ReactNode; locale?: string; title?: string }) {
  return (
    <html lang={locale} className="h-full">
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        {title && <title>{title}</title>}
        <Meta />
        <Links />
      </head>
      <body className="h-full bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 antialiased overflow-hidden">
        {children}
        <ScrollRestoration />
        <Scripts />
      </body>
    </html>
  );
}

export default function App() {
  const data = useLoaderData<typeof loader>();
  const { i18n } = useTranslation();

  useEffect(() => {
    if (data?.locale && i18n.language !== data.locale) {
      i18n.changeLanguage(data.locale);
    }
  }, [data?.locale, i18n]);

  return (
    <Document locale={data?.locale}>
      <UIShell config={data?.config} vocalCount={data?.vocalCount}>
        <Outlet />
      </UIShell>
    </Document>
  );
}

export function ErrorBoundary() {
  const error = useRouteError();
  return (
    <Document title="System Error">
      <div className="min-h-screen flex flex-col items-center justify-center p-6 text-center">
        <div className="w-20 h-20 bg-red-100 dark:bg-red-900/30 rounded-full flex items-center justify-center mb-6">
          <AlertTriangle className="text-red-600 w-10 h-10" />
        </div>
        <h1 className="text-2xl font-black mb-2">
          {isRouteErrorResponse(error) ? `${error.status} ${error.statusText}` : "App Crash"}
        </h1>
        <a href="/" className="px-8 py-3 bg-blue-600 text-white rounded-2xl font-bold">Back to Dashboard</a>
      </div>
    </Document>
  );
}
