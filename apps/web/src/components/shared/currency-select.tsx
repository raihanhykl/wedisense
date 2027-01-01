import { SelectField, type SelectFieldProps } from "@/components/ui/select-field";
import { SUPPORTED_CURRENCIES } from "@/lib/currencies";

// Options come from the registry in lib/currencies so the dropdown and the
// money formatter never drift.
const OPTIONS = SUPPORTED_CURRENCIES.map((c) => ({ value: c.code, label: c.label }));

export default function CurrencySelect(props: Omit<SelectFieldProps, "options">) {
  return <SelectField {...props} options={OPTIONS} />;
}
