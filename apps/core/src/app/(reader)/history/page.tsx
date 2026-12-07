import { createClient } from '@qoe/supabase/server';
import { goFetch } from '@qoe/sdk/actions/utils/go-client';
import { BookOpen, TrendingUp } from 'lucide-react';
import Link from 'next/link';
import { SafeImage } from '@qoe/ui';
import { getArticleUrl } from '@qoe/config/routes';
import { formatDate } from '@qoe/formatters';
import { plural, t } from '@lingui/core/macro';

// ── Contrat de l'historique de lecture (GET /v1/me/reading-history) ─────────
interface HistoryArticle {
  id: string;
  title: string;
  slug: string;
  imageUrl: string | null;
  readingTime: number;
  createdAt: string;
  publisher?: { name: string; slug?: string | null; subdomain?: string | null } | null;
}
interface HistorySession {
  id: string;
  source: string;
  status: string;
  scrollDepth: number;
  dwellSeconds: number;
  createdAt: string;
  article: HistoryArticle;
}

export default async function ReadingHistoryPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return (
      <div className="max-w-3xl mx-auto p-8 text-center">
        <p className="text-muted-foreground">{t`Connectez-vous pour voir votre historique.`}</p>
      </div>
    );
  }

  const DAYS = 14;
  // Go (backend-of-record, requis en Phase 3) : GET /v1/me/reading-history
  // (la dédup par articleId est déjà faite côté Go — filet conservé ici).
  // Un historique indisponible n'est pas une erreur de page : on affiche
  // l'état vide plutôt qu'un 500.
  const res = await goFetch<{ sessions: HistorySession[] }>(
    `/v1/me/reading-history?days=${DAYS}`
  ).catch(() => null);
  const sessions = Array.isArray(res?.sessions) ? res.sessions : [];
  const seen = new Set<string>();
  const unique = sessions.filter((s) => {
    if (seen.has(s.article.id)) return false;
    seen.add(s.article.id);
    return true;
  });

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 space-y-6">
      <div className="flex items-center justify-between pb-4 border-b border-border/40">
        <div>
          <h1 className="text-lg sm:text-xl font-bold tracking-tight text-foreground">
            {t`Historique de lecture`}
          </h1>
          <p className="text-xs text-muted-foreground mt-0.5">
            {t`Vos articles consultés au cours des 14 derniers jours.`}
          </p>
        </div>
        <span className="text-xs font-semibold text-muted-foreground">
          {plural(unique.length, { one: '# article', other: '# articles' })}
        </span>
      </div>

      {unique.length === 0 ? (
        <div className="text-center py-16 text-muted-foreground">
          <BookOpen className="w-8 h-8 mx-auto mb-3 opacity-60" />
          <p>{t`Aucune lecture ces 14 derniers jours.`}</p>
          <p className="text-sm">{t`Lisez un article pour qu’il apparaisse ici.`}</p>
        </div>
      ) : (
        <div className="grid gap-3 max-w-3xl">
          {unique.map((s) => (
            <Link
              key={s.id}
              href={getArticleUrl(s.article)}
              data-article-link
              data-article-slug={s.article.slug}
              data-article-title={s.article.title}
              data-article-owner={
                s.article.publisher?.slug || s.article.publisher?.subdomain || undefined
              }
              className="flex gap-4 p-4 rounded-xl border border-border/60 hover:bg-muted/30 transition-colors"
            >
              {s.article.imageUrl ? (
                <SafeImage
                  src={s.article.imageUrl}
                  alt=""
                  width={80}
                  height={56}
                  sizes="80px"
                  className="object-cover rounded-lg shrink-0"
                />
              ) : (
                <div className="w-20 h-14 bg-muted rounded-lg shrink-0" />
              )}
              <div className="min-w-0 flex-1">
                <h3 className="font-semibold text-sm line-clamp-1">{s.article.title}</h3>
                <p className="text-xs text-muted-foreground">
                  {s.article.publisher?.name} • {s.article.readingTime} min •{' '}
                  {formatDate(new Date(s.createdAt))}
                </p>
                <div className="flex gap-2 mt-1">
                  <span className="type-size-micro px-1.5 py-0.5 rounded bg-primary/10 text-primary">
                    {s.source}
                  </span>
                  <span className="type-size-micro px-1.5 py-0.5 rounded bg-muted text-muted-foreground">
                    {s.status}
                  </span>
                  <span className="type-size-micro text-muted-foreground flex items-center gap-1">
                    <TrendingUp className="w-3 h-3" /> {s.scrollDepth}% • {s.dwellSeconds}s
                  </span>
                </div>
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
