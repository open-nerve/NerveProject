/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useEffect, useRef } from "react";
import { EmojiPicker, type SkinTone } from "frimousse";
import { useTranslation } from "@nerve/i18n";
import { cn } from "../../utils";

/**
 * Where the picker reads its data (frimousse's emojibaseUrl): nerve serves emojibase-data's emoji and messages
 * itself, which the web app's build writes at this path (web/apps/web/emojibase.ts), the version pinned (M3 design
 * 7.7). frimousse's default is a CDN, which the page's Content-Security-Policy blocks and which would learn who uses it.
 */
export const EMOJIBASE_URL = "/assets/emojibase/15.3.2";

/** What the groups of that data are called: each by its name in the data, which is English. */
export const EMOJI_GROUPS: Record<string, string> = {
  "Smileys & emotion": "emoji_icon_picker.groups.smileys",
  "People & body": "emoji_icon_picker.groups.people",
  "Animals & nature": "emoji_icon_picker.groups.nature",
  "Food & drink": "emoji_icon_picker.groups.food",
  "Travel & places": "emoji_icon_picker.groups.travel",
  Activities: "emoji_icon_picker.groups.activities",
  Objects: "emoji_icon_picker.groups.objects",
  Symbols: "emoji_icon_picker.groups.symbols",
  Flags: "emoji_icon_picker.groups.flags",
};

// frimousse's own SkinToneSelector names the tones as that data does, in English.
export const SKIN_TONES: Record<Exclude<SkinTone, "none">, string> = {
  light: "emoji_icon_picker.skin_tones.light",
  "medium-light": "emoji_icon_picker.skin_tones.medium_light",
  medium: "emoji_icon_picker.skin_tones.medium",
  "medium-dark": "emoji_icon_picker.skin_tones.medium_dark",
  dark: "emoji_icon_picker.skin_tones.dark",
};

type EmojiRootProps = {
  onChange: (value: string) => void;
  searchDisabled?: boolean;
};

export function EmojiRoot(props: EmojiRootProps) {
  const { onChange, searchDisabled = false } = props;
  const { t, language } = useTranslation();
  const searchWrapperRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const focusInput = () => {
      const searchWrapper = searchWrapperRef.current;
      if (searchWrapper) {
        const inputElement = searchWrapper.querySelector("input");
        if (inputElement) {
          inputElement.removeAttribute("disabled");
          inputElement.focus();
        }
      }
    };
    focusInput();
  }, []);

  return (
    <EmojiPicker.Root
      data-slot="emoji-picker"
      className="isolate flex h-full w-full flex-col rounded-md border-none p-2"
      emojibaseUrl={EMOJIBASE_URL}
      locale={language === "zh-CN" ? "zh" : "en"}
      onEmojiSelect={(val) => onChange(val.emoji)}
    >
      <div className="sticky top-0 z-10 flex items-center justify-between gap-2 bg-surface-1 px-1.5 py-2 [&>[data-slot='emoji-picker-search-wrapper']]:flex-grow [&>[data-slot='emoji-picker-search-wrapper']]:p-0">
        <div ref={searchWrapperRef} data-slot="emoji-picker-search-wrapper" className="p-2">
          <EmojiPicker.Search
            aria-label={t("emoji_icon_picker.search_emoji")}
            placeholder={t("common.search.label")}
            disabled={searchDisabled}
            className="block h-full w-full flex-grow-0 rounded-md border-[0.5px] border-subtle bg-transparent p-0 px-3 py-2 text-16 placeholder-(--text-color-placeholder) focus:border-accent-strong focus:outline-none"
          />
        </div>
        <EmojiPicker.SkinTone>
          {({ skinTone, setSkinTone, skinToneVariations }) => {
            const at = skinToneVariations.findIndex((variation) => variation.skinTone === skinTone);
            const next = skinToneVariations[(at + 1) % skinToneVariations.length].skinTone;
            return (
              <button
                type="button"
                data-slot="emoji-picker-skin-tone-selector"
                aria-label={
                  next === "none"
                    ? t("emoji_icon_picker.skin_tone")
                    : t("emoji_icon_picker.skin_tone_to", { tone: t(SKIN_TONES[next]) })
                }
                aria-live="polite"
                className="hover:bg-accent mx-2 mb-1.5 size-8 flex-shrink-0 rounded-md bg-surface-1 text-16"
                onClick={() => setSkinTone(next)}
              >
                {skinToneVariations[at].emoji}
              </button>
            );
          }}
        </EmojiPicker.SkinTone>
      </div>
      <EmojiPicker.Viewport data-slot="emoji-picker-content" className={cn("relative flex-1 outline-none")}>
        <EmojiPicker.List
          data-slot="emoji-picker-list"
          className={cn("pb-2 select-none")}
          components={{
            CategoryHeader: ({ category, ...rest }) => {
              // frimousse also draws one that is not of the data, hidden, to measure it
              const key = EMOJI_GROUPS[category.label];
              return (
                <div
                  data-slot="emoji-picker-list-category-header"
                  className="bg-surface-1 px-3 pb-1.5 text-11 font-medium text-tertiary"
                  {...rest}
                >
                  {key ? t(key) : category.label}
                </div>
              );
            },
            Row: ({ children, ...rest }) => (
              <div data-slot="emoji-picker-list-row" className="scroll-my-1.5 px-1.5" {...rest}>
                {children}
              </div>
            ),
            Emoji: ({ emoji, ...rest }) => (
              <button
                type="button"
                aria-label={emoji?.label ?? emoji?.emoji}
                data-slot="emoji-picker-list-emoji"
                className="data-active:bg-accent flex size-8 items-center justify-center rounded-md text-16"
                {...rest}
              >
                {emoji.emoji}
              </button>
            ),
          }}
        />
      </EmojiPicker.Viewport>
    </EmojiPicker.Root>
  );
}
