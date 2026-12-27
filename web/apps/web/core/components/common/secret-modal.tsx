/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { Fragment, useState, type ReactNode } from "react";
import type { EModalPosition, EModalWidth } from "@nerve/ui";
import { ModalCore } from "@nerve/ui";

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
 * the last one's goes as the dialog closes, and one opened again before that has gone starts anew all the same. Its
 * content closes it, so that neither Escape nor the backdrop takes away a secret not copied yet. Closed, it gives the
 * focus back to what opened it.
 */
export function SecretModal({ isOpen, onClose, position, width, children }: Props) {
  const [opening, setOpening] = useState({ isOpen, count: 0 });
  if (opening.isOpen !== isOpen) setOpening({ isOpen, count: opening.count + (isOpen ? 1 : 0) });
  return (
    <ModalCore isOpen={isOpen} dismiss={onClose} position={position} width={width}>
      <Fragment key={opening.count}>{children}</Fragment>
    </ModalCore>
  );
}
