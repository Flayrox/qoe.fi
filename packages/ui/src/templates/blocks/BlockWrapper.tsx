// =====================================================================
// BlockWrapper.tsx — Enveloppe de bloc
// =====================================================================
// En live : rendu direct. En editable : sélection et actions.
// =====================================================================

import React from 'react';
import { ArrowUp, ArrowDown, Trash2, EyeOff, GripVertical } from 'lucide-react';
import type { BlockStyleProps, TemplateRenderContext } from '../schema';
import { resolveBlockStyle } from '../style';
import { IconButton } from '../../primitives/icon-button/icon-button';

export interface BlockStyleBox {
  pt?: number;
  pb?: number;
  maxWidth?: number;
  opacity?: number;
}

export interface BlockStyleHolder {
  styleBox?: BlockStyleBox;
  style?: BlockStyleProps;
}

export interface BlockWrapperProps<TProps extends object = object> {
  id: string;
  type: string;
  label: string;
  visible: boolean;
  locked?: boolean;
  context: TemplateRenderContext;
  children: React.ReactNode;
  styleBox?: BlockStyleBox;
  blockStyle?: BlockStyleProps;
  blockProps?: TProps;
  hiddenAt?: ('mobile' | 'tablet')[];
}

export function extractBlockStyles(props?: object): {
  styleBox?: BlockStyleBox;
  blockStyle?: BlockStyleProps;
} {
  if (!props || typeof props !== 'object') return {};
  const holder = props as BlockStyleHolder;
  return {
    styleBox: holder.styleBox,
    blockStyle: holder.style,
  };
}

