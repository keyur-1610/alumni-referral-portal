import { FieldError } from "@/components/form-message";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";

type Common = { name: string; label: string; error?: string; hint?: string };

/** aria-describedby for a field's hint and error. */
function describedBy(name: string, hint?: string, error?: string): string | undefined {
  const ids = [error ? `${name}-error` : null, hint ? `${name}-hint` : null].filter(Boolean);
  return ids.length ? ids.join(" ") : undefined;
}

function Wrapper({ name, label, error, hint, children }: Common & { children: React.ReactNode }) {
  return (
    <div className="space-y-2">
      <Label htmlFor={name}>{label}</Label>
      {children}
      {hint ? (
        <p id={`${name}-hint`} className="text-muted-foreground text-sm">
          {hint}
        </p>
      ) : null}
      <FieldError id={`${name}-error`} message={error} />
    </div>
  );
}

export function TextField({
  name,
  label,
  error,
  hint,
  ...props
}: Common & Omit<React.ComponentProps<typeof Input>, "name" | "id">) {
  return (
    <Wrapper name={name} label={label} error={error} hint={hint}>
      <Input
        id={name}
        name={name}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy(name, hint, error)}
        {...props}
      />
    </Wrapper>
  );
}

export function TextAreaField({
  name,
  label,
  error,
  hint,
  ...props
}: Common & Omit<React.ComponentProps<typeof Textarea>, "name" | "id">) {
  return (
    <Wrapper name={name} label={label} error={error} hint={hint}>
      <Textarea
        id={name}
        name={name}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy(name, hint, error)}
        {...props}
      />
    </Wrapper>
  );
}

export function SelectField({
  name,
  label,
  error,
  hint,
  options,
  placeholder,
  ...props
}: Common & { options: readonly string[]; placeholder: string } & Omit<
    React.ComponentProps<typeof NativeSelect>,
    "name" | "id"
  >) {
  return (
    <Wrapper name={name} label={label} error={error} hint={hint}>
      <NativeSelect
        id={name}
        name={name}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy(name, hint, error)}
        {...props}
      >
        <option value="">{placeholder}</option>
        {options.map((option) => (
          <option key={option} value={option}>
            {option}
          </option>
        ))}
      </NativeSelect>
    </Wrapper>
  );
}
