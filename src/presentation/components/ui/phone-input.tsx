import { formatPhoneBr } from "@/domain/value-objects/phone";
import { Input, type InputProps } from "./input";

export function PhoneInput({ onValueChange, ...props }: InputProps & {
  onValueChange: (value: string) => void;
}) {
  return <Input {...props} type="tel" inputMode="numeric" autoComplete="tel" maxLength={15}
    onChange={(event) => onValueChange(formatPhoneBr(event.target.value))}
    onPaste={(event) => {
      event.preventDefault();
      const field = event.currentTarget;
      const start = field.selectionStart ?? field.value.length;
      const end = field.selectionEnd ?? start;
      onValueChange(formatPhoneBr(field.value.slice(0, start) + event.clipboardData.getData("text") + field.value.slice(end)));
    }}
  />;
}