export function BlockWrapper<TProps extends object = object>({
  id,
  type,
  label,
  visible,
  locked,
  context,
  children,
  styleBox: directStyleBox,
  blockStyle: directBlockStyle,
  blockProps,
  hiddenAt,
}: BlockWrapperProps<TProps>) {
  const extracted = extractBlockStyles(blockProps);
  const styleBox = directStyleBox ?? extracted.styleBox;
  const blockStyle = directBlockStyle ?? extracted.blockStyle;
  const { mode, selectedBlockId, onSelectBlock, onMoveBlock, onDeleteBlock } = context;

  // Personnalisation par appareil : classes Tailwind pures, zéro JS.
  const hideMobile = hiddenAt?.includes('mobile') ?? false;
  const hideTablet = hiddenAt?.includes('tablet') ?? false;
  const responsiveClass =
    hideMobile && hideTablet
      ? 'hidden lg:block'
      : hideMobile
        ? 'hidden md:block'
        : hideTablet
          ? 'md:hidden lg:block'
          : '';

  const hasBox =
    styleBox &&
    (Number(styleBox.pt ?? 0) > 0 ||
      Number(styleBox.pb ?? 0) > 0 ||
      Number(styleBox.maxWidth ?? 0) > 0 ||
      (styleBox.opacity !== undefined && Number(styleBox.opacity) < 100));

  const legacyBox: React.CSSProperties = hasBox
    ? {
        paddingTop: Number(styleBox?.pt ?? 0) > 0 ? `${styleBox?.pt}px` : undefined,
        paddingBottom: Number(styleBox?.pb ?? 0) > 0 ? `${styleBox?.pb}px` : undefined,
        maxWidth: Number(styleBox?.maxWidth ?? 0) > 0 ? `${styleBox?.maxWidth}px` : undefined,
        marginLeft: Number(styleBox?.maxWidth ?? 0) > 0 ? 'auto' : undefined,
        marginRight: Number(styleBox?.maxWidth ?? 0) > 0 ? 'auto' : undefined,
        opacity:
          styleBox?.opacity !== undefined && Number(styleBox.opacity) < 100
            ? Number(styleBox.opacity) / 100
            : undefined,
      }
    : {};

  const fineStyle = resolveBlockStyle(blockStyle);
  const boxStyle: React.CSSProperties = { ...fineStyle, ...legacyBox };
  const hasStyle = Object.keys(boxStyle).length > 0;

  // En mode public / live : zéro surcharge sauf style custom.
  // Un bloc masqué sur tous les formats ne rend rien.
  if (mode === 'live') {
    if (!visible) return null;
    if (hideMobile && hideTablet) return null;
    if (!hasStyle && !responsiveClass) return <>{children}</>;
    return (
      <div
        data-block-id={id}
        data-block-type={type}
        style={boxStyle}
        className={responsiveClass || undefined}
      >
        {children}
      </div>
    );
  }

  const isSelected = selectedBlockId === id;

  return (
    <div
      data-block-id={id}
      data-block-type={type}
      style={hasStyle ? boxStyle : undefined}
      onClick={(e) => {
        e.stopPropagation();
        onSelectBlock?.(id);
      }}
      className={`group/block relative transition-all duration-200 cursor-pointer ${responsiveClass} ${
        !visible ? 'opacity-40 grayscale' : ''
      } ${
        isSelected
          ? 'ring-1 ring-[var(--tenant-accent,hsl(var(--primary)))] z-30'
          : 'hover:ring-1 hover:ring-[var(--tenant-accent,hsl(var(--primary)))]/40'
      }`}
    >
      {/* Badge Flottant d'Identification & Actions */}
      <div
        className={`absolute top-2 left-4 z-40 flex items-center gap-2 pointer-events-auto transition-all ${
          isSelected
            ? 'opacity-100 translate-y-0'
            : 'opacity-0 -translate-y-1 group-hover/block:opacity-100 group-hover/block:translate-y-0'
        }`}
      >
        <div className="px-2.5 py-1 rounded-md text-[11px] font-medium bg-foreground text-background flex items-center gap-1.5">
          <span>{label}</span>
          {!visible && (
            <span className="flex items-center gap-1 text-[10px] opacity-80">
              <EyeOff className="w-3 h-3" /> Masqué
            </span>
          )}
          {responsiveClass && (
            <span className="text-[10px] opacity-80">
              {hideMobile && hideTablet
                ? 'Mobile + tablette masqués'
                : hideMobile
                  ? 'Mobile masqué'
                  : 'Tablette masquée'}
            </span>
          )}
        </div>

        {isSelected && !locked && (
          <div className="flex items-center bg-card border border-border shadow-sm rounded-lg p-0.5 text-muted-foreground">
            <span
              draggable
              title="Glisser pour déplacer"
              onDragStart={(e) => {
                e.stopPropagation();
                e.dataTransfer.setData('application/x-stage-block', id);
                e.dataTransfer.effectAllowed = 'move';
              }}
              className="p-1 cursor-grab active:cursor-grabbing hover:text-foreground hover:bg-muted rounded transition-colors"
            >
              <GripVertical className="w-3.5 h-3.5" />
            </span>
            <IconButton
              label="Monter la section"
              tooltip={false}
              variant="ghost"
              size="xs"
              title="Monter la section"
              onClick={(e) => {
                e.stopPropagation();
                onMoveBlock?.(id, 'up');
              }}
              className="rounded p-1 hover:text-foreground [&_svg]:size-3.5"
            >
              <ArrowUp />
            </IconButton>
            <IconButton
              label="Descendre la section"
              tooltip={false}
              variant="ghost"
              size="xs"
              title="Descendre la section"
              onClick={(e) => {
                e.stopPropagation();
                onMoveBlock?.(id, 'down');
              }}
              className="rounded p-1 hover:text-foreground [&_svg]:size-3.5"
            >
              <ArrowDown />
            </IconButton>
            {onDeleteBlock && (
              <IconButton
                label="Supprimer la section"
                tooltip={false}
                variant="ghost"
                size="xs"
                title="Supprimer la section"
                onClick={(e) => {
                  e.stopPropagation();
                  onDeleteBlock(id);
                }}
                className="rounded p-1 hover:bg-destructive/10 hover:text-destructive-text [&_svg]:size-3.5"
              >
                <Trash2 />
              </IconButton>
            )}
          </div>
        )}
      </div>

      {/* Contenu du bloc */}
      {children}
    </div>
  );
}
