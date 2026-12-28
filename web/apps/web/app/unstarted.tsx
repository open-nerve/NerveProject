/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { Fragment } from "react";
import { Button } from "@nerve/propel/button";
import { STALE_ASSET_ERROR_SIGNATURES } from "@/lib/stale-asset-error";

declare global {
  interface Window {
    /** Ended as the app starts (entry.client.tsx): from then on what fails is the app's to say. */
    __nerveStart?: AbortController;
  }
}

const ID = "unstarted";

// page_error's words and common.retry, as the locales have them (unstarted.test.tsx), in every language at once: which
// one the person reads is for the app to know, and it is the app that did not come.
const TEXTS = {
  /** A file nerve did not give. */
  unloaded: [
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
  ],
  /** One it gave, which did not run. */
  failed: [
    {
      lang: "en",
      title: "Looks like something went wrong!",
      description: "Try refreshing the page. If the problem persists, contact your administrator.",
    },
    { lang: "zh-CN", title: "页面出错了", description: "请刷新页面重试。如果问题仍然存在，请联系管理员。" },
  ],
};
const RETRY = [
  { lang: "en", text: "Retry" },
  { lang: "zh-CN", text: "重试" },
];

/**
 * Shows what Unstarted has to say once a file of the app fails before it starts, the first that does: that nerve did
 * not give it, by its script's event or, an import's, by the rejection that carries one of notGot, the browsers' words
 * for that; or that it did not run. What an extension of the browser runs in the page fails as the app's files do, and
 * is told by its address, another origin's; a rejection that names no address counts, as a file the browser cannot read
 * has none.
 * It runs as text in the page nerve serves, before any file of the app: nothing outside it is there.
 */
function watchStart(id: string, notGot: string[]) {
  const start = new AbortController();
  const { signal } = start;
  const says = document.getElementById(id);
  if (!says) return;
  const own = `${window.location.origin}/`;
  const ownOrUnnamed = (text: string) => text.includes(own) || !text.includes("://");
  const say = (why: string) => {
    const words = says.querySelector<HTMLElement>(`[data-why="${why}"]`);
    if (!says.hidden || !words) return;
    says.hidden = words.hidden = false;
    signal.addEventListener("abort", () => {
      says.hidden = words.hidden = true;
    });
  };
  window.__nerveStart = start;
  window.addEventListener(
    "error",
    (event) => {
      const { target } = event;
      if (target instanceof HTMLScriptElement) {
        if (ownOrUnnamed(target.src)) say("unloaded");
      } else if (!(target instanceof Element) && event.filename.startsWith(own)) say("failed");
    },
    { capture: true, signal }
  );
  window.addEventListener(
    "unhandledrejection",
    ({ reason }) => {
      if (!(reason instanceof Error)) return;
      if (notGot.some((words) => reason.message.includes(words))) {
        if (ownOrUnnamed(reason.message)) say("unloaded");
      } else if (ownOrUnnamed(String(reason.stack))) say("failed");
    },
    { signal }
  );
  says.querySelector("button")?.addEventListener("click", () => window.location.reload(), { signal });
}

/**
 * Over the logo of the page nerve serves, once one of the app's first files cannot be had or does not run: which of the
 * two it is, and a retry. Without it the logo would beat for ever, as only the app's own code says anything else.
 */
export function Unstarted() {
  return (
    <>
      <div id={ID} hidden role="alert" className="absolute inset-0 bg-canvas p-6">
        <div className="mx-auto flex h-full max-w-xl flex-col justify-center gap-6">
          {Object.entries(TEXTS).map(([why, texts]) => (
            <div key={why} data-why={why} hidden className="space-y-6">
              {texts.map(({ lang, title, description }) => (
                <div key={lang} lang={lang} className="flex flex-col gap-2.5">
                  <h1 className="text-18 font-semibold text-primary">{title}</h1>
                  <p className="text-14 font-medium text-secondary">{description}</p>
                </div>
              ))}
            </div>
          ))}
          <div>
            <Button variant="primary" size="lg">
              {RETRY.map(({ lang, text }, index) => (
                <Fragment key={lang}>
                  {index > 0 && " / "}
                  <span lang={lang}>{text}</span>
                </Fragment>
              ))}
            </Button>
          </div>
        </div>
      </div>
      <script
        // the build may write the function otherwise for the server than for the browser, which does not run it again
        suppressHydrationWarning
        dangerouslySetInnerHTML={{
          __html: `(${watchStart.toString()})(${JSON.stringify(ID)}, ${JSON.stringify(STALE_ASSET_ERROR_SIGNATURES)})`,
        }}
      />
    </>
  );
}
