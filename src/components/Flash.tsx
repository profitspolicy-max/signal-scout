// Reads ?ok= / ?error= from searchParams (server component friendly).
export function Flash({ ok, error }: { ok?: string; error?: string }) {
  if (!ok && !error) return null;
  return (
    <div
      className={`mb-4 rounded-md border px-3 py-2 text-sm ${
        error
          ? "border-red-800 bg-red-950 text-red-200"
          : "border-emerald-800 bg-emerald-950 text-emerald-200"
      }`}
      role="status"
    >
      {error ?? ok}
    </div>
  );
}

export function firstParam(v: string | string[] | undefined): string | undefined {
  return Array.isArray(v) ? v[0] : v;
}
