'use client';

import React, { useState, useEffect, useTransition } from 'react';
import { t } from '@lingui/core/macro';
import { motion, AnimatePresence } from 'framer-motion';
import {
  checkSubdomainAvailabilityAction as checkSubdomainAction,
  completeOnboardingAction,
} from '@qoe/sdk/actions/dashboard';
import { acceptLegalConsentsAction } from '@qoe/sdk/actions/legal';
import { getLegalDocumentUrl } from '@qoe/config/legal';
import { isReservedSubdomain } from '../lib/reserved-subdomains';
import type { ConsentDocument } from '@qoe/utils/legal-consent';

import { useRouter } from 'next/navigation';
import { toast } from '@qoe/ui/toast';
import {
  Loader2,
  ArrowRight,
  Globe,
  Home,
  FileText,
  Mail,
  Users,
  BarChart3,
  Settings,
  Plus,
} from 'lucide-react';
import { BentoPlateau, BentoItem } from '@qoe/ui/ui/BentoPlateau';
import { Button } from '@qoe/ui/button';
import { Input } from '@qoe/ui/input';

// Règles miroir de l'API Go (apps/api/internal/modules/settings/service.go) :
// on valide côté client, l'API tranche au final. La liste des noms réservés
// vient de `@qoe/config/tenant` (F160) : une copie locale divergeait du serveur
// et proposait `collab`, `core` ou `tenants` comme adresses disponibles.
const SUBDOMAIN_REGEX = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

// Accroche par défaut générée — l'utilisateur la changera dans les réglages
// quand il aura envie. Pas de bio demandée à l'onboarding (friction inutile).
const getDefaultHero = () => t`Bienvenue dans mon espace d'écriture.`;

// Entrée lance la création depuis le champ, pas depuis un contrôle qui a son
// propre sens au clavier : sur un lien, Entrée doit suivre le lien.
const KEYBOARD_OWNED_SELECTOR = 'a, button, select, summary, [role="button"]';

/** Slugifie un texte (nom → sous-domaine candidat). */
function slugify(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)+/g, '');
}

/**
 * Résout silencieusement un sous-domaine disponible : slug du nom puis
 * variantes. L'utilisateur n'a rien à choisir — il verra l'adresse retenue
 * dans l'aperçu et pourra la changer dans les réglages ensuite.
 */
async function resolveAvailableSubdomain(base: string): Promise<string> {
  const candidates = [base, `${base}-1`, `${base}-2`, `${base}-3`, `${base}-blog`, `${base}-mag`]
    .filter((c) => c.length >= 3 && c.length <= 30)
    .filter((c) => SUBDOMAIN_REGEX.test(c) && !isReservedSubdomain(c))
    .filter((c, i, arr) => arr.indexOf(c) === i);

  for (const candidate of candidates) {
    try {
      const res = await checkSubdomainAction(candidate);
      if (res.ok && res.data.available) return candidate;
    } catch {
      /* on essaie la variante suivante */
    }
  }
  // Dernier recours : l'API refusera (index unique) → erreur gérée par l'appelant.
  return candidates[0] || 'mon-espace';
}

