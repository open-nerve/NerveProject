/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { Component, Fragment, useEffect } from "react";
import type { ErrorInfo, ReactNode } from "react";
import { WarningTriangleOutline } from "@makeplane/propel/icons";
import { useTranslation } from "@nerve/i18n";
import { Button } from "@nerve/propel/button";
import { cn } from "@nerve/utils";

type Props = {
  children: ReactNode;
  /** A new one after a crash tries the children again, as the retry does; until one, it changes nothing. */
  resetKey?: string;
  /** Told true once what stands in for crashed children shows, false once it no longer does. */
  onCrash?: (crashed: boolean) => void;
  /** Closes the region, a dialog, which what stands in for crashed children then offers. */
  onClose?: () => void;
  /** Of what stands in for crashed children. */
  className?: string;
};

type State = {
  hasError: boolean;
  retryKey: number;
};

/**
 * Takes the room the region had: all of a frame it is alone in, and what is left beside the page, a line above it or a
 * column at its side, where the region has none of its own (flex-1, of no basis).
 */
function ErrorFallback({
  onRetry,
  onCrash,
  onClose,
  className,
}: Pick<Props, "onCrash" | "onClose" | "className"> & { onRetry: () => void }) {
  const { t } = useTranslation();
  useEffect(() => {
    onCrash?.(true);
    return () => onCrash?.(false);
  }, [onCrash]);

  return (
    <div
      role="alert"
      className={cn(
        "flex h-full w-full flex-1 flex-wrap content-center items-center justify-center gap-3 p-1 text-center",
        className
      )}
    >
      <WarningTriangleOutline className="size-5 text-tertiary" />
      <p className="text-14 text-secondary">{t("something_went_wrong")}</p>
      <Button variant="secondary" size="sm" onClick={onRetry}>
        {t("common.retry")}
      </Button>
      {onClose && (
        <Button variant="secondary" size="sm" onClick={onClose}>
          {t("close")}
        </Button>
      )}
    </div>
  );
}

/**
 * Keeps a render crash to the region it wraps (a page's body, a sidebar, a peek, a dialog, an issue layout): the region
 * says so, with a retry, and what is around it goes on, what was typed there included.
 */
export class ErrorBoundary extends Component<Props, State> {
  override state: State = { hasError: false, retryKey: 0 };

  static getDerivedStateFromError(): Partial<State> {
    return { hasError: true };
  }

  override componentDidCatch(error: Error, info: ErrorInfo) {
    // eslint-disable-next-line no-console
    console.error("A region of the page crashed", error, info);
  }

  override componentDidUpdate(previous: Props) {
    if (this.state.hasError && previous.resetKey !== this.props.resetKey) this.retry();
  }

  retry = () => {
    this.setState((prev) => ({ hasError: false, retryKey: prev.retryKey + 1 }));
  };

  override render() {
    if (this.state.hasError) {
      const { onCrash, onClose, className } = this.props;
      return <ErrorFallback onRetry={this.retry} onCrash={onCrash} onClose={onClose} className={className} />;
    }
    return <Fragment key={this.state.retryKey}>{this.props.children}</Fragment>;
  }
}
