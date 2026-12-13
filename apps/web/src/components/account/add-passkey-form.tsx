"use client";

import { useRouter } from "next/navigation";
import { type FormEvent, useState } from "react";
import { Button } from "@/components/ui/button";
import { FormError } from "@/components/form-error";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { FingerprintIcon, PlusIcon } from "lucide-react";
import { Spinner } from "@/components/ui/spinner";
import { authClient } from "@/lib/auth-client";
import { errorCodeOf } from "@/lib/auth-error";

/** Better Auth adds a passkey only on a session younger than its freshAge, so an old session is told how to get a fresh one. */
export function addPasskeyError(error: { code?: string | undefined; message?: string | undefined }): string {
  if (errorCodeOf(error) === "SESSION_NOT_FRESH") return "Your sign-in is more than a day old. Sign out and sign in again to add a passkey.";
  return error.message ?? "The passkey was not added.";
}

export function AddPasskeyForm() {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function add(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const name = String(new FormData(form).get("name") ?? "").trim();
    setPending(true);
    setError(null);
    const result = await authClient.passkey.addPasskey(name ? { name } : undefined);
    setPending(false);
    if (result?.error) return setError(addPasskeyError(result.error));
    form.reset();
    router.refresh();
  }

  return (
    <form onSubmit={add} className="flex flex-col gap-1.5 border-t p-3">
      <div className="flex flex-col gap-2 sm:flex-row">
        <InputGroup>
          <InputGroupAddon>
            <FingerprintIcon />
          </InputGroupAddon>
          <InputGroupInput aria-label="Passkey name (optional)" aria-describedby="passkey-name-help" name="name" autoComplete="off" placeholder="Name it, like Work laptop" aria-invalid={error ? true : undefined} />
        </InputGroup>
        <Button type="submit" variant="outline" disabled={pending} className="shrink-0 transition-[scale,background-color,box-shadow] duration-150 ease-out active:scale-[0.97]">
          {pending ? <Spinner /> : <PlusIcon />}
          Add passkey
        </Button>
      </div>
      {error ? <FormError className="px-0.5 text-xs">{error}</FormError> : <p id="passkey-name-help" className="px-0.5 text-muted-foreground text-xs">Your browser or password manager stores it. The name is optional.</p>}
    </form>
  );
}