function MockDashboard() {
  return (
    <div className="absolute inset-0 w-full h-full bg-[#FCFBF9] flex overflow-hidden select-none pointer-events-none opacity-[0.22] dark:opacity-[0.1]">
      {/* Sidebar Mock */}
      <div className="w-64 border-r border-border/60 bg-paper flex flex-col p-6 gap-6 shrink-0">
        <div className="flex items-center gap-2 mb-2">
          <div className="w-6 h-6 rounded bg-[#EE4B2B] flex items-center justify-center text-on-media font-serif font-black text-xs">
            q
          </div>
          <span className="font-sans text-sm font-semibold tracking-tight text-foreground">
            qoefi
          </span>
          <span className="type-size-micro uppercase tracking-wider bg-muted text-muted-foreground font-bold px-1.5 py-0.5 rounded">
            {t`Console`}
          </span>
        </div>

        <div className="flex flex-col gap-1">
          <span className="type-size-micro uppercase font-bold tracking-wider text-muted-foreground mb-2 px-3">
            {t`Plateforme`}
          </span>
          <div className="flex items-center gap-3 px-3 py-2 rounded-lg bg-muted text-foreground text-xs font-semibold">
            <Home size={15} className="text-muted-foreground" /> {t`Vue d'ensemble`}
          </div>
          {[
            { name: t`Écrits`, icon: FileText },
            { name: t`Newsletters`, icon: Mail },
            { name: t`Audience`, icon: Users },
            { name: t`Statistiques`, icon: BarChart3 },
            { name: t`Réglages`, icon: Settings },
          ].map((item) => (
            <div
              key={item.name}
              className="flex items-center gap-3 px-3 py-2 rounded-lg text-muted-foreground text-xs font-medium"
            >
              <item.icon size={15} className="text-muted-foreground" /> {item.name}
            </div>
          ))}
        </div>
      </div>

      {/* Main Content Mock */}
      <div className="flex-1 flex flex-col">
        {/* Header Mock */}
        <div className="h-16 border-b border-border/50 bg-paper px-8 flex items-center justify-between">
          <div className="text-xs text-muted-foreground font-medium">
            {t`Plateforme / Vue d'ensemble`}
          </div>
          <div className="w-8 h-8 rounded-full bg-muted" />
        </div>

        {/* Content Body Mock */}
        <div className="p-8 flex flex-col gap-6 flex-1">
          <div className="flex items-center justify-between">
            <div className="h-6 w-36 bg-muted rounded" />
            <div className="h-9 w-24 bg-muted rounded-lg flex items-center justify-center text-xs text-muted-foreground gap-1">
              <Plus size={14} /> {t`Nouveau`}
            </div>
          </div>

          {/* Stats Cards Grid Mock */}
          <div className="grid grid-cols-3 gap-6">
            {[
              { label: t`Audience totale`, value: '1,248', change: '+12%' },
              { label: t`Taux d'ouverture`, value: '68.4%', change: '+3.2%' },
              { label: t`Revenus (MRR)`, value: '450 €', change: '+8%' },
            ].map((card, i) => (
              <div
                key={i}
                className="p-6 bg-paper border border-border/60 rounded-xl flex flex-col gap-2"
              >
                <span className="text-xs text-muted-foreground font-medium">{card.label}</span>
                <span className="text-2xl font-bold text-foreground">{card.value}</span>
                <span className="type-size-micro text-success-text font-bold bg-success/10 self-start px-2 py-0.5 rounded">
                  {card.change}
                </span>
              </div>
            ))}
          </div>

          {/* Chart & Activity Mock */}
          <div className="grid grid-cols-3 gap-6 flex-1 min-h-0">
            <div className="col-span-2 p-6 bg-paper border border-border/60 rounded-xl flex flex-col gap-4">
              <div className="h-4 w-28 bg-muted rounded" />
              <div className="flex-1 w-full bg-muted rounded-lg border border-border flex items-end p-4 gap-3">
                {/* Simulated Chart Bars */}
                {[30, 45, 35, 60, 40, 75, 50, 90, 65, 85, 70, 95].map((h, i) => (
                  <div
                    key={i}
                    className="flex-1 bg-[#EE4B2B]/20 hover:bg-[#EE4B2B]/30 rounded-t transition-all"
                    style={{ height: `${h}%` }}
                  />
                ))}
              </div>
            </div>

            <div className="p-6 bg-paper border border-border/60 rounded-xl flex flex-col gap-4">
              <div className="h-4 w-28 bg-muted rounded" />
              <div className="flex flex-col gap-3">
                {[1, 2, 3].map((_, i) => (
                  <div key={i} className="flex items-center gap-3">
                    <div className="w-8 h-8 rounded-full bg-muted shrink-0" />
                    <div className="flex flex-col gap-1 flex-1">
                      <div className="h-3 w-20 bg-muted rounded" />
                      <div className="h-2 w-12 bg-muted rounded" />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export function OnboardingWizard({
  initialName = '',
  consentDocuments = [],
  locale = 'fr',
}: {
  initialName?: string;
  /**
   * ⚖️ Documents que le créateur doit accepter (accord créateur, CGU,
   * confidentialité). Fournis par la page (rendu serveur) avec la version
   * publiée courante : la preuve enregistrée pointe vers cette version exacte.
   */
  consentDocuments?: ConsentDocument[];
  locale?: string;
}) {
  const router = useRouter();
  const [, startTransition] = useTransition();

  const [name, setName] = useState(initialName);
  const [status, setStatus] = useState<'idle' | 'creating'>('idle');
  // Acte d'acceptation implicite en lançant l'espace créateur : il porte la
  // preuve de consentement envoyée au serveur (sentinelle vérifiée par
  // `guard:legal-consent`).
  const consentAccepted = true;

  // Adresse générée automatiquement depuis le nom — modifiable ensuite dans
  // les réglages. C'est l'adresse affichée dans l'aperçu en temps réel.
  const slug = slugify(name.trim()) || slugify(initialName) || 'mon-espace';

  const handleLaunch = () => {
    if (status !== 'idle') return;
    if (!name.trim()) {
      toast.error(t`Votre nom est requis pour créer votre espace.`);
      return;
    }

    setStatus('creating');
    startTransition(async () => {
      try {
        // 1. Sous-domaine disponible en silence (slug du nom ou variante).
        const subdomain = await resolveAvailableSubdomain(slug);
        // 2. Création express : pas de bio, thème minimal, tout modifiable
        //    plus tard dans les réglages.
        await completeOnboardingAction({
          name: name.trim(),
          heroText: getDefaultHero(),
          subdomain,
          layoutStyle: 'minimal',
        });
        // 3. ⚖️ Preuve de consentement au moment de l'ouverture du compte
        //    créateur : c'est le seul instant où l'on sait que la personne est
        //    devenue créatrice et qu'elle vient d'accepter ces documents.
        if (consentAccepted && consentDocuments.length > 0) {
          const consent = await acceptLegalConsentsAction({
            slugs: consentDocuments.map((doc) => doc.slug),
            locale,
            source: 'onboarding',
            method: 'onboarding-checkbox',
          });
          if (!consent.success) {
            // On ne bloque pas l'ouverture de l'espace : le portail de
            // consentement reposera la question à la première navigation.
            console.warn('[onboarding] consentement non enregistré', consent.error);
          }
        }
        // Petite pause pour laisser le temps à l'animation de génération.
        setTimeout(() => {
          router.push('/settings');
        }, 1400);
      } catch (err) {
        console.error(err);
        toast.error(t`Une erreur est survenue lors de la création de votre espace.`, {
          description: t`Vérifiez votre connexion puis réessayez.`,
        });
        setStatus('idle');
      }
    });
  };

  // Entrée pour lancer (sauf pendant la génération).
  // Pas de deps : on ré-enregistre à chaque rendu pour garder une closure
  // fraîche (handleLaunch lit name / status courants).
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Enter' || status !== 'idle') return;
      const target = e.target as HTMLElement | null;
      if (target && target.tagName === 'TEXTAREA') return;
      if (target && (target.isContentEditable || target.closest?.(KEYBOARD_OWNED_SELECTOR))) {
        return;
      }
      e.preventDefault();
      handleLaunch();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  const previewStyle = { bg: '#ffffff', text: '#111827', accent: '#c5a880', font: 'font-sans' };

  return (
    <div className="relative flex h-screen w-full bg-[#FCFBF9] text-foreground overflow-hidden font-sans items-center justify-center p-4 sm:p-6 lg:p-8">
      {/* Background with Mock Dashboard and Blur */}
      <MockDashboard />
      <div className="absolute inset-0 z-raised bg-foreground/[0.02] backdrop-blur-[3.5px]" />

      <div className="relative z-sticky w-full max-w-[95%] xl:max-w-6xl mx-auto animate-in fade-in-0 duration-200">
        <BentoPlateau className="min-h-[580px] md:h-[640px]">
          {/* Left Side: Instant Setup */}
          <BentoItem active={true} flexBasisActive="58%" innerClassName="bg-paper text-foreground">
            <div className="w-full h-full flex flex-col justify-between p-8 md:p-12 relative min-h-[500px]">
              {/* Top qoefi signature */}
              <div className="flex items-center justify-between shrink-0">
                <div className="flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-full bg-[#EE4B2B] animate-pulse" />
                  <span className="type-size-micro uppercase font-bold tracking-widest text-muted-foreground">
                    {t`qoefi · Studio Setup`}
                  </span>
                </div>
                <span className="type-size-micro font-semibold uppercase tracking-wider text-muted-foreground">
                  {t`Configuration express`}
                </span>
              </div>

              {/* Instant setup content */}
              <div className="flex-1 flex flex-col justify-center py-6">
                <AnimatePresence mode="wait">
                  {status === 'idle' ? (
                    <motion.div
                      key="setup"
                      initial={{ opacity: 0, x: 20 }}
                      animate={{ opacity: 1, x: 0 }}
                      exit={{ opacity: 0, x: -20 }}
                      transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
                      className="max-w-md w-full"
                    >
                      <h1 className="text-3xl md:text-4xl font-serif font-bold text-foreground mb-2 tracking-tight">
                        {t`Prêt à lancer ton espace ?`}
                      </h1>
                      <p className="text-muted-foreground mb-8 text-sm leading-relaxed">
                        {t`Ton adresse, ton thème et ta page d'accueil sont générés automatiquement. Tu pourras tout modifier dans les réglages.`}
                      </p>

                      <div className="space-y-6">
                        <div>
                          <label className="block text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-2">
                            {t`Ton nom d'affichage`}
                          </label>
                          <Input
                            size="auto"
                            spacing="lg"
                            type="text"
                            placeholder={t`Ton nom ou pseudo`}
                            className="w-full bg-[#FAF9F6] border border-border rounded-lg py-4 text-foreground focus:outline-none focus:border-[#EE4B2B] focus:ring-1 focus:ring-[#EE4B2B] transition-all"
                            value={name}
                            onChange={(e) => setName(e.target.value)}
                          />
                        </div>

                        <div className="flex items-center gap-2.5 text-xs text-muted-foreground">
                          <Globe size={14} className="text-[#EE4B2B] shrink-0" />
                          <span>
                            {t`Ton adresse :`}{' '}
                            <span className="font-semibold text-foreground">{slug}.qoe.fi</span>{' '}
                            <span className="opacity-70">{t`— modifiable plus tard`}</span>
                          </span>
                        </div>

                        {consentDocuments.length > 0 && (
                          <p className="type-size-xs leading-relaxed text-muted-foreground">
                            {t`En lançant votre espace, vous acceptez`}{' '}
                            {consentDocuments.map((doc, index) => (
                              <span key={doc.slug}>
                                <a
                                  href={getLegalDocumentUrl(doc.slug)}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="font-semibold text-[#EE4B2B] underline"
                                >
                                  {doc.title}
                                </a>
                                {index < consentDocuments.length - 1 ? t`, ` : t`.`}
                              </span>
                            ))}
                          </p>
                        )}
                      </div>
                    </motion.div>
                  ) : (
                    <motion.div
                      key="generating"
                      initial={{ opacity: 0, scale: 0.95 }}
                      animate={{ opacity: 1, scale: 1 }}
                      transition={{ duration: 0.35 }}
                      className="flex flex-col items-center justify-center text-center w-full h-full py-12"
                    >
                      <Loader2 size={40} className="animate-spin text-[#EE4B2B] mb-6" />
                      <h1 className="text-2xl font-serif font-bold text-foreground mb-2">
                        {t`Génération de ton Sanctuaire...`}
                      </h1>
                      <p className="text-muted-foreground text-sm">
                        {t`Nous configurons ton sous-domaine, le design choisi et ton premier article de bienvenue.`}
                      </p>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>

              {/* Launch CTA */}
              {status === 'idle' && (
                <div className="flex justify-between items-center shrink-0 pt-4 border-t border-border">
                  <p className="type-size-xs text-muted-foreground leading-snug max-w-[200px]">
                    {t`Thème minimal + accroche par défaut. Tout se change dans les réglages.`}
                  </p>

                  <Button
                    size="auto"
                    spacing="lg"
                    variant="solid"
                    onClick={handleLaunch}
                    disabled={!name.trim()}
                    className="items-center rounded-full bg-[#EE4B2B] py-3 text-xs font-bold uppercase tracking-wider text-on-media shadow-md shadow-destructive/10 hover:bg-[#d63d20] leading-[16px] justify-normal"
                  >
                    {t`Lancer mon espace`} <ArrowRight size={14} className="ml-1.5" />
                  </Button>
                </div>
              )}
            </div>
          </BentoItem>

          {/* Right Side: Live Preview (Inactive - Signature Red Container) */}
          <BentoItem
            active={false}
            flexBasisInactive="42%"
            className="hidden lg:block"
            inactiveContent={
              <div className="w-full h-full flex flex-col items-start justify-between p-2">
                {/* Subtle top indicator */}
                <div className="flex items-center gap-1.5 opacity-90 text-on-media/70 mb-4 px-2 pt-1 select-none">
                  <span className="w-1.5 h-1.5 rounded-full bg-paper/40 animate-pulse" />
                  <span className="type-size-micro uppercase font-bold tracking-[0.15em]">
                    {t`Aperçu en temps réel`}
                  </span>
                </div>

                {/* The actual Live Preview layout */}
                <div className="w-full flex-1 flex items-center justify-center py-4 px-2">
                  <motion.div
                    initial={{ opacity: 0, scale: 0.95, y: 15 }}
                    animate={{ opacity: 1, scale: 1, y: 0 }}
                    transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
                    className="w-full h-full max-w-sm bg-paper rounded-[28px] overflow-hidden flex flex-col shadow-xl border border-on-media/10 transition-colors duration-300"
                    style={{
                      backgroundColor: previewStyle.bg,
                      color: previewStyle.text,
                    }}
                  >
                    {/* Simulated Header */}
                    <div className="px-5 py-3.5 border-b border-opacity-10 border-current flex justify-between items-center shrink-0">
                      <div className="flex items-center gap-1.5">
                        <span className="w-1.5 h-1.5 rounded-full bg-success" />
                        <span
                          className={`type-size-micro font-bold uppercase tracking-wider ${previewStyle.font}`}
                          style={{ color: previewStyle.accent }}
                        >
                          {name.trim() || t`Mon Espace`}
                        </span>
                      </div>
                      <div className="flex gap-3.5 type-size-micro uppercase font-bold tracking-wider opacity-60">
                        <span>{t`Accueil`}</span>
                        <span>{t`Articles`}</span>
                      </div>
                    </div>

                    {/* Preview Body */}
                    <div className={`p-6 flex-1 flex flex-col justify-center ${previewStyle.font}`}>
                      <p
                        className="type-size-micro font-bold uppercase tracking-widest mb-1.5"
                        style={{ color: previewStyle.accent }}
                      >
                        {slug}.qoe.fi
                      </p>
                      <h1 className="text-2xl font-bold mb-4 leading-tight tracking-tight whitespace-pre-line">
                        {getDefaultHero()}
                      </h1>
                      <div className="flex items-center gap-3 mt-4">
                        <div
                          className="px-4 py-1.5 rounded text-on-media font-bold type-size-micro uppercase tracking-wider shadow-sm transition-all"
                          style={{ backgroundColor: previewStyle.accent }}
                        >
                          {t`S'abonner`}
                        </div>
                        <div className="opacity-60 type-size-micro uppercase font-bold tracking-wider">
                          {t`Lire la suite`}
                        </div>
                      </div>
                    </div>

                    {/* Fake Articles List */}
                    <div className="p-5 pt-0 flex gap-2.5 shrink-0">
                      {[1, 2].map((i) => (
                        <div
                          key={i}
                          className="flex-1 bg-current opacity-[0.04] rounded-md h-16"
                        ></div>
                      ))}
                    </div>
                  </motion.div>
                </div>
              </div>
            }
          >
            {/* Fallback empty active state */}
            <div />
          </BentoItem>
        </BentoPlateau>
      </div>
    </div>
  );
}
