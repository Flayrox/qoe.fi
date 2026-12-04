'use client';

// =====================================================================
// 🎨 @qoe/ui — ColorPicker.tsx
// Color picker moderne, ultra-optimisé et sans lag pour les créateurs.
// - Espace colorimétrique HSV / Hex avec conversions mathématiques pures
// - Manipulation 2D et 1D fluide à 120 FPS via PointerCapture & RAF
// - Support de l'EyeDropper natif (pipette d'écran matérielle)
// - Validation HEX temps-réel, presets éditoriaux et réinitialisation
// =====================================================================

import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Pipette, RotateCcw, Check } from 'lucide-react';
import { cn } from '@qoe/utils';
import { parseHexColor, normalizeHexColor } from '@qoe/theme';
import { Popover, PopoverContent, PopoverTrigger } from './popover';
import { Button } from '../primitives/button/button';
import { IconButton } from '../primitives/icon-button/icon-button';

export interface ColorPreset {
  name: string;
  hex: string;
}

export interface ColorPickerProps {
  value?: string | null;
  onChange: (hex: string | null) => void;
  label?: string;
  presets?: ColorPreset[];
  allowClear?: boolean;
  defaultLabel?: string;
  className?: string;
  placeholder?: string;
}

export const EDITORIAL_BACKGROUND_PRESETS: ColorPreset[] = [
  { name: 'Blanc pur', hex: '#FFFFFF' },
  { name: 'Ivoire / Papier', hex: '#FAF8F5' },
  { name: 'Crème douce', hex: '#F5F0E6' },
  { name: 'Lin poudré', hex: '#F2EFE9' },
  { name: 'Brume bleue', hex: '#F0F4F8' },
  { name: 'Sauge claire', hex: '#F0F7F4' },
  { name: 'Nuit profonde', hex: '#0F1117' },
  { name: 'Carbone', hex: '#18191E' },
];

function hsvToRgb(h: number, s: number, v: number): { r: number; g: number; b: number } {
  const sat = s / 100;
  const val = v / 100;
  const i = Math.floor((h / 60) % 6);
  const f = h / 60 - i;
  const p = val * (1 - sat);
  const q = val * (1 - f * sat);
  const t = val * (1 - (1 - f) * sat);

  let r = 0;
  let g = 0;
  let b = 0;

  switch (i) {
    case 0:
      r = val;
      g = t;
      b = p;
      break;
    case 1:
      r = q;
      g = val;
      b = p;
      break;
    case 2:
      r = p;
      g = val;
      b = t;
      break;
    case 3:
      r = p;
      g = q;
      b = val;
      break;
    case 4:
      r = t;
      g = p;
      b = val;
      break;
    case 5:
      r = val;
      g = p;
      b = q;
      break;
  }

  return {
    r: Math.round(r * 255),
    g: Math.round(g * 255),
    b: Math.round(b * 255),
  };
}

function rgbToHsv(r: number, g: number, b: number): { h: number; s: number; v: number } {
  const rNorm = r / 255;
  const gNorm = g / 255;
  const bNorm = b / 255;
  const max = Math.max(rNorm, gNorm, bNorm);
  const min = Math.min(rNorm, gNorm, bNorm);
  const diff = max - min;

  let h = 0;
  if (diff !== 0) {
    if (max === rNorm) h = ((gNorm - bNorm) / diff) % 6;
    else if (max === gNorm) h = (bNorm - rNorm) / diff + 2;
    else h = (rNorm - gNorm) / diff + 4;
    h = Math.round(h * 60);
    if (h < 0) h += 360;
  }

  const s = max === 0 ? 0 : Math.round((diff / max) * 100);
  const v = Math.round(max * 100);

  return { h, s, v };
}

export interface HsvColor {
  h: number;
  s: number;
  v: number;
}

function clampPercent(value: number): number {
  return Math.max(0, Math.min(100, Math.round(value)));
}

