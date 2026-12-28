/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import * as React from "react";
import { Toast as BaseToast } from "@base-ui-components/react/toast";
import { CloseOutline, InfoOutline, TickOutline, WarningTriangleOutline } from "@makeplane/propel/icons";
// spinner
import { CircularBarSpinner } from "../spinners/circular-bar-spinner";
import { cn } from "@nerve/utils";

export enum TOAST_TYPE {
  SUCCESS = "success",
  ERROR = "error",
  INFO = "info",
  WARNING = "warning",
  LOADING = "loading",
  LOADING_TOAST = "loading-toast",
}

type SetToastProps =
  | {
      type: TOAST_TYPE.LOADING;
      title: string;
    }
  | {
      type: Exclude<TOAST_TYPE, TOAST_TYPE.LOADING>;
      title: string;
      message?: string;
      actionItems?: React.ReactNode;
    };

/** A promise toast's message from the promise's result; undefined: the toast has none. */
type PromiseToastCallback<ToastData> = (data: ToastData) => string | undefined;
type ActionItemsPromiseToastCallback<ToastData> = (data: ToastData) => React.ReactNode;

type PromiseToastData<ToastData> = {
  title: string;
  message?: PromiseToastCallback<ToastData>;
  actionItems?: ActionItemsPromiseToastCallback<ToastData>;
};

type PromiseToastOptions<ToastData> = {
  loading: string;
  success: PromiseToastData<ToastData>;
  error: PromiseToastData<ToastData>;
};

type ToastProps = {
  theme: "light" | "dark" | "system";
  /** The name of the toasts' region, in the user's language. */
  label: string;
  /** The close button's name, in the user's language. */
  closeLabel: string;
};

const toastManager = BaseToast.createToastManager();

export function Toast(props: ToastProps) {
  return (
    <BaseToast.Provider toastManager={toastManager}>
      <BaseToast.Portal>
        <BaseToast.Viewport data-theme={props.theme} aria-label={props.label}>
          <ToastList closeLabel={props.closeLabel} />
        </BaseToast.Viewport>
      </BaseToast.Portal>
    </BaseToast.Provider>
  );
}

const TOAST_DATA = {
  [TOAST_TYPE.SUCCESS]: {
    icon: <TickOutline width={12} height={12} className="text-on-color" />,
    iconBgClassName: "bg-success-primary",
    backgroundColorClassName: "!bg-surface-1",
    borderColorClassName: "border-subtle",
  },
  [TOAST_TYPE.ERROR]: {
    icon: <CloseOutline width={12} height={12} className="text-on-color" />,
    iconBgClassName: "bg-danger-primary",
    backgroundColorClassName: "bg-surface-1",
    borderColorClassName: "border-subtle",
  },
  [TOAST_TYPE.WARNING]: {
    icon: <WarningTriangleOutline width={12} height={12} className="text-on-color" />,
    iconBgClassName: "bg-warning-primary",
    backgroundColorClassName: "bg-surface-1",
    borderColorClassName: "border-subtle",
  },
  [TOAST_TYPE.INFO]: {
    icon: <InfoOutline width={12} height={12} className="text-on-color" />,
    iconBgClassName: "bg-accent-primary",
    backgroundColorClassName: "bg-surface-1",
    borderColorClassName: "border-subtle",
  },
  [TOAST_TYPE.LOADING]: {
    icon: <CircularBarSpinner className="text-on-color" />,
    iconBgClassName: "bg-layer-2",
    backgroundColorClassName: "bg-surface-1",
    borderColorClassName: "border-subtle",
  },
  [TOAST_TYPE.LOADING_TOAST]: {
    icon: <CircularBarSpinner className="text-on-color" />,
    iconBgClassName: "bg-layer-2",
    backgroundColorClassName: "bg-surface-1",
    borderColorClassName: "border-subtle",
  },
};

function ToastList({ closeLabel }: Pick<ToastProps, "closeLabel">) {
  const { toasts } = BaseToast.useToastManager();
  return toasts.map((toast) => <ToastRender key={toast.id} id={toast.id} toast={toast} closeLabel={closeLabel} />);
}

