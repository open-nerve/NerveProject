/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import type { ReactNode, MutableRefObject } from "react";
import React, { useState, useRef, useEffect } from "react";
import { cn } from "@nerve/utils";
import { runIdleTask } from "@/lib/idle-task";

type Props = {
  defaultHeight?: string;
  verticalOffset?: number;
  horizontalOffset?: number;
  root?: MutableRefObject<HTMLElement | null>;
  /** What is shown in sight; or what is shown either way, told whether it is in sight, of which some stays drawn. */
  children: ReactNode | ((isInSight: boolean) => ReactNode);
  // @types/react 19 removed the global JSX namespace; it now lives under React.
  as?: keyof React.JSX.IntrinsicElements;
  classNames?: string;
  placeholderChildren?: ReactNode;
  defaultValue?: boolean;
  shouldRecordHeights?: boolean;
  useIdleTime?: boolean;
};

function RenderIfVisible(props: Props) {
  const {
    defaultHeight = "300px",
    root,
    verticalOffset = 50,
    horizontalOffset = 0,
    as = "div",
    children,
    classNames = "",
    shouldRecordHeights = true,
    //placeholder children
    placeholderChildren = null, //placeholder children
    defaultValue = false,
    useIdleTime = false,
  } = props;
  const [shouldVisible, setShouldVisible] = useState<boolean>(defaultValue);
  const placeholderHeight = useRef<string>(defaultHeight);
  const intersectionRef = useRef<HTMLElement | null>(null);
  const visibilityIdleTaskRef = useRef<ReturnType<typeof runIdleTask> | null>(null);
  const heightIdleTaskRef = useRef<ReturnType<typeof runIdleTask> | null>(null);

  // Set visibility with intersection observer
  useEffect(() => {
    const target = intersectionRef.current;
    if (!target) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (useIdleTime) {
          visibilityIdleTaskRef.current?.cancel();
          visibilityIdleTaskRef.current = runIdleTask(() =>
            setShouldVisible(entries[entries.length - 1].isIntersecting)
          );
        } else {
          setShouldVisible(entries[entries.length - 1].isIntersecting);
        }
      },
      {
        root: root?.current,
        rootMargin: `${verticalOffset}% ${horizontalOffset}% ${verticalOffset}% ${horizontalOffset}%`,
      }
    );
    observer.observe(target);
    return () => {
      visibilityIdleTaskRef.current?.cancel();
      visibilityIdleTaskRef.current = null;
      observer.unobserve(target);
    };
  }, [intersectionRef, root, verticalOffset, horizontalOffset, useIdleTime]);

  //Set height after render
  useEffect(() => {
    if (intersectionRef.current && shouldVisible && shouldRecordHeights) {
      heightIdleTaskRef.current?.cancel();
      heightIdleTaskRef.current = runIdleTask(() => {
        if (intersectionRef.current) placeholderHeight.current = `${intersectionRef.current.offsetHeight}px`;
      });
    }
    return () => {
      heightIdleTaskRef.current?.cancel();
      heightIdleTaskRef.current = null;
    };
  }, [shouldVisible, intersectionRef, shouldRecordHeights]);

  const staysDrawn = typeof children === "function";
  const child = staysDrawn ? children(shouldVisible) : shouldVisible ? <>{children}</> : placeholderChildren;
  const style = shouldVisible || !shouldRecordHeights ? {} : { height: placeholderHeight.current, width: "100%" };
  const className = shouldVisible || staysDrawn || placeholderChildren ? classNames : cn(classNames, "bg-layer-1");

  return React.createElement(as, { ref: intersectionRef, style, className }, child);
}

export default RenderIfVisible;
