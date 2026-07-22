import { loginAction } from "@/app/actions";
import { Flash, firstParam } from "@/components/Flash";
import { SubmitButton } from "@/components/SubmitButton";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await searchParams;
  return (
    <div className="mx-auto mt-20 max-w-sm">
      <Flash error={firstParam(sp.error)} />
      <form action={loginAction} className="card space-y-3">
        <h1 className="text-lg font-bold">Signal Scout access</h1>
        <div>
          <label className="label" htmlFor="token">Access token</label>
          <input className="input" id="token" name="token" type="password" required autoComplete="off" />
        </div>
        <SubmitButton>Enter</SubmitButton>
      </form>
    </div>
  );
}
