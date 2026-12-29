/**
 * Pickers are buttons, which the browser does not validate. This invisible
 * input sits under a required picker so that submitting the form without a
 * value is blocked, with the browser's own message pointing at the picker.
 */
export function RequiredGuard({ value }: { value: string }) {
  return (
    <input
      required
      value={value}
      onChange={() => undefined}
      tabIndex={-1}
      aria-hidden
      className="pointer-events-none absolute bottom-0 left-1/2 h-px w-px opacity-0"
    />
  );
}
