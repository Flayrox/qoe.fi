'use client';

import type { ReactNode } from 'react';
import { Search } from 'lucide-react';
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  type DialogHeight,
  type DialogSize,
} from './dialog';
import { Button } from '../button/button';
import { EmptyState, type EmptyStateProps } from '../empty-state/empty-state';
import { Input, InputGroup } from '../input/input';
import { Skeleton } from '../skeleton/skeleton';

// =====================================================================
// 📋 ListDialog — modale unifiée pour listes, recherche et onglets
// =====================================================================
// 📖 Évite de réécrire à chaque modale : hauteur fixe, recherche, barre
//    d'onglets, squelette de chargement, état vide et pied de page.
// =====================================================================

export interface ListDialogSearchProps {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  'aria-label'?: string;
}

export interface ListDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: ReactNode;
  description?: ReactNode;
  size?: DialogSize;
  /** Hauteur fixe par défaut pour éviter les sauts de mise en page. */
  height?: DialogHeight;
  /** Barre d'onglets ou filtres placée entre l'en-tête et la liste. */
  toolbar?: ReactNode;
  /** Champ de recherche optionnel au-dessus de la liste. */
  search?: ListDialogSearchProps;
  loading?: boolean;
  loadingSkeleton?: ReactNode;
  error?: ReactNode;
  onRetry?: () => void;
  isEmpty?: boolean;
  emptyState?: EmptyStateProps;
  footer?: ReactNode;
  overlayClassName?: string;
  children: ReactNode;
}

function DefaultListSkeleton() {
  return (
    <div className="space-y-3 py-2" aria-busy="true">
      {Array.from({ length: 5 }, (_, index) => (
        <div key={index} className="flex items-center gap-3 rounded-control px-2 py-1.5">
          <Skeleton shape="circle" className="size-9 shrink-0" />
          <div className="flex-1 space-y-1.5">
            <Skeleton className="h-3 w-1/3" />
            <Skeleton className="h-2.5 w-1/2" />
          </div>
        </div>
      ))}
    </div>
  );
}

export function ListDialog({
  open,
  onOpenChange,
  title,
  description,
  size = 'md',
  height = 'fixed',
  toolbar,
  search,
  loading = false,
  loadingSkeleton,
  error,
  onRetry,
  isEmpty = false,
  emptyState,
  footer,
  overlayClassName,
  children,
}: ListDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange} size={size}>
      <DialogContent height={height} overlayClassName={overlayClassName}>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          {description && <DialogDescription>{description}</DialogDescription>}
        </DialogHeader>

        {toolbar}

        {search && (
          <InputGroup left={<Search className="size-3.5 text-muted-foreground" aria-hidden />}>
            <Input
              value={search.value}
              onChange={(event) => search.onChange(event.target.value)}
              placeholder={search.placeholder ?? 'Rechercher…'}
              aria-label={search['aria-label'] ?? search.placeholder ?? 'Rechercher'}
            />
          </InputGroup>
        )}

        <DialogBody className="pr-1">
          {loading && isEmpty ? (
            (loadingSkeleton ?? <DefaultListSkeleton />)
          ) : error ? (
            <div className="flex h-full min-h-[160px] flex-col items-center justify-center gap-2 text-center">
              <p className="type-control-sm text-destructive-text">{error}</p>
              {onRetry && (
                <Button variant="outline" size="sm" onClick={onRetry}>
                  Réessayer
                </Button>
              )}
            </div>
          ) : isEmpty ? (
            <EmptyState
              variant="inline"
              title={emptyState?.title ?? 'Aucun élément'}
              description={emptyState?.description}
              icon={emptyState?.icon}
              action={emptyState?.action}
              secondaryAction={emptyState?.secondaryAction}
            />
          ) : (
            children
          )}
        </DialogBody>

        {footer && <DialogFooter>{footer}</DialogFooter>}
      </DialogContent>
    </Dialog>
  );
}
