export default function StatusLoading() {
  return (
    <main aria-busy="true" aria-live="polite" className="mx-auto w-full max-w-2xl px-6 py-16">
      <span className="sr-only">Vérification de l’état du service…</span>
      <div className="h-4 w-32 animate-pulse rounded bg-muted" />
      <div className="mt-3 h-9 w-72 max-w-full animate-pulse rounded bg-muted" />
      <div className="mt-4 h-4 w-full max-w-xl animate-pulse rounded bg-muted" />
      <div className="mt-8 h-28 w-full animate-pulse rounded-2xl border border-border/60 bg-card" />
    </main>
  );
}
