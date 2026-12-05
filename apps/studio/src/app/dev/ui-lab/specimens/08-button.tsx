'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Globe, Plus, Trash2, X } from 'lucide-react';
import { Button } from '@qoe/ui/button';
import { ButtonGroup } from '@qoe/ui/button-group';
import { CopyButton } from '@qoe/ui/copy-button';
import { IconButton } from '@qoe/ui/icon-button';
import { SaveButton } from '@qoe/ui/save-button';
import { ToggleButton } from '@qoe/ui/toggle';
import { DefectList, Variant } from '../specimen-frame';

export function ButtonSpecimen() {
  const [saved, setSaved] = useState(false);

  return (
    <div className="grid gap-10">
      <Variant
        label="Un seul socle pour tous les boutons"
        kind="candidat"
        hint='Button, IconButton, ToggleButton, CopyButton et SaveButton ne sont pas cinq boutons : ce sont cinq comportements posés sur la même peau. Un lien-bouton passe par `asChild` ; une action texte par `variant="link"`. Aucun écran n’importe les classes brutes.'
      >
        <div className="flex flex-wrap items-center gap-3">
          <Button variant="solid" tone="brand">
            <Plus /> Nouveau
          </Button>
          <IconButton label="Fermer">
            <X />
          </IconButton>
          <ToggleButton defaultSelected>Épinglé</ToggleButton>
          <CopyButton value="https://qoe.fi" />
          <SaveButton saved={saved} onSavedChange={setSaved} />
        </div>

        <DefectList
          items={[
            'Un seul `type="button"` par défaut : plus de submit accidentel',
            'IconButton impose le nom accessible et l’infobulle en même temps',
            'ToggleButton, CopyButton et SaveButton gardent leur sémantique (`aria-pressed`, `aria-live`)',
            'Changer le rayon ou la densité change toute la famille, pas 142 fichiers',
          ]}
        />
      </Variant>

      <Variant
        label="Deux oranges, deux rouges, deux verts"
        kind="candidat"
        hint="`brand` (vermillon) est la maison ; `vivid` est le même orange poussé d’un cran, pour une action qu’on veut voir. `danger` et `success` sont fluorescents : le fond monte en luminance, donc c’est le texte qui s’inverse (5,4:1 sur le rouge, 11,8:1 sur le vert). En texte seul — une étiquette, un compteur — on passe par `--destructive-text` et `--success-text`, qui restent à 5,8:1 et 5,4:1 sur blanc."
      >
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="flex items-center gap-3">
            <Button variant="solid" tone="brand">
              Marque
            </Button>
            <span className="font-mono text-[10.5px] text-muted-foreground">--primary</span>
          </div>
          <div className="flex items-center gap-3">
            <Button variant="solid" tone="vivid">
              Vif
            </Button>
            <span className="font-mono text-[10.5px] text-muted-foreground">--brand-vivid</span>
          </div>
          <div className="flex items-center gap-3">
            <Button variant="solid" tone="danger">
              Danger
            </Button>
            <span className="font-mono text-[10.5px] text-muted-foreground">--destructive</span>
          </div>
          <div className="flex items-center gap-3">
            <Button variant="solid" tone="success">
              Succès
            </Button>
            <span className="font-mono text-[10.5px] text-muted-foreground">--success</span>
          </div>
        </div>
      </Variant>

      <Variant
        label="La primitive — variantes et tons"
        kind="candidat"
        hint="Une seule implémentation. La hauteur vient de --control-h-*, le rayon de --radius-button, chaque couleur d’un token sémantique. Aucune valeur en dur."
      >
        <div className="grid gap-4">
          {(['solid', 'soft', 'outline', 'ghost', 'link'] as const).map((variant) => (
            <div key={variant} className="flex flex-wrap items-center gap-2">
              <span className="w-16 shrink-0 font-mono text-[10.5px] text-muted-foreground">
                {variant}
              </span>
              {(['neutral', 'brand', 'vivid', 'danger', 'success'] as const).map((tone) => (
                <Button key={tone} variant={variant} tone={tone}>
                  {tone}
                </Button>
              ))}
              <Button variant={variant} tone="neutral" disabled>
                désactivé
              </Button>
            </div>
          ))}
        </div>

        <DefectList
          items={[
            '`type="button"` par défaut : plus de submit accidentel',
            'Anneau de focus identique sur les 20 combinaisons, visible au clavier seulement',
            '`vivid` : le second orange de la marque, texte presque noir dessus (7,6:1)',
            'L’état désactivé est identique partout (opacité 50 %, aucun événement)',
          ]}
        />
      </Variant>

      <Variant
        label="La densité est une échelle, pas un choix local"
        kind="candidat"
        hint="Quatre pas seulement : 24, 28, 32 et 36 px, lus depuis --control-h-*. Changer une valeur du thème change les quatre — et tous les composants qui les utilisent."
      >
        <div className="flex flex-wrap items-end gap-3">
          {(['xs', 'sm', 'md', 'lg'] as const).map((size) => (
            <div key={size} className="grid gap-1.5">
              <Button size={size} variant="outline">
                Taille {size}
              </Button>
              <span className="text-center font-mono text-[10px] text-muted-foreground">
                {size === 'xs' ? '24' : size === 'sm' ? '28' : size === 'md' ? '32' : '36'} px
              </span>
            </div>
          ))}
        </div>

        <div className="mt-6 flex flex-wrap items-center gap-2">
          <Button variant="solid" tone="brand">
            <Plus /> Nouveau
          </Button>
          <Button variant="outline" tone="danger">
            <Trash2 /> Supprimer
          </Button>
          <Button variant="ghost" disabled>
            Indisponible
          </Button>
        </div>

        <div className="mt-4 max-w-md">
          <Button block variant="solid">
            Action pleine largeur
          </Button>
        </div>

        <div className="mt-6 flex flex-wrap items-center gap-4">
          <ButtonGroup attached aria-label="Alignement du texte">
            <Button variant="outline" size="sm">
              Gauche
            </Button>
            <Button variant="outline" size="sm">
              Centre
            </Button>
            <Button variant="outline" size="sm">
              Droite
            </Button>
          </ButtonGroup>

          <ButtonGroup aria-label="Actions de la carte">
            <Button size="sm" variant="soft">
              Annuler
            </Button>
            <Button size="sm" variant="solid" tone="brand">
              Enregistrer
            </Button>
          </ButtonGroup>
        </div>

        <DefectList
          items={[
            'Les icônes suivent la densité : <Button><Plus />Texte</Button> sans prop `icon`',
            'ButtonGroup colle les rayons et fusionne les bordures en `attached`',
            'className reste fusionné : la disposition (ml-auto, w-full) est permise, l’identité non',
          ]}
        />
      </Variant>

      <Variant
        label="Icônes — une échelle, pas une classe"
        kind="candidat"
        hint="`iconSize` lit ICON_SIZES (12, 14, 16, 20, 24 px) et dimensionne les SVG directs du bouton. Plus aucune classe `[&_svg]:size-*` sur un bouton au point d’appel : la taille d’icône reste une décision du contrat, et un logo enveloppé garde la sienne."
      >
        <div data-testid="icon-scale" className="flex flex-wrap items-end gap-4">
          {(['xs', 'sm', 'md', 'lg', 'xl'] as const).map((size) => (
            <div key={size} className="grid justify-items-center gap-1.5">
              <IconButton
                label={`Fermer — taille ${size}`}
                iconSize={size}
                tooltip={false}
                variant="outline"
              >
                <X />
              </IconButton>
              <span className="font-mono text-[10px] text-muted-foreground">{size}</span>
            </div>
          ))}
          <Button variant="solid" tone="brand" iconSize="md">
            <Plus /> Nouveau
          </Button>
          <Button variant="outline" iconSize="xs">
            <span className="inline-flex size-6 items-center justify-center rounded-full bg-muted text-muted-foreground">
              <Globe className="size-6" />
            </span>
            Logo intact
          </Button>
        </div>

        <DefectList
          items={[
            '`iconSize` remplace les `[&_svg]:size-4` et les `size-5` collés sur chaque icône',
            'Le 14 px par défaut continue de vivre dans base.css, sous `:where()`',
            'Une icône enveloppée (logo, motion.div) garde sa taille propre, même sous `iconSize` — le sélecteur reste `> svg`',
          ]}
        />
      </Variant>

      <Variant
        label="États — en cours, désactivé, lien"
        kind="candidat"
        hint="`loading` n’est pas une décoration : le bouton devient non activable, annonce `aria-busy` et remplace son icône de tête par un spinner, sans changer sa largeur. `asChild` donne la même peau à un `next/link` — plus de faux bouton qui perd la navigation client."
      >
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="solid" tone="brand" loading>
            Enregistrement…
          </Button>
          <Button variant="outline" loading>
            Chargement
          </Button>
          <Button asChild variant="solid" tone="neutral">
            <Link href="/dev/ui-lab">Ouvrir le lab</Link>
          </Button>
        </div>

        <DefectList
          items={[
            'Le libellé reste en place : la largeur ne saute pas au clic',
            '`loading` désactive réellement le bouton, pas seulement le spinner',
            '`asChild` clone le lien et lui applique la peau du bouton, sans `type` invalide',
          ]}
        />
      </Variant>

      <Variant
        label="Action texte — le bouton qui vit dans une phrase"
        kind="candidat"
        hint='`variant="link"` n’impose ni hauteur, ni padding, ni taille de police : il hérite du texte ambiant et ne garde que la couleur d’intention, le focus et l’état désactivé. C’est ce qui remplace les `h-auto! [font-size:inherit]! whitespace-normal!` collés dans les écrans.'
      >
        <p className="max-w-xl text-sm leading-relaxed text-muted-foreground">
          Un commentaire peut être{' '}
          <Button variant="link" tone="brand">
            modéré
          </Button>
          , une réponse{' '}
          <Button variant="link" tone="danger">
            supprimée
          </Button>
          , et une lecture <Button variant="link">reprise plus tard</Button>. Le même composant, la
          même mécanique de focus.
        </p>

        <div className="mt-4 flex flex-wrap items-center gap-4">
          {(['neutral', 'brand', 'vivid', 'danger', 'success'] as const).map((tone) => (
            <Button key={tone} variant="link" tone={tone}>
              {tone}
            </Button>
          ))}
          <Button variant="link" disabled>
            désactivé
          </Button>
        </div>

        <DefectList
          items={[
            'La taille et la graisse viennent du parent : aucune surcharge `!important`',
            'Le focus reste un vrai anneau, y compris au clavier, dans un paragraphe',
            'Les tons danger et success lisent `--destructive-text` / `--success-text`, pas un fond',
          ]}
        />
      </Variant>
    </div>
  );
}