function ToastRender({
  id,
  toast,
  closeLabel,
}: {
  id: React.Key;
  toast: BaseToast.Root.ToastObject;
  closeLabel: string;
}) {
  const toastData = toast.data as SetToastProps;
  const type = toastData.type as TOAST_TYPE;
  const data = TOAST_DATA[type];

  return (
    <BaseToast.Root
      toast={toast}
      key={id}
      className={cn(
        // Base layout and positioning
        "group flex w-[350px] items-center rounded-lg border shadow-raised-200",
        // A toast belongs to the viewport. Its entry/exit transform must not extend the document's scroll area.
        "fixed right-3 bottom-3 z-[calc(1000-var(--toast-index))] [--inwards:-1]",
        // Over an open dialog, whose buttons are in its corners, the foot's to be pressed again as a save fails, it comes
        // from the middle of the top; the ones before it lie behind it further in, from either edge.
        "in-data-dialog-open:top-3 in-data-dialog-open:right-[calc(50%-175px)] in-data-dialog-open:bottom-auto in-data-dialog-open:[--inwards:1]",
        "transition-[opacity,transform] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] select-none",

        // Default transform with stacking and scaling
        "[transform:translateX(var(--toast-swipe-movement-x))_translateY(calc(var(--toast-swipe-movement-y)+calc(min(var(--toast-index),10)*var(--inwards)*10px)))_scale(calc(max(0,1-(var(--toast-index)*0.1))))]",

        // Pseudo-element for gap spacing
        "after:absolute after:bottom-full after:left-0 after:h-[calc(var(--gap)+1px)] after:w-full after:content-['']",
        "in-data-dialog-open:after:top-full in-data-dialog-open:after:bottom-auto",

        // State-based opacity
        "data-[ending-style]:opacity-0 data-[limited]:opacity-0",

        // Starting animation
        "data-[starting-style]:[transform:translateY(calc(var(--inwards)*-150%))]",

        // Expanded state transform
        "data-[expanded]:[transform:translateX(var(--toast-swipe-movement-x))_translateY(calc(var(--toast-offset-y)*var(--inwards)+calc(var(--toast-index)*var(--gap)*var(--inwards))+var(--toast-swipe-movement-y)))]",

        // Swipe direction endings - consolidated
        "data-[ending-style]:data-[swipe-direction=down]:[transform:translateY(calc(var(--toast-swipe-movement-y)+150%))]",
        "data-[ending-style]:data-[swipe-direction=up]:[transform:translateY(calc(var(--toast-swipe-movement-y)-150%))]",
        "data-[ending-style]:data-[swipe-direction=left]:[transform:translateX(calc(var(--toast-swipe-movement-x)-150%))_translateY(var(--offset-y))]",
        "data-[ending-style]:data-[swipe-direction=right]:[transform:translateX(calc(var(--toast-swipe-movement-x)+150%))_translateY(var(--offset-y))]",

        // Default ending transform for non-limited toasts
        "data-[ending-style]:[&:not([data-limited])]:[transform:translateY(calc(var(--inwards)*-150%))]",

        data.backgroundColorClassName,
        data.borderColorClassName
      )}
      style={{
        ["--gap" as string]: "1rem",
        ["--offset-y" as string]:
          "calc(var(--toast-offset-y) * var(--inwards) + (var(--toast-index) * var(--gap) * var(--inwards)) + var(--toast-swipe-movement-y))",
      }}
      onMouseDown={(e) => {
        e.stopPropagation();
        e.preventDefault();
      }}
    >
      <BaseToast.Close
        aria-label={closeLabel}
        className="absolute top-3 right-3 cursor-pointer text-icon-secondary hover:text-icon-tertiary"
      >
        <CloseOutline width={16} height={16} />
      </BaseToast.Close>
      <div className="flex w-full items-start gap-2 p-4">
        <div className="py-1">
          {data.icon && (
            <div
              className={cn("flex size-4 flex-shrink-0 items-center justify-center rounded-full", data.iconBgClassName)}
            >
              {data.icon}
            </div>
          )}
        </div>
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <BaseToast.Title className="text-h6-medium text-primary">{toastData.title}</BaseToast.Title>
          {toastData.type !== TOAST_TYPE.LOADING && toastData.message && (
            <BaseToast.Description className="text-body-xs-regular text-tertiary">
              {toastData.message}
            </BaseToast.Description>
          )}
          {toastData.type !== TOAST_TYPE.LOADING && toastData.actionItems && (
            <div className="flex items-center gap-2">{toastData.actionItems}</div>
          )}
        </div>
      </div>
    </BaseToast.Root>
  );
}

/** What the toasts shown say, each once, and since when. */
const said = new Map<string, { id: string; since: number }>();
/** What is said again within it is one thing said by several, such as each request that nerve is too busy for. */
const AT_ONCE_MS = 1_000;

/**
 * Shows a toast, and gives its id. It goes by itself after a while, but for one that says that something is going on
 * (TOAST_TYPE.LOADING): that one stays until the caller, who knows when it ends, takes it away (dismissToast). One that
 * says what another still says takes its place, or, at once after it, leaves it there: Base UI loses the close of a
 * toast that has only just come, which would then stay for good.
 */
export const setToast = (props: SetToastProps) => {
  let toastId: string | undefined;
  if (props.type !== TOAST_TYPE.LOADING) {
    const { type, title, message, actionItems } = props;
    const says = actionItems ? undefined : JSON.stringify([type, title, message]);
    const before = says && said.get(says);
    if (before) {
      if (Date.now() - before.since < AT_ONCE_MS) return before.id;
      toastManager.close(before.id);
    }
    toastId = toastManager.add({
      data: { type, title, message, actionItems },
      onClose: () => {
        if (says && said.get(says)?.id === toastId) said.delete(says);
      },
    });
    if (says) said.set(says, { id: toastId, since: Date.now() });
  } else {
    toastId = toastManager.add({
      // Base UI's own, which no timer closes
      type: "loading",
      data: {
        type: props.type,
        title: props.title,
      },
    });
  }
  return toastId;
};

/** Has a toast that says that something is going on say what is going on now, in its place. */
export const retitleToast = (toastId: string, title: string): void =>
  toastManager.update(toastId, { data: { type: TOAST_TYPE.LOADING, title } });

export const dismissToast = (toastId: string): void => toastManager.close(toastId);

export const setPromiseToast = <ToastData,>(
  promise: Promise<ToastData>,
  options: PromiseToastOptions<ToastData>
): void => {
  const toasted = toastManager.promise(promise, {
    loading: {
      data: {
        title: options.loading,
        type: TOAST_TYPE.LOADING,
        message: undefined,
        actionItems: undefined,
      },
    },
    success: (data) => ({
      data: {
        type: TOAST_TYPE.SUCCESS,
        title: options.success.title,
        message: options.success.message?.(data),
        actionItems: options.success.actionItems?.(data),
      },
    }),
    error: (data) => ({
      data: {
        type: TOAST_TYPE.ERROR,
        title: options.error.title,
        message: options.error.message?.(data),
        actionItems: options.error.actionItems?.(data),
      },
    }),
  });
  // the error toast is the handling of a rejection; the promise Base UI hands back rejects again, and no one holds it
  void toasted.catch(() => undefined);
};
