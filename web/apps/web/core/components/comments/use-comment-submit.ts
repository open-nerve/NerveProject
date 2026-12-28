/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { useRef, useState, type RefObject } from "react";
import type { EditorRefApi } from "@nerve/editor";
import { isCommentEmpty } from "@nerve/utils";
import type { useEditorAssets } from "@/hooks/editor/use-editor-assets";
import { hasUnfinishedImage, verifyEditorImages } from "@/hooks/editor/verify-images";
import { useFormRefusal } from "@/hooks/use-form-refusal";
import { SessionChangedError } from "@/lib/auth/token-manager";
import { followInSession } from "@/lib/in-session";
import type { ContentView } from "@/store/asset/content-view";
import type { useCommentInput } from "./use-comment-input";

type SubmitInput = {
  /** usePermissionScope's: whether the form is the user's to send, and still is after each wait. */
  capture: () => () => boolean;
  input: ReturnType<typeof useCommentInput>;
  view: ContentView | undefined;
  images: ReturnType<typeof useEditorAssets>;
  editorRef: RefObject<EditorRefApi | null>;
  /** Takes off what is said under the words. */
  clear: () => void;
};

/**
 * Sends what the form of a comment holds, a new one's or an edit's, one at a time: not one of which nobody knows yet
 * whether nerve has it (unknown), nor an empty one, nor before its images are read and found (imageFailure). What is
 * sent is the input's from then on (useCommentInput), which goes on without this form.
 */
export function useCommentSubmit({ capture, input, view, images, editorRef, clear }: SubmitInput) {
  /** The comment on its way to nerve. */
  const sending = useRef<object>(undefined);
  const [isSubmitting, setSubmitting] = useState(false);
  const [imageFailure, setImageFailure] = useState(false);
  const refusal = useFormRefusal(["comment_html"]);

  /** Whether an image of the words is still to get its file: one put in, or any that was given one which is not there. */
  const lacksFile = (html: string) => hasUnfinishedImage(html, input.value.baseHTML) || !!images?.lacks();
  /** Whether the form may send now, whatever it holds. */
  const isOpen = () => capture()() && !sending.current && !input.value.unknown;
  /**
   * Sends the comment of html by request, which calls made once nerve has it: with the words the input ends with, and
   * what the form does then, if it is there still. The form is free for the next one from that moment: it is not kept
   * waiting for the details to be read again after it.
   */
  const submit = async (
    html: string,
    request: (made: (words: string, then: () => void) => void) => Promise<unknown>
  ): Promise<void> => {
    const current = capture();
    if (!isOpen() || isCommentEmpty(html) || !editorRef.current || lacksFile(html)) return;
    const turn = {};
    sending.current = turn;
    setSubmitting(true);
    const free = () => {
      if (sending.current !== turn) return;
      sending.current = undefined;
      if (current()) setSubmitting(false);
    };
    setImageFailure(false);
    clear();
    let verified = false;
    try {
      await verifyEditorImages(images, html);
      verified = current() && !!view?.current && view.canWrite("description");
    } catch (error) {
      if (current() && !(error instanceof SessionChangedError)) setImageFailure(true);
    }
    if (!verified) return free();
    await followInSession(
      () =>
        input.send((confirm) =>
          request((words, then) => {
            confirm(words);
            free();
            if (current() && view?.current) then();
          })
        ),
      {
        failed: (error) => {
          // of the words, it is said under them already, as the input holds it (useCommentFieldError)
          if (current() && !(error instanceof SessionChangedError)) refusal(error, () => undefined);
        },
      }
    );
    free();
  };
  return { isSubmitting, imageFailure, isUnfinished: lacksFile(input.value.html), lacksFile, isOpen, submit };
}
