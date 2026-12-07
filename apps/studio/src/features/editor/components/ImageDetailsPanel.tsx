'use client';

import { Crop, ImageIcon, ImageOff, RefreshCw, X } from 'lucide-react';
import { t } from '@lingui/core/macro';
import { Button } from '@qoe/ui/button';
import { Input } from '@qoe/ui/input';
import { PopoverPanel } from '@qoe/ui/popover-panel';
import { Tooltip } from '@qoe/ui/tooltip';

export interface ImageDetails {
  alt: string;
  caption: string;
  credit: string;
}

export interface ImageDetailsPanelProps {
  open: boolean;
  position: { top: number; left: number } | null;
  /** Une image seule porte aussi légende et crédit ; une image de galerie n’a que l’alt. */
  kind?: 'image' | 'galleryImage';
  value: ImageDetails;
  onChange: (value: ImageDetails) => void;
  onSave: () => void;
  onClose: () => void;
  onCrop?: () => void;
  /** Remplace le fichier en conservant alt, légende et crédit. */
  onReplace?: () => void;
}

/**
 * Détails d'une image insérée dans l'éditeur (alt, légende, crédit).
 *
 * Trois champs, un seul geste : Entrée enregistre. Le panneau, son focus
 * et sa fermeture viennent de `PopoverPanel` ; les champs du contrat
 * portent densité, bordure et anneau de focus.
 */
export function ImageDetailsPanel({
  open,
  position,
  kind = 'image',
  value,
  onChange,
  onSave,
  onClose,
  onCrop,
  onReplace,
}: ImageDetailsPanelProps) {
  const isGallery = kind === 'galleryImage';
  // Les libellés sont évalués au rendu : `t` ne peut pas être appelé au
  // chargement du module, avant que la locale soit activée.
  const fields: Array<{
    key: keyof ImageDetails;
    label: string;
    placeholder: string;
  }> = [
    {
      key: 'alt',
      label: t`Description (alt)`,
      placeholder: t`Décrivez l'image pour les lecteurs d'écran`,
    },
    ...(isGallery
      ? []
      : [
          {
            key: 'caption' as const,
            label: t`Légende`,
            placeholder: t`Texte affiché sous l'image`,
          },
          {
            key: 'credit' as const,
            label: t`Crédit photo`,
            placeholder: t`Nom du photographe ou de l'agence`,
          },
        ]),
  ];

  return (
    <PopoverPanel open={open} onClose={onClose} label={t`Détails de l'image`} anchor={position}>
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <div className="flex size-7 shrink-0 items-center justify-center rounded-lg border border-primary/20 bg-primary/10 text-primary">
            <ImageIcon className="size-3.5" strokeWidth={2} />
          </div>
          <div>
            <h4 className="text-xs font-bold text-foreground">{t`Détails de l'image`}</h4>
            <p className="type-size-micro text-muted-foreground">
              {isGallery
                ? t`Description pour les lecteurs d'écran`
                : t`Description, légende et crédit photo`}
            </p>
          </div>
        </div>

        <Button size="xs" shape="icon" variant="ghost" onClick={onClose} aria-label={t`Fermer`}>
          <X />
        </Button>
      </div>

      <div className="space-y-2">
        {fields.map((field, index) => (
          <label key={field.key} className="block space-y-1">
            <span className="type-size-micro font-semibold tracking-wide text-muted-foreground uppercase">
              {field.label}
            </span>
            <Input
              autoFocus={index === 0}
              type="text"
              size="sm"
              value={value[field.key]}
              onChange={(event) => onChange({ ...value, [field.key]: event.target.value })}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault();
                  onSave();
                }
              }}
              placeholder={field.placeholder}
            />
            {field.key === 'alt' && !value.alt.trim() ? (
              <span className="flex items-center gap-1 type-size-micro font-medium text-highlight">
                <ImageOff className="size-3 shrink-0" aria-hidden="true" />
                {t`Alt manquant : décrivez l'image pour les lecteurs d'écran.`}
              </span>
            ) : null}
          </label>
        ))}
      </div>

      <div className="flex items-center justify-between gap-2 border-t border-border/30 pt-2">
        <div className="flex items-center gap-1.5">
          {onCrop ? (
            <Tooltip content={t`Recadrer cette image`}>
              <Button size="xs" variant="outline" onClick={onCrop}>
                <Crop className="size-3.5" />
                <span>{t`Recadrer`}</span>
              </Button>
            </Tooltip>
          ) : null}
          {onReplace ? (
            <Tooltip
              content={t`Remplacer le fichier en conservant la description, la légende et le crédit`}
            >
              <Button size="xs" variant="outline" onClick={onReplace}>
                <RefreshCw className="size-3.5" />
                <span>{t`Remplacer`}</span>
              </Button>
            </Tooltip>
          ) : null}
        </div>
        <div className="flex items-center gap-2">
          <Button size="xs" variant="ghost" onClick={onClose}>
            {t`Annuler`}
          </Button>
          <Button size="xs" variant="solid" tone="brand" onClick={onSave}>
            {t`Enregistrer`}
          </Button>
        </div>
      </div>
    </PopoverPanel>
  );
}
