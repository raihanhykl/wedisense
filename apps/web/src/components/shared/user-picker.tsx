"use client";

/** Choose one employee, searchable by name or employee ID. */

import { useMemo } from "react";
import { SelectField, type SelectFieldProps } from "@/components/ui/select-field";
import { useUsers } from "@/hooks/use-reference-data";

interface UserPickerProps extends Omit<SelectFieldProps, "options"> {
  /** Label of the "nobody" choice. Leave out when a person is required. */
  noneLabel?: string;
  /**
   * The person already saved on the record. The list holds active employees
   * only, so without this a resigned holder would look like "nothing chosen".
   */
  current?: { id: string; name: string; employeeId?: string | null } | null;
  excludeIds?: readonly string[];
}

export default function UserPicker({
  noneLabel,
  current,
  excludeIds,
  placeholder,
  ...props
}: UserPickerProps) {
  const { data: users, isLoading, isError } = useUsers();

  const options = useMemo(() => {
    const people = (users ?? [])
      .filter((u) => !excludeIds?.includes(u.id))
      .map((u) => ({ value: u.id, label: u.name, hint: u.employeeId }));
    if (current && !people.some((p) => p.value === current.id)) {
      people.unshift({
        value: current.id,
        label: current.name,
        hint: current.employeeId ?? "",
      });
    }
    return noneLabel === undefined
      ? people
      : [{ value: "", label: noneLabel, hint: "" }, ...people];
  }, [users, current, excludeIds, noneLabel]);

  return (
    <SelectField
      {...props}
      options={options}
      placeholder={
        isLoading
          ? "Loading employees…"
          : isError
            ? "Could not load employees"
            : (placeholder ?? "Choose an employee")
      }
    />
  );
}
