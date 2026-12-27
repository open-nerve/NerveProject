/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { Fragment, useEffect, useState, type ReactNode } from "react";
import type { EModalPosition, EModalWidth } from "@nerve/ui";
import { ModalCore } from "@nerve/ui";

/** How long a closed dialog may take to go, in ms: a little over what it fades out in (ModalCore). */
const GOING = 350;

type Props = {
  isOpen: boolean;
  onClose: () => void;
  position: EModalPosition;
  width: EModalWidth;
  /** What one opening holds, the secret above all (useSecretOnce). */
  children: ReactNode;
};

/**
 * A dialog that shows a secret nerve answers once. Its page keeps it mounted, and each opening has content of its own:
 * the last one's goes as the dialog has faded out, or a moment after it closed (GOING) if that has not ended by then,
 * as in a tab behind another; and one opened again before that starts anew all the same. Its content closes it, so
 * that neither Escape nor the backdrop takes away a secret not copied yet. Closed, it gives the focus back to what
 * opened it.
 */
export function SecretModal({ isOpen, onClose, position, width, children }: Props) {
  const [opening, setOpening] = useState({ isOpen, count: 0, gone: false });
  if (opening.isOpen !== isOpen) setOpening({ isOpen, count: opening.count + (isOpen ? 1 : 0), gone: false });
  useEffect(() => {
    if (isOpen) return;
    const timer = setTimeout(() => setOpening((closed) => ({ ...closed, gone: true })), GOING);
    return () => clearTimeout(timer);
  }, [isOpen]);
  return (
    <ModalCore isOpen={isOpen} dismiss={onClose} position={position} width={width}>
      {!opening.gone && <Fragment key={opening.count}>{children}</Fragment>}
    </ModalCore>
  );
}
