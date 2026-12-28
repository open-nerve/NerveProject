/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import * as React from "react";
import { useTranslation } from "@nerve/i18n";
import { AnimatedCounter } from "../animated-counter";
import { ReactionOutline } from "@makeplane/propel/icons";
import { Tooltip } from "../tooltip";
import { cn } from "@nerve/utils";
import { IconButton } from "../icon-button";

export interface EmojiReactionType {
  emoji: string;
  count: number;
  reacted?: boolean;
  users?: string[];
  /**
   * A change of it is on its way, and it takes no other: its button says so by aria-disabled, never the native
   * disabled, which would take the focus from it.
   */
  busy?: boolean;
}

interface EmojiReactionProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  emoji: string;
  count: number;
  reacted?: boolean;
  users?: string[];
  busy?: boolean;
  onReactionClick?: (emoji: string) => void;
  className?: string;
  showCount?: boolean;
  maxDisplayUsers?: number;
}

interface EmojiReactionGroupProps extends React.HTMLAttributes<HTMLDivElement> {
  reactions: EmojiReactionType[];
  onReactionClick?: (emoji: string) => void;
  onAddReaction?: () => void;
  className?: string;
  showAddButton?: boolean;
  /** The name of the button that adds a reaction, in the page's language. */
  addReactionLabel: string;
  maxDisplayUsers?: number;
}

interface EmojiReactionButtonProps extends Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, "aria-label"> {
  onAddReaction?: () => void;
  className?: string;
  /** The button's name, in the page's language, which its tooltip shows too. */
  "aria-label": string;
}

const EmojiReaction = React.forwardRef(function EmojiReaction(
  {
    emoji,
    count,
    reacted = false,
    users = [],
    busy = false,
    onReactionClick,
    className,
    showCount = true,
    maxDisplayUsers = 5,
    ...props
  }: EmojiReactionProps,
  ref: React.ForwardedRef<HTMLButtonElement>
) {
  const { t } = useTranslation();
  const handleClick = () => {
    onReactionClick?.(emoji);
  };

  const tooltipContent = React.useMemo(() => {
    if (!users.length) return null;

    const displayUsers = users.slice(0, maxDisplayUsers);
    const remainingCount = users.length - displayUsers.length;

    return (
      <div className="text-11">
        <div className="mb-1 font-medium">{emoji}</div>
        <div>
          {remainingCount > 0
            ? t("common.names_and_more", { names: displayUsers.join(", "), count: remainingCount })
            : displayUsers.join(", ")}
        </div>
      </div>
    );
  }, [emoji, users, maxDisplayUsers, t]);

  const button = (
    <button
      ref={ref}
      onClick={handleClick}
      aria-pressed={reacted}
      aria-busy={busy}
      aria-disabled={busy || undefined}
      className={cn(
        "inline-flex items-center gap-0.5 rounded-full border px-1.5 text-11 transition-all duration-200",
        reacted
          ? "border-accent-strong bg-accent-primary/10 text-accent-primary"
          : "border-subtle bg-surface-1 text-tertiary hover:border-strong hover:bg-surface-2",
        busy && "cursor-progress",
        className
      )}
      {...props}
    >
      <span className="leading-unset text-14">{emoji}</span>
      {showCount && count > 0 && <AnimatedCounter count={count} size="sm" className="text-11 leading-normal" />}
    </button>
  );

  if (tooltipContent && users.length > 0) {
    return <Tooltip tooltipContent={tooltipContent}>{button}</Tooltip>;
  }

  return button;
});

const EmojiReactionButton = React.forwardRef(function EmojiReactionButton(
  { onAddReaction, className, ...props }: EmojiReactionButtonProps,
  ref: React.ForwardedRef<HTMLButtonElement>
) {
  return (
    <Tooltip tooltipContent={props["aria-label"]}>
      <IconButton
        ref={ref}
        icon={ReactionOutline}
        variant="ghost"
        size="sm"
        onClick={onAddReaction}
        className={className}
        {...props}
      />
    </Tooltip>
  );
});

const EmojiReactionGroup = React.forwardRef(function EmojiReactionGroup(
  {
    reactions,
    onReactionClick,
    onAddReaction,
    className,
    showAddButton = true,
    addReactionLabel,
    maxDisplayUsers = 5,
    ...props
  }: EmojiReactionGroupProps,
  ref: React.ForwardedRef<HTMLDivElement>
) {
  return (
    <div ref={ref} className={cn("flex flex-wrap items-center gap-2", className)} {...props}>
      {reactions.map((reaction) => (
        <EmojiReaction
          key={reaction.emoji}
          emoji={reaction.emoji}
          count={reaction.count}
          reacted={reaction.reacted}
          users={reaction.users}
          busy={reaction.busy}
          maxDisplayUsers={maxDisplayUsers}
          onReactionClick={onReactionClick}
        />
      ))}
      {showAddButton && <EmojiReactionButton onAddReaction={onAddReaction} aria-label={addReactionLabel} />}
    </div>
  );
});

EmojiReaction.displayName = "EmojiReaction";
EmojiReactionButton.displayName = "EmojiReactionButton";
EmojiReactionGroup.displayName = "EmojiReactionGroup";

export { EmojiReactionGroup };