function normalizeHue(value: number): number {
  return ((Math.round(value) % 360) + 360) % 360;
}

/**
 * ⌨️ Déplacement au clavier d'une couleur HSV.
 *
 * ⚠️ La surface S/V et le curseur de teinte n'étaient que des `div` avec des
 * handlers `pointer…` : au clavier, impossible de choisir une couleur, seul
 * le champ hexadécimal restait accessible. Ce calcul est pur pour être
 * testable sans DOM (et pour documenter les bornes : la saturation et la
 * luminosité restent dans 0–100, la teinte boucle sur 360°).
 *
 * Retourne `null` quand la touche n'est pas un déplacement.
 */
export function adjustHsvFromKey(
  hsv: HsvColor,
  key: string,
  options: { shift?: boolean; axis?: 'sv' | 'hue' } = {}
): HsvColor | null {
  const { shift = false, axis = 'sv' } = options;
  const step = shift ? 10 : 1;

  if (axis === 'hue') {
    if (key === 'ArrowRight' || key === 'ArrowUp') return { ...hsv, h: normalizeHue(hsv.h + step) };
    if (key === 'ArrowLeft' || key === 'ArrowDown')
      return { ...hsv, h: normalizeHue(hsv.h - step) };
    if (key === 'Home') return { ...hsv, h: 0 };
    if (key === 'End') return { ...hsv, h: 359 };
    return null;
  }

  if (key === 'ArrowLeft') return { ...hsv, s: clampPercent(hsv.s - step) };
  if (key === 'ArrowRight') return { ...hsv, s: clampPercent(hsv.s + step) };
  if (key === 'ArrowUp') return { ...hsv, v: clampPercent(hsv.v + step) };
  if (key === 'ArrowDown') return { ...hsv, v: clampPercent(hsv.v - step) };
  if (key === 'Home') return { ...hsv, s: 0 };
  if (key === 'End') return { ...hsv, s: 100 };
  return null;
}

