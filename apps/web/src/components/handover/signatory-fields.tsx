"use client";

/** Who signs for the company. Prefilled with the defaults from Settings. */

import { useEffect, useRef } from "react";
import { useQuery } from "@tanstack/react-query";
import UserPicker from "@/components/shared/user-picker";
import { fetchHandoverSignatories, handoverKeys } from "@/lib/handover";
import type { HandoverParty } from "@/types/admin";

export interface Signatories {
  handedOverBy: string;
  acknowledgedBy: string;
}

export const NO_SIGNATORIES: Signatories = { handedOverBy: "", acknowledgedBy: "" };

interface SignatoryFieldsProps {
  value: Signatories;
  onChange: (value: Signatories) => void;
  /** Fill in the defaults. Off when editing: the saved choice stands. */
  prefill: boolean;
  /** On a return the company's signatory is the one who receives. */
  isReturn?: boolean;
  invalid?: boolean;
  current?: { handedOverBy: HandoverParty | null; acknowledgedBy: HandoverParty | null };
}

export default function SignatoryFields({
  value,
  onChange,
  prefill,
  isReturn = false,
  invalid,
  current,
}: SignatoryFieldsProps) {
  const { data: defaults } = useQuery({
    queryKey: handoverKeys.signatories,
    queryFn: fetchHandoverSignatories,
    enabled: prefill,
  });

  const filled = useRef(false);
  useEffect(() => {
    if (!prefill || !defaults || filled.current) return;
    filled.current = true;
    // A choice made while the defaults were loading wins.
    onChange({
      handedOverBy: value.handedOverBy || (defaults.handedOverBy?.id ?? ""),
      acknowledgedBy: value.acknowledgedBy || (defaults.acknowledgedBy?.id ?? ""),
    });
  }, [prefill, defaults, value, onChange]);

  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <div className="min-w-0">
        <label htmlFor="handed-over-by" className="mb-1 block text-sm font-medium">
          {isReturn ? "Yang Menerima" : "Yang Menyerahkan"}
          <span className="ml-0.5 text-red-500">*</span>
        </label>
        <UserPicker
          id="handed-over-by"
          value={value.handedOverBy}
          onValueChange={(handedOverBy) => onChange({ ...value, handedOverBy })}
          current={current?.handedOverBy}
          invalid={invalid && !value.handedOverBy}
          data-tour="handover-handed-over-by"
        />
        <p className="mt-1 text-xs text-muted-foreground">Signs for the company.</p>
      </div>
      <div className="min-w-0">
        <label htmlFor="acknowledged-by" className="mb-1 block text-sm font-medium">
          Mengetahui
        </label>
        <UserPicker
          id="acknowledged-by"
          value={value.acknowledgedBy}
          onValueChange={(acknowledgedBy) => onChange({ ...value, acknowledgedBy })}
          current={current?.acknowledgedBy}
          noneLabel="Leave open, to fill in by hand"
        />
      </div>
    </div>
  );
}
