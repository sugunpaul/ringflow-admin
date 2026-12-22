"use client";

import type { MouseEvent } from "react";
import { SubmitButton } from "@/components/ui/submit-button";
import type { ButtonProps } from "@/components/ui/button";

/** Submit button that asks for confirmation before a destructive action. */
export function ConfirmSubmit({ message, ...props }: ButtonProps & { message: string; pendingLabel?: string }) {
  return (
    <SubmitButton
      {...props}
      onClick={(e: MouseEvent<HTMLButtonElement>) => {
        if (!window.confirm(message)) e.preventDefault();
      }}
    />
  );
}
