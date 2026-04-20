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
import { useState, useEffect } from "react";
import { useTranslation } from "react-i18next";
import i18next from "~/i18next.server";
import { UIShell } from "~/components/UIShell";
import { AlertTriangle } from "lucide-react";

export const links: LinksFunction = () => [
  { rel: "stylesheet", href: styles },
];

export async function loader({ request }: LoaderFunctionArgs) {
  const locale = await i18next.getLocale(request);
  return json({ locale });
}

export const handle = { i18n: "common" };

// 基础文档容器 (无数据依赖，保证 ErrorBoundary 安全)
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
      <body className="h-full bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 antialiased">
        {children}
        <ScrollRestoration />
        <Scripts />
      </body>
    </html>
  );
}

export default function App() {
  const { locale } = useLoaderData<typeof loader>();
  const { i18n } = useTranslation();

  // 关键修复：确保客户端 i18n 实例与服务端 locale 保持同步，防止 Hydration 失败
  useEffect(() => {
    if (locale && i18n.language !== locale) {
      i18n.changeLanguage(locale);
    }
  }, [locale, i18n]);

  return (
    <Document locale={locale}>
      <UIShell>
        <Outlet />
      </UIShell>
    </Document>
  );
}

export function ErrorBoundary() {
  const error = useRouteError();
  console.error(error);

  return (
    <Document title="System Error">
      <div className="min-h-screen flex flex-col items-center justify-center p-6 text-center">
        <div className="w-20 h-20 bg-red-100 dark:bg-red-900/30 rounded-full flex items-center justify-center mb-6">
          <AlertTriangle className="text-red-600 w-10 h-10" />
        </div>
        <h1 className="text-2xl font-black mb-2">
          {isRouteErrorResponse(error) ? `${error.status} ${error.statusText}` : "App Crash"}
        </h1>
        <p className="text-slate-500 mb-8 max-w-sm">
          {isRouteErrorResponse(error) 
            ? "The requested orchestration node is offline." 
            : "A critical runtime fault was detected."}
        </p>
        <a href="/" className="px-8 py-3 bg-blue-600 text-white rounded-2xl font-bold">
          Back to Dashboard
        </a>
      </div>
    </Document>
  );
}
