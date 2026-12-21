import { ScrollArea as BaseScrollArea } from "@base-ui/react/scroll-area";
import * as React from "react";

import {
  ScrollArea as ScrollAreaElement,
  ScrollAreaCorner,
  ScrollAreaScrollbar,
  type ScrollAreaScrollbarSize,
  type ScrollAreaScrollbarVisibility,
  ScrollAreaThumb,
  ScrollAreaViewport,
} from "../../elements/scroll-area";

export type {
  ScrollAreaScrollbarSize,
  ScrollAreaScrollbarVisibility,
} from "../../elements/scroll-area";

// propel's scroll container, built on Base UI ScrollArea. Unlike a re-skinned native
// scrollbar it paints a real DOM thumb, so it renders consistently across browsers
// (including Firefox and touch), insets the thumb from the edge, and reveals only on
// interaction. The thumb uses propel's `--scrollbar-thumb*` tokens: shown while the
// area is hovered or scrolling, darker on thumb hover, darkest while dragging, over a
// transparent track (specs + in-product example). It fills its parent, so constrain the
// parent's height (or width) to make the content scroll. Reveal/width are driven by the
// `visibility` and `size` props threaded to each `ScrollAreaScrollbar`. Base UI Root props
// (minus className/style/render) forward onto the root for ids, aria, overflow thresholds, etc.
//
// Base UI's optional `ScrollArea.Content` wrapper is intentionally omitted: Figma has no
// Content part, Content is unstyled in typical use, and children sit directly in the Viewport
// (composers who need Content can graft Base UI themselves).

/** Which axes scroll. Drives which scrollbars (and the corner) are rendered. */
export type ScrollAreaOrientation = "vertical" | "horizontal" | "both";

export type ScrollAreaProps = Omit<
  BaseScrollArea.Root.Props,
  "className" | "style" | "render" | "children"
> & {
  /**
   * Which axes scroll (required, no silent default). `vertical`/`horizontal` render a single
   * scrollbar; `both` renders both plus the corner. Render only the axes the content can actually
   * overflow so an unused scrollbar never reserves space or reveals.
   */
  orientation: ScrollAreaOrientation;
  /**
   * When the scrollbar is shown. `auto` hides it at rest and reveals it on hover/scroll (fades when
   * idle). `always` keeps it permanently visible.
   *
   * @default "auto"
   */
  visibility?: ScrollAreaScrollbarVisibility;
  /**
   * Scrollbar gutter size (Figma Scrollbar set). Stable full gutter; pad matches native
   * `scrollbar-*`: `sm` — 12 px / 4 → 4 px thumb; `md` — 14 / 4 → 6; `lg` — 16 / 4 → 8.
   *
   * @default "sm"
   */
  size?: ScrollAreaScrollbarSize;
  /** The scrollable content (rendered inside the viewport). */
  children: React.ReactNode;
};

/**
 * A scroll container with propel's overlay scrollbar, built on Base UI `ScrollArea`. Use it to wrap
 * any overflowing content (menus, panels, long lists). Place it as a child of a height-constrained
 * flex column: it grows to fill the column and its viewport scrolls when the content overflows.
 */
export function ScrollArea({
  orientation,
  visibility = "auto",
  size = "sm",
  children,
  ...props
}: ScrollAreaProps) {
  const showVertical = orientation !== "horizontal";
  const showHorizontal = orientation !== "vertical";
  return (
    // Sizing is a flex chain, not a percentage-height chain (which does not resolve
    // through flex). The Root is a flex item that also lays its viewport out as a flex
    // column; the Viewport is a `flex-1` child whose `overflow: scroll` (set by Base UI)
    // gives it an automatic min-height of 0, so it bounds to the column and scrolls. The
    // scrollbars are positioned absolutely by Base UI, so they never take flex space. The
    // Base UI behavior parts graft onto the styled `elements` parts via `render`.
    <BaseScrollArea.Root {...props} render={<ScrollAreaElement />}>
      <BaseScrollArea.Viewport render={<ScrollAreaViewport />}>{children}</BaseScrollArea.Viewport>
      {showVertical ? (
        <BaseScrollArea.Scrollbar
          orientation="vertical"
          render={<ScrollAreaScrollbar visibility={visibility} size={size} />}
        >
          <BaseScrollArea.Thumb render={<ScrollAreaThumb />} />
        </BaseScrollArea.Scrollbar>
      ) : null}
      {showHorizontal ? (
        <BaseScrollArea.Scrollbar
          orientation="horizontal"
          render={<ScrollAreaScrollbar visibility={visibility} size={size} />}
        >
          <BaseScrollArea.Thumb render={<ScrollAreaThumb />} />
        </BaseScrollArea.Scrollbar>
      ) : null}
      {orientation === "both" ? <BaseScrollArea.Corner render={<ScrollAreaCorner />} /> : null}
    </BaseScrollArea.Root>
  );
}
