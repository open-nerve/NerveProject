/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { Button } from "@nerve/propel/button";

declare global {
  interface Window {
    /** Ended as the app starts (entry.client.tsx): from then on what fails is the app's to say. */
    __nerveStart?: AbortController;
  }
}

const ID = "unstarted";

// page_error's words and common.retry, as the locales have them (unstarted.test.tsx), in every language at once: which
// one the person reads is for the app to know, and it is the app that did not come.
const TEXTS = [
  {
    lang: "en",
    title: "This page could not be loaded",
    description:
      "The app could not get some of this page's files from the server. Check your connection and retry. If the problem persists, contact your administrator.",
  },
  {
    lang: "zh-CN",
    title: "页面没有加载出来",
    description: "应用没有从服务器取到这个页面要用的文件。请检查网络后重试。如果问题仍然存在，请联系管理员。",
  },
];

/**
 * Shows what Unstarted has to say once a script of the page fails, by its own event or, an import's, by the window's.
 * It runs as text in the page nerve serves, before any file of the app: nothing outside it is there.
 */
function watchStart(id: string) {
  const start = new AbortController();
  const { signal } = start;
  const says = document.getElementById(id);
  if (!says) return;
  const failed = ({ target }: Event) => {
    if (!(target instanceof Element) || target.tagName === "SCRIPT") says.hidden = false;
  };
  window.__nerveStart = start;
  window.addEventListener("error", failed, { capture: true, signal });
  window.addEventListener("unhandledrejection", failed, { signal });
  says.querySelector("button")?.addEventListener("click", () => window.location.reload(), { signal });
  signal.addEventListener("abort", () => {
    says.hidden = true;
  });
}

/**
 * Over the logo of the page nerve serves, once one of the app's first files cannot be had: that the page could not be
 * loaded, and a retry. Without it the logo would beat for ever, as only the app's own code says anything else.
 */
export function Unstarted() {
  return (
    <>
      <div id={ID} hidden role="alert" className="absolute inset-0 bg-canvas p-6">
        <div className="mx-auto flex h-full max-w-xl flex-col justify-center gap-6">
          {TEXTS.map(({ lang, title, description }) => (
            <div key={lang} lang={lang} className="flex flex-col gap-2.5">
              <h1 className="text-18 font-semibold text-primary">{title}</h1>
              <p className="text-14 font-medium text-secondary">{description}</p>
            </div>
          ))}
          <div>
            <Button variant="primary" size="lg">
              Retry / 重试
            </Button>
          </div>
        </div>
      </div>
      <script
        // the build may write the function otherwise for the server than for the browser, which does not run it again
        suppressHydrationWarning
        dangerouslySetInnerHTML={{ __html: `(${watchStart.toString()})(${JSON.stringify(ID)})` }}
      />
    </>
  );
}
