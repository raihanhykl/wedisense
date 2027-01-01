"use client";

import { useState } from "react";
import { BadgeCheck, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { confirmDialog } from "@/components/ui/confirm-dialog";
import { usePermission } from "@/hooks/use-permission";
import { getApiErrorMessage } from "@/lib/error";
import { issueLetters } from "@/lib/handover";
import type { HandoverFormDetail, HandoverFormListItem } from "@/types/admin";

const MAX_LETTERS = 100;

/** Makes the drafts among `forms` final. Shows nothing when there are none. */
export default function IssueLettersButton({
  forms,
  onIssued,
}: {
  forms: Array<Pick<HandoverFormListItem, "id" | "formNumber" | "status">>;
  onIssued: (issued: HandoverFormDetail[]) => void;
}) {
  const canUpdate = usePermission("handover-forms:update");
  const [busy, setBusy] = useState(false);
  const drafts = forms.filter((f) => f.status === "DRAFT");
  const [first] = drafts;
  if (!canUpdate || !first) return null;

  const what = drafts.length === 1 ? `letter ${first.formNumber}` : `${drafts.length} letters`;
  const issue = async () => {
    const ok = await confirmDialog({
      title: `Issue ${what}?`,
      description:
        "The content is locked and can no longer be edited. Assets waiting for it can be moved again.",
      confirmLabel: "Issue",
    });
    if (!ok) return;
    setBusy(true);
    try {
      const issued = await issueLetters(drafts.map((f) => f.id));
      toast.success(drafts.length === 1 ? "Letter issued" : `${drafts.length} letters issued`);
      onIssued(issued);
    } catch (err) {
      toast.error(getApiErrorMessage(err, "Failed to issue the letters"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <button
      type="button"
      onClick={() => void issue()}
      disabled={busy || drafts.length > MAX_LETTERS}
      data-tour="handover-issue"
      className="inline-flex items-center gap-1.5 rounded-md bg-green-700 px-3 py-2 text-sm font-medium text-white hover:bg-green-800 disabled:opacity-50"
    >
      {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <BadgeCheck className="h-4 w-4" />}
      {forms.length === 1 ? "Issue" : `Issue ${drafts.length} draft${drafts.length === 1 ? "" : "s"}`}
    </button>
  );
}
