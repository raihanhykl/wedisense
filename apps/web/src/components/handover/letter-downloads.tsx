"use client";

import { useState } from "react";
import { FileArchive, Loader2, Printer } from "lucide-react";
import { toast } from "sonner";
import { getApiErrorMessage } from "@/lib/error";
import { downloadLetters } from "@/lib/handover";
import type { HandoverFormListItem } from "@/types/admin";

const MAX_LETTERS = 100;

/** Download several letters: one PDF to print, or one PDF per employee. */
export default function LetterDownloads({
  forms,
  onDownloaded,
}: {
  forms: HandoverFormListItem[];
  onDownloaded: () => void;
}) {
  const [busy, setBusy] = useState<"pdf" | "zip" | null>(null);
  const tooMany = forms.length > MAX_LETTERS;

  const download = async (format: "pdf" | "zip") => {
    setBusy(format);
    try {
      await downloadLetters(forms, format);
      onDownloaded();
    } catch (err) {
      toast.error(getApiErrorMessage(err, "Failed to download the letters"));
    } finally {
      setBusy(null);
    }
  };

  const button =
    "inline-flex items-center gap-1.5 rounded-md px-3 py-2 text-sm font-medium disabled:opacity-50";
  return (
    <div className="flex flex-wrap items-center gap-2">
      <button
        type="button"
        disabled={busy !== null || tooMany || forms.length === 0}
        onClick={() => void download("pdf")}
        className={`${button} bg-primary text-primary-foreground hover:bg-primary/90`}
      >
        {busy === "pdf" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Printer className="h-4 w-4" />}
        One PDF to print
      </button>
      <button
        type="button"
        disabled={busy !== null || tooMany || forms.length === 0}
        onClick={() => void download("zip")}
        className={`${button} border bg-background hover:bg-accent`}
      >
        {busy === "zip" ? (
          <Loader2 className="h-4 w-4 animate-spin" />
        ) : (
          <FileArchive className="h-4 w-4" />
        )}
        ZIP, one PDF per employee
      </button>
      {tooMany && (
        <span className="text-xs text-destructive">Choose at most {MAX_LETTERS} letters.</span>
      )}
    </div>
  );
}
