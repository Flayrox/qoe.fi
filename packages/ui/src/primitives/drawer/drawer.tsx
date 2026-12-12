'use client';

import { XIcon } from 'lucide-react';
import { Children, createContext, isValidElement, useContext, type ReactNode } from 'react';
import {
  Button as AriaButton,
  Dialog,
  DialogTrigger,
  Heading,
  Modal,
  ModalOverlay,
  Text,
  type DialogTriggerProps,
} from 'react-aria-components';

import { cn } from '@qoe/utils/cn';

import { buttonClasses } from '../button/button';

// =====================================================================
// 🚪 Drawer — panneau latéral modal, sur react-aria
// =====================================================================
// 📖 react-aria fournit la partie difficile : piège du focus, `aria-modal`,
//    Échap, clic sur le fond, restitution du focus au déclencheur, et
//    arrière-plan retiré de l'ordre de tabulation.
//
// 🎯 Ce qui reste ici : le côté, la largeur, et la coquille visuelle.
//    L'API est volontairement proche de `Sheet` pour que migrer un écran
//    ne change qu'un import et les noms de slots.
// =====================================================================

export type DrawerSide = 'left' | 'right';
export type DrawerWidth = 'sm' | 'md' | 'lg' | 'xl';

interface DrawerVariant {
  side: DrawerSide;
  width: DrawerWidth;
  isDismissable: boolean;
  className?: string;
  isOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
}

const DrawerVariantContext = createContext<DrawerVariant>({
  side: 'right',
  width: 'md',
  isDismissable: true,
});

/**
 * Le côté se joue à deux endroits : l'alignement sur le conteneur (`Modal`),
 * et la bordure + le sens d'entrée sur le panneau (`Dialog`). Mettre
 * `justify-end` sur le panneau ne l'aurait pas déplacé — un enfant ne se
 * positionne pas lui-même dans un conteneur qu'il ignore.
 */
const OVERLAY_SIDE: Record<DrawerSide, string> = {
  right: 'justify-end',
  left: 'justify-start',
};

const PANEL_SIDE: Record<DrawerSide, string> = {
  right: 'border-l starting:translate-x-3',
  left: 'border-r starting:-translate-x-3',
};

/** Une seule dimension de largeur : sinon les écrans divergent encore. */
const WIDTH_CLASSES: Record<DrawerWidth, string> = {
  sm: 'w-full sm:w-80',
  md: 'w-full sm:w-[25rem]',
  lg: 'w-full sm:w-[30rem]',
  // Fil de discussion : plus large que `lg`, jamais une largeur inventée
  // par un écran. Les tiroirs du produit n'ont que ces quatre dimensions.
  xl: 'w-full sm:w-[36rem]',
};

export interface DrawerProps {
  children: ReactNode;
  isOpen?: boolean;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  defaultOpen?: DialogTriggerProps['defaultOpen'];
  side?: DrawerSide;
  width?: DrawerWidth;
  /** Clic extérieur / Échap. Désactiver pour une confirmation obligatoire. */
  isDismissable?: boolean;
  className?: string;
}

/**
 * Racine : contient le déclencheur puis le contenu.
 *
 * ```tsx
 * <Drawer side="right">
 *   <DrawerTrigger>Ouvrir</DrawerTrigger>
 *   <DrawerContent>
 *     <DrawerHeader>
 *       <DrawerTitle>Détails</DrawerTitle>
 *     </DrawerHeader>
 *     <DrawerBody>…</DrawerBody>
 *   </DrawerContent>
 * </Drawer>
 * ```
 */
export function Drawer({
  children,
  isOpen,
  open,
  onOpenChange,
  defaultOpen,
  side = 'right',
  width = 'md',
  isDismissable = true,
  className,
}: DrawerProps) {
  const resolvedOpen = open !== undefined ? open : isOpen;

  const hasTrigger = Children.toArray(children).some(
    (child) =>
      isValidElement(child) &&
      (child.type === DrawerTrigger ||
        (child.type as { displayName?: string })?.displayName === 'DrawerTrigger')
  );

  const content = (
    <DrawerVariantContext.Provider
      value={{ side, width, isDismissable, className, isOpen: resolvedOpen, onOpenChange }}
    >
      {children}
    </DrawerVariantContext.Provider>
  );

  if (hasTrigger || resolvedOpen === undefined) {
    return (
      <DialogTrigger isOpen={resolvedOpen} onOpenChange={onOpenChange} defaultOpen={defaultOpen}>
        {content}
      </DialogTrigger>
    );
  }

  return content;
}