function rgbToHex(r: number, g: number, b: number): string {
  const toHex = (n: number) =>
    Math.max(0, Math.min(255, Math.round(n)))
      .toString(16)
      .padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`.toUpperCase();
}

export function ColorPicker({
  value,
  onChange,
  label,
  presets = EDITORIAL_BACKGROUND_PRESETS,
  allowClear = true,
  defaultLabel = 'Par défaut',
  className,
}: ColorPickerProps) {
  const [open, setOpen] = useState(false);

  // Valeur normalisée
  const normalizedValue = value ? normalizeHexColor(value) : null;
  const displayHex = normalizedValue ? normalizedValue.toUpperCase() : '';

  // État HSV interne pour la manipulation
  const initialRgb = normalizedValue ? parseHexColor(normalizedValue) : { r: 255, g: 255, b: 255 };
  const initialHsv = initialRgb
    ? rgbToHsv(initialRgb.r, initialRgb.g, initialRgb.b)
    : { h: 0, s: 0, v: 100 };

  const [hsv, setHsv] = useState<HsvColor>(initialHsv);
  const [hexInput, setHexInput] = useState(displayHex ? displayHex.replace(/^#/, '') : '');

  // Synchronise lorsque `value` externe change
  useEffect(() => {
    if (normalizedValue) {
      const rgb = parseHexColor(normalizedValue);
      if (rgb) {
        setHsv(rgbToHsv(rgb.r, rgb.g, rgb.b));
        setHexInput(normalizedValue.replace(/^#/, '').toUpperCase());
      }
    } else {
      setHexInput('');
    }
  }, [normalizedValue]);

  // Support de l'EyeDropper API natif
  const hasEyeDropper = typeof window !== 'undefined' && 'EyeDropper' in window;

  const handleEyeDropper = async () => {
    try {
      // @ts-expect-error EyeDropper est une API moderne
      const eyeDropper = new window.EyeDropper();
      const result = await eyeDropper.open();
      if (result?.sRGBHex) {
        const hex = normalizeHexColor(result.sRGBHex);
        if (hex) {
          const rgb = parseHexColor(hex);
          if (rgb) {
            setHsv(rgbToHsv(rgb.r, rgb.g, rgb.b));
            onChange(hex);
          }
        }
      }
    } catch {
      // Annulation utilisateur silencieuse
    }
  };

  // Mise à jour de couleur à partir du HSV
  const updateFromHsv = useCallback(
    (newHsv: HsvColor) => {
      setHsv(newHsv);
      const rgb = hsvToRgb(newHsv.h, newHsv.s, newHsv.v);
      const hex = rgbToHex(rgb.r, rgb.g, rgb.b);
      setHexInput(hex.replace(/^#/, ''));
      onChange(hex.toLowerCase());
    },
    [onChange]
  );

  // Surface 2D Saturation / Valeur (Pointer Events + Capture)
  const svAreaRef = useRef<HTMLDivElement>(null);
  const isDraggingSv = useRef(false);

  const handleSvPointer = useCallback(
    (e: React.PointerEvent) => {
      if (!svAreaRef.current) return;
      const rect = svAreaRef.current.getBoundingClientRect();
      const x = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
      const y = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));

      const s = Math.round(x * 100);
      const v = Math.round((1 - y) * 100);

      updateFromHsv({ ...hsv, s, v });
    },
    [hsv, updateFromHsv]
  );

  const onSvPointerDown = (e: React.PointerEvent) => {
    isDraggingSv.current = true;
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
    handleSvPointer(e);
  };

  const onSvPointerMove = (e: React.PointerEvent) => {
    if (!isDraggingSv.current) return;
    handleSvPointer(e);
  };

  const onSvPointerUp = (e: React.PointerEvent) => {
    isDraggingSv.current = false;
    try {
      (e.target as HTMLElement).releasePointerCapture(e.pointerId);
    } catch {
      // Ignorer si déjà libéré
    }
  };

  // Curseur 1D Teinte (Hue)
  const hueSliderRef = useRef<HTMLDivElement>(null);
  const isDraggingHue = useRef(false);

  const handleHuePointer = useCallback(
    (e: React.PointerEvent) => {
      if (!hueSliderRef.current) return;
      const rect = hueSliderRef.current.getBoundingClientRect();
      const x = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
      const h = Math.round(x * 360) % 360;

      updateFromHsv({ ...hsv, h });
    },
    [hsv, updateFromHsv]
  );

  const onHuePointerDown = (e: React.PointerEvent) => {
    isDraggingHue.current = true;
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
    handleHuePointer(e);
  };

  const onHuePointerMove = (e: React.PointerEvent) => {
    if (!isDraggingHue.current) return;
    handleHuePointer(e);
  };

  const onHuePointerUp = (e: React.PointerEvent) => {
    isDraggingHue.current = false;
    try {
      (e.target as HTMLElement).releasePointerCapture(e.pointerId);
    } catch {
      // Ignorer
    }
  };

  // ⌨️ Même geste, au clavier : flèches (± 1, ± 10 avec Maj), Début/Fin.
  const handleAxisKeyDown = (axis: 'sv' | 'hue') => (event: React.KeyboardEvent) => {
    const next = adjustHsvFromKey(hsv, event.key, { shift: event.shiftKey, axis });
    if (!next) return;
    event.preventDefault();
    updateFromHsv(next);
  };

  // Saisie textuelle HEX directe
  const handleHexInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value.replace(/[^0-9a-fA-F]/g, '').slice(0, 6);
    setHexInput(raw.toUpperCase());

    if (raw.length === 3 || raw.length === 6) {
      const parsed = parseHexColor(`#${raw}`);
      if (parsed) {
        const newHsv = rgbToHsv(parsed.r, parsed.g, parsed.b);
        setHsv(newHsv);
        onChange(`#${raw}`.toLowerCase());
      }
    }
  };

  return (
    <div className={cn('flex flex-col gap-1.5', className)}>
      {label && <label className="text-xs font-semibold text-foreground block">{label}</label>}

      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger
          type="button"
          className="group flex items-center justify-between gap-2.5 px-2.5 py-1.5 rounded-lg border border-border/50 bg-background hover:bg-muted/30 transition-all text-left cursor-pointer shadow-2xs hover:border-border"
        >
          <div className="flex items-center gap-2 min-w-0">
            <span
              className="w-5 h-5 rounded-full border border-border/60 shrink-0 shadow-2xs transition-transform group-hover:scale-105"
              style={{
                backgroundColor: normalizedValue || '#ffffff',
                backgroundImage: normalizedValue
                  ? undefined
                  : 'linear-gradient(45deg, #e4e4e7 25%, transparent 25%), linear-gradient(-45deg, #e4e4e7 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #e4e4e7 75%), linear-gradient(-45deg, transparent 75%, #e4e4e7 75%)',
                backgroundSize: '8px 8px',
                backgroundPosition: '0 0, 0 4px, 4px -4px, -4px 0px',
              }}
            />
            <span className="text-xs font-mono font-medium text-foreground truncate">
              {displayHex || defaultLabel}
            </span>
          </div>

          <span className="text-[10px] text-muted-foreground uppercase font-mono tracking-wider">
            {normalizedValue ? 'HEX' : 'AUTO'}
          </span>
        </PopoverTrigger>

        <PopoverContent
          side="bottom"
          align="start"
          sideOffset={6}
          className="w-64 p-3 rounded-xl border border-border/60 bg-card text-card-foreground shadow-xl flex flex-col gap-3"
        >
          {/* Surface 2D Saturation / Valeur */}
          <div
            ref={svAreaRef}
            onPointerDown={onSvPointerDown}
            onPointerMove={onSvPointerMove}
            onPointerUp={onSvPointerUp}
            role="slider"
            tabIndex={0}
            aria-label="Saturation et luminosité"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={hsv.v}
            aria-valuetext={`Saturation ${hsv.s} %, luminosité ${hsv.v} %`}
            aria-keyshortcuts="ArrowLeft ArrowRight ArrowUp ArrowDown Home End"
            onKeyDown={handleAxisKeyDown('sv')}
            className="relative w-full h-28 rounded-lg cursor-crosshair overflow-hidden touch-none select-none border border-border/40 shadow-inner focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring/70"
            style={{
              backgroundColor: `hsl(${hsv.h}, 100%, 50%)`,
            }}
          >
            {/* Dégradé Blanc (Saturation de gauche à droite) */}
            <div
              className="absolute inset-0"
              style={{
                background: 'linear-gradient(to right, #ffffff, transparent)',
              }}
            />
            {/* Dégradé Noir (Luminosité de bas en haut) */}
            <div
              className="absolute inset-0"
              style={{
                background: 'linear-gradient(to top, #000000, transparent)',
              }}
            />

            {/* Curseur de sélection */}
            <div
              className="absolute w-3.5 h-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white shadow-md pointer-events-none transition-transform"
              style={{
                left: `${hsv.s}%`,
                top: `${100 - hsv.v}%`,
                backgroundColor: normalizedValue || '#ffffff',
              }}
            />
          </div>

          {/* Curseur 1D Teinte (Hue) */}
          <div
            ref={hueSliderRef}
            onPointerDown={onHuePointerDown}
            onPointerMove={onHuePointerMove}
            onPointerUp={onHuePointerUp}
            role="slider"
            tabIndex={0}
            aria-label="Teinte"
            aria-valuemin={0}
            aria-valuemax={359}
            aria-valuenow={hsv.h}
            aria-valuetext={`${hsv.h}°`}
            aria-keyshortcuts="ArrowLeft ArrowRight Home End"
            onKeyDown={handleAxisKeyDown('hue')}
            className="relative w-full h-3 rounded-full cursor-pointer touch-none select-none border border-border/40 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring/70"
            style={{
              background:
                'linear-gradient(to right, #ff0000 0%, #ffff00 17%, #00ff00 33%, #00ffff 50%, #0000ff 67%, #ff00ff 83%, #ff0000 100%)',
            }}
          >
            <div
              className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2 w-4 h-4 rounded-full bg-white border border-border/50 shadow-xs pointer-events-none"
              style={{
                left: `${(hsv.h / 360) * 100}%`,
              }}
            />
          </div>

          {/* Rangée Input Hex + EyeDropper */}
          <div className="flex items-center gap-1.5">
            <div className="relative flex-1">
              <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-xs font-mono text-muted-foreground select-none">
                #
              </span>
              <input
                type="text"
                value={hexInput}
                onChange={handleHexInputChange}
                placeholder="FFFFFF"
                maxLength={6}
                className="w-full pl-6 pr-2.5 py-1.5 bg-muted/30 border border-border/50 rounded-lg text-xs font-mono font-medium text-foreground uppercase placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-primary/80 transition-colors"
              />
            </div>

            {hasEyeDropper && (
              <IconButton
                label="Prélever une couleur à l'écran"
                tooltip={false}
                variant="outline"
                size="sm"
                onClick={handleEyeDropper}
                title="Prélever une couleur à l'écran"
                className="shrink-0 rounded-lg border-border/50 text-muted-foreground hover:bg-muted/40 hover:text-foreground [&_svg]:size-3.5"
              >
                <Pipette />
              </IconButton>
            )}

            {allowClear && normalizedValue && (
              <IconButton
                label="Rétablir la couleur par défaut"
                tooltip={false}
                variant="outline"
                size="sm"
                onClick={() => {
                  onChange(null);
                  setHexInput('');
                }}
                title="Rétablir la couleur par défaut"
                className="shrink-0 rounded-lg border-border/50 text-muted-foreground hover:bg-muted/40 hover:text-foreground [&_svg]:size-3.5"
              >
                <RotateCcw />
              </IconButton>
            )}
          </div>

          {/* Presets éditoriaux */}
          {presets && presets.length > 0 && (
            <div className="space-y-1 pt-1 border-t border-border/40">
              <span className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider block">
                Nuances éditoriales
              </span>
              <div className="grid grid-cols-4 gap-1.5">
                {presets.map((preset) => {
                  const isSelected = normalizedValue?.toLowerCase() === preset.hex.toLowerCase();
                  return (
                    <Button
                      key={preset.hex}
                      type="button"
                      variant="link"
                      aria-label={`${preset.name} (${preset.hex})`}
                      aria-pressed={isSelected}
                      onClick={() => {
                        const hex = normalizeHexColor(preset.hex);
                        if (hex) {
                          const rgb = parseHexColor(hex);
                          if (rgb) setHsv(rgbToHsv(rgb.r, rgb.g, rgb.b));
                          onChange(hex);
                        }
                      }}
                      title={`${preset.name} (${preset.hex})`}
                      className={cn(
                        'h-6 justify-center rounded-md border shadow-2xs [&_svg]:size-3',
                        isSelected
                          ? 'border-foreground scale-105 shadow-xs ring-1 ring-foreground/40'
                          : 'border-border/60 hover:scale-102 hover:border-foreground/50'
                      )}
                      style={{ backgroundColor: preset.hex }}
                    >
                      {isSelected && (
                        <Check
                          className={cn(
                            'w-3 h-3 drop-shadow-xs',
                            preset.hex.toLowerCase() === '#ffffff' ||
                              preset.hex.toLowerCase() === '#faf8f5'
                              ? 'text-foreground'
                              : 'text-white'
                          )}
                        />
                      )}
                    </Button>
                  );
                })}
              </div>
            </div>
          )}
        </PopoverContent>
      </Popover>
    </div>
  );
}
