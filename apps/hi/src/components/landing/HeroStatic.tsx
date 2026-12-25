import React from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { t } from '@lingui/core/macro';
import { ArrowUpRight } from 'lucide-react';

interface HeroStaticProps {
  config: Record<string, string>;
  locale: string;
  feedHref: string;
  studioHref: string;
}

/**
 * 🖼️ Aperçu serveur de la scène d'accueil (sans JavaScript client).
 *
 * Il reprend le plateau éditeur/lecteur au repos et les deux actions
 * principales. La démonstration animée (scroll morph) est chargée à part,
 * uniquement à la demande, pour ne pas embarquer framer-motion au premier
 * chargement.
 */
export const HeroStatic = ({ config, locale, feedHref, studioHref }: HeroStaticProps) => {
  const editorTitle =
    config[`hero_editor_title_${locale}`] ||
    config['hero_editor_title'] ||
    t`L'architecture du silence`;
  const editorBody =
    config[`hero_editor_body_${locale}`] ||
    config['hero_editor_body'] ||
    t`Il y a dans le vide une forme d'intelligence que nos écrans ont oubliée. Écrire, c'est d'abord creuser — ôter le superflu jusqu'à ce que la phrase respire d'elle-même, sans soutien artificiel.`;

  return (
    <section className="relative isolate flex min-h-[92svh] flex-col items-center justify-center overflow-hidden bg-background px-4 py-20">
      {/* Fond Sahara + voiles : décoratif */}
      <div className="absolute inset-0" aria-hidden="true">
        <Image
          src="/sahara-4-3.jpeg"
          alt=""
          fill
          preload
          sizes="100vw"
          className="object-cover object-[50%_70%]"
        />
        <div className="absolute inset-0 bg-[#F97316]/20 mix-blend-multiply" />
        <div className="absolute inset-0 bg-gradient-to-t from-scrim/40 via-transparent to-background/10" />
      </div>

      <div className="relative z-raised flex w-full max-w-5xl flex-col items-center">
        {/* Plateau au repos : aperçu purement décoratif */}
        <div
          className="w-full rounded-[2.25rem] bg-[#EE4B2B] p-2.5 shadow-2xl md:rounded-[3rem] md:p-3"
          aria-hidden="true"
          data-decorative-preview
        >
          <div className="grid gap-2.5 md:grid-cols-[1.9fr_1fr] md:gap-3">
            {/* Carte Éditeur */}
            <div className="flex min-h-[300px] flex-col overflow-hidden rounded-[1.6rem] bg-paper shadow-xl md:min-h-[380px] md:rounded-[1.8rem]">
              <div className="flex items-center justify-between border-b border-border px-6 py-4">
                <span className="inline-flex items-center gap-2 type-size-micro text-muted-foreground">
                  <span className="size-1.5 rounded-full bg-success" />
                  {t`Brouillon · Auto-sauvegardé`}
                </span>
                <span className="inline-flex items-center gap-1 rounded-md bg-[#EE4B2B] px-3 py-1.5 type-size-micro font-semibold text-on-media">
                  {t`Publier`}
                  <ArrowUpRight className="size-3" />
                </span>
              </div>
              <div className="flex flex-1 flex-col gap-4 px-6 py-7 md:px-10 md:py-9">
                <div className="inline-flex self-start items-center gap-px rounded-md bg-foreground px-1 py-1 text-background shadow-lg">
                  {['B', 'I', 'H1', '→'].map((label) => (
                    <span key={label} className="type-size-micro font-medium px-2 py-0.5">
                      {label}
                    </span>
                  ))}
                </div>
                <p className="text-2xl font-bold leading-tight tracking-tight text-foreground md:text-4xl">
                  {editorTitle}
                </p>
                <p className="line-clamp-5 max-w-xl text-xs leading-relaxed text-muted-foreground md:text-sm">
                  {editorBody}
                </p>
              </div>
            </div>

            {/* Carte Lecteur */}
            <div className="hidden min-h-[380px] flex-col overflow-hidden rounded-[1.8rem] bg-paper shadow-xl md:flex">
              <div className="border-b border-border px-5 pb-3 pt-4">
                <p className="type-size-micro font-semibold uppercase tracking-widest text-[#EE4B2B]">
                  {t`qoefi — Lecture`}
                </p>
              </div>
              <div className="flex flex-1 flex-col gap-3 px-5 py-4">
                <p className="type-size-micro font-semibold uppercase tracking-widest text-[#EE4B2B]">
                  {t`Clara Lambert · Essai · 8 min`}
                </p>
                <h3 className="text-base font-bold leading-snug text-foreground">
                  {t`Le silence comme infrastructure`}
                </h3>
                <p className="type-size-micro leading-relaxed text-muted-foreground">
                  {t`Il y a des architectures invisibles. Non pas des bâtiments, mais des espaces mentaux — des structures que l'on construit délibérément pour penser mieux.`}
                </p>
                <blockquote className="border-l-[1.5px] border-[#EE4B2B] pl-2.5">
                  <p className="type-size-micro italic leading-relaxed text-muted-foreground">
                    {t`« On ne pense vraiment que dans les intervalles. »`}
                  </p>
                </blockquote>
                <p className="type-size-micro leading-relaxed text-muted-foreground">
                  {t`Le silence est l'une d'entre elles. Non pas l'absence de son, mais l'absence de sollicitations qui se déguisent en urgences.`}
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* Actions réelles, accessibles */}
        <div className="mt-8 flex flex-col items-center gap-3 text-center">
          <p className="type-size-micro font-semibold uppercase tracking-[0.3em] text-foreground/80">
            {t`L'infrastructure de l'esprit`}
          </p>
          <div className="flex flex-col items-center gap-3 sm:flex-row">
            <Link
              href={feedHref}
              className="inline-flex items-center gap-2 rounded-xl bg-brand-vivid px-7 py-3.5 text-sm font-semibold text-brand-vivid-foreground shadow-lg transition-colors hover:bg-brand-vivid/90"
            >
              {t`Commencer à lire`}
              <ArrowUpRight className="size-4" aria-hidden />
            </Link>
            <Link
              href={studioHref}
              className="inline-flex items-center gap-2 rounded-xl border border-foreground/20 bg-card/85 px-7 py-3.5 text-sm font-medium text-foreground backdrop-blur transition-colors hover:bg-card"
            >
              {t`Créer mon média`}
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
};
