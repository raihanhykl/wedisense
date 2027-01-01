"use client";

/**
 * App-styled replacements for the browser's `confirm()` and `prompt()`.
 *
 *   if (!(await confirmDialog({ title: "Delete this vendor?" }))) return;
 *   const reason = await promptDialog({ title: "Cancel form", label: "Reason", required: true });
 *
 * `ConfirmDialogHost` is mounted once in the root layout.
 */

import * as React from "react";
import { create } from "zustand";
import { cn } from "@/lib/utils";
import { Dialog, DialogContent, DialogTitle } from "./dialog";
import { Input, Textarea } from "./input";

interface ConfirmOptions {
  title: string;
  description?: React.ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  /** Red button, for deleting and other steps that cannot be undone. */
  destructive?: boolean;
}

interface PromptOptions extends ConfirmOptions {
  label: string;
  initialValue?: string;
  placeholder?: string;
  required?: boolean;
  multiline?: boolean;
  maxLength?: number;
}

type Request =
  | { kind: "confirm"; options: ConfirmOptions; resolve: (ok: boolean) => void }
  | { kind: "prompt"; options: PromptOptions; resolve: (text: string | null) => void };

const useRequests = create<{ queue: Request[] }>(() => ({ queue: [] }));

function ask(request: Request) {
  useRequests.setState((s) => ({ queue: [...s.queue, request] }));
}

export function confirmDialog(options: ConfirmOptions): Promise<boolean> {
  return new Promise((resolve) => ask({ kind: "confirm", options, resolve }));
}

/** The trimmed text, or null when the user backs out. */
export function promptDialog(options: PromptOptions): Promise<string | null> {
  return new Promise((resolve) => ask({ kind: "prompt", options, resolve }));
}

export function ConfirmDialogHost() {
  const request = useRequests((s) => s.queue[0]);
  if (!request) return null;
  return <RequestDialog key={useRequests.getState().queue.length} request={request} />;
}

function RequestDialog({ request }: { request: Request }) {
  const { options } = request;
  const prompt = request.kind === "prompt" ? request.options : null;
  const [text, setText] = React.useState(prompt?.initialValue ?? "");
  const inputId = React.useId();
  const blocked = Boolean(prompt?.required) && text.trim() === "";

  const close = (ok: boolean) => {
    useRequests.setState((s) => ({ queue: s.queue.filter((r) => r !== request) }));
    if (request.kind === "confirm") request.resolve(ok);
    else request.resolve(ok ? text.trim() : null);
  };

  return (
    <Dialog open onOpenChange={(open) => !open && close(false)}>
      <DialogContent role="alertdialog" className="z-[60]">
        <form
          className="p-5"
          onSubmit={(e) => {
            e.preventDefault();
            if (!blocked) close(true);
          }}
        >
          <DialogTitle>{options.title}</DialogTitle>
          {options.description && (
            <div className="mt-2 text-sm text-muted-foreground">{options.description}</div>
          )}
          {prompt && (
            <div className="mt-4">
              <label htmlFor={inputId} className="mb-1 block text-sm font-medium">
                {prompt.label}
                {prompt.required && <span className="ml-0.5 text-red-500">*</span>}
              </label>
              {prompt.multiline ? (
                <Textarea
                  id={inputId}
                  autoFocus
                  rows={3}
                  value={text}
                  placeholder={prompt.placeholder}
                  maxLength={prompt.maxLength}
                  onChange={(e) => setText(e.target.value)}
                />
              ) : (
                <Input
                  id={inputId}
                  autoFocus
                  value={text}
                  placeholder={prompt.placeholder}
                  maxLength={prompt.maxLength}
                  onChange={(e) => setText(e.target.value)}
                />
              )}
            </div>
          )}
          <div className="mt-5 flex justify-end gap-2">
            <button
              type="button"
              autoFocus={!prompt && options.destructive}
              onClick={() => close(false)}
              className="rounded-md border px-4 py-2 text-sm font-medium hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {options.cancelLabel ?? "Cancel"}
            </button>
            <button
              type="submit"
              autoFocus={!prompt && !options.destructive}
              disabled={blocked}
              className={cn(
                "rounded-md px-4 py-2 text-sm font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 disabled:opacity-50",
                options.destructive
                  ? "bg-destructive text-destructive-foreground hover:bg-destructive/90"
                  : "bg-primary text-primary-foreground hover:bg-primary/90",
              )}
            >
              {options.confirmLabel ?? "Continue"}
            </button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