export interface DrawerTriggerProps {
  children: ReactNode;
  className?: string;
}

export function DrawerTrigger({ children, className }: DrawerTriggerProps) {
  return (
    <AriaButton className={cn(buttonClasses({ variant: 'outline', size: 'md' }), className)}>
      {children}
    </AriaButton>
  );
}
DrawerTrigger.displayName = 'DrawerTrigger';

export interface DrawerContentProps {
  children: ReactNode;
  className?: string;
  /**
   * Classes du voile (`Modal`), pas du panneau : sert à choisir la couche
   * d'empilement quand deux surcouches se superposent (ex. `z-overlay` pour un
   * panneau qui doit rester SOUS un drawer ouvert par-dessus).
   */
  overlayClassName?: string;
  /** Nom accessible, si aucun `DrawerTitle` n'est rendu. */
  'aria-label'?: string;
}

export function DrawerContent({
  children,
  className,
  overlayClassName,
  'aria-label': ariaLabel,
}: DrawerContentProps) {
  const {
    side,
    width,
    isDismissable,
    className: rootClassName,
    isOpen,
    onOpenChange,
  } = useContext(DrawerVariantContext);

  return (
    <ModalOverlay
      isOpen={isOpen}
      onOpenChange={onOpenChange}
      isDismissable={isDismissable}
      className={cn(
        'fixed inset-0 z-modal flex',
        // Voile sombre : `background` est clair dans le thème clair et
        // laisserait l'arrière-plan lisible, donc rien ne signalerait que
        // la page est inerte.
        'bg-foreground/25 backdrop-blur-xs',
        OVERLAY_SIDE[side],
        overlayClassName
      )}
    >
      <Modal
        className={cn(
          'flex h-full flex-col border-border bg-popover text-popover-foreground shadow-xl outline-hidden',
          // Entrée sans JS : `starting:` couvre le premier rendu.
          'transition duration-200 ease-out starting:opacity-0',
          PANEL_SIDE[side],
          WIDTH_CLASSES[width],
          rootClassName,
          className
        )}
      >
        <Dialog aria-label={ariaLabel} className="outline-hidden flex h-full flex-col">
          {children}
        </Dialog>
      </Modal>
    </ModalOverlay>
  );
}

export interface DrawerSectionProps {
  children: ReactNode;
  className?: string;
}

export function DrawerHeader({ children, className }: DrawerSectionProps) {
  return (
    <div
      className={cn('flex items-start justify-between gap-4 border-b border-border p-4', className)}
    >
      <div className="min-w-0 flex-1">{children}</div>
      <DrawerClose
        aria-label="Fermer"
        className="grid size-7 shrink-0 place-items-center rounded-control text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
      >
        <XIcon className="size-4" strokeWidth={1.75} />
      </DrawerClose>
    </div>
  );
}

export function DrawerTitle({ children, className }: DrawerSectionProps) {
  return (
    <Heading
      slot="title"
      className={cn('type-control-lg font-semibold text-foreground', className)}
    >
      {children}
    </Heading>
  );
}

export function DrawerDescription({ children, className }: DrawerSectionProps) {
  return (
    <Text
      slot="description"
      className={cn('mt-1 block type-control-sm text-muted-foreground', className)}
    >
      {children}
    </Text>
  );
}

export function DrawerBody({ children, className }: DrawerSectionProps) {
  return <div className={cn('min-h-0 flex-1 overflow-y-auto p-4', className)}>{children}</div>;
}

export function DrawerFooter({ children, className }: DrawerSectionProps) {
  return (
    <div
      className={cn('flex items-center justify-end gap-2 border-t border-border p-4', className)}
    >
      {children}
    </div>
  );
}

export interface DrawerCloseProps {
  children: ReactNode;
  className?: string;
  'aria-label'?: string;
}

export function DrawerClose({ children, className, 'aria-label': ariaLabel }: DrawerCloseProps) {
  return (
    <AriaButton slot="close" className={className} aria-label={ariaLabel}>
      {children}
    </AriaButton>
  );
}
