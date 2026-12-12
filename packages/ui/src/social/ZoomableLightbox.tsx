'use client';

// =====================================================================
// 🖼️ ZoomableLightbox — Visionneuse d'Images Apple-Grade (@qoe/ui)
// =====================================================================
// Fonctionnalités d'élite :
// 1. Double-tap / double-clic pour basculer le zoom (1x <-> 2.5x)
// 2. Zoom continu à la molette (1x à 4x) avec limitation de cadrage
// 3. Glisser-déplacer (Pan) fluide lorsque l'image est zoomée
// 4. Swipe-down physique pour fermer quand le zoom est à 1x
// 5. Alt-Text accessible, téléchargement HD, copie dans le presse-papier
// 6. Navigation au clavier (Échap, Flèches, +, -)
// =====================================================================

import {
  useState,
  useEffect,
  useCallback,
  useRef,
  createContext,
  useContext,
  type ReactNode,
} from 'react';
import { motion, AnimatePresence, useMotionValue, useTransform } from 'framer-motion';
import {
  X,
  ChevronLeft,
  ChevronRight,
  Download,
  Info,
  ZoomIn,
  ZoomOut,
  RotateCcw,
  Copy,
  Check,
} from 'lucide-react';
import { t } from '@lingui/core/macro';
import { SafeImage } from '../SafeImage';
import { Button } from '../primitives/button/button';
import { IconButton } from '../primitives/icon-button/icon-button';

export interface LightboxImageItem {
  url: string;
  alt?: string | null;
  width?: number;
  height?: number;
}

export interface ZoomableLightboxProps {
  isOpen: boolean;
  images: LightboxImageItem[];
  initialIndex?: number;
  onClose: () => void;
}

export function ZoomableLightbox({
  isOpen,
  images,
  initialIndex = 0,
  onClose,
}: ZoomableLightboxProps) {
  const [currentIndex, setCurrentIndex] = useState(initialIndex);
  const [scale, setScale] = useState(1);
  const [position, setPosition] = useState({ x: 0, y: 0 });
  const [showAlt, setShowAlt] = useState(false);
  const [isCopied, setIsCopied] = useState(false);
  const isDragging = useRef(false);
  const dragStart = useRef({ x: 0, y: 0 });

  // Swipe-to-dismiss motion values (actif uniquement à scale = 1)
  const dragY = useMotionValue(0);
  const backdropOpacity = useTransform(dragY, [-200, 0, 200], [0.4, 1, 0.4]);

  // Synchronisation de l'index à l'ouverture
  useEffect(() => {
    if (isOpen) {
      setCurrentIndex(initialIndex);
      setScale(1);
      setPosition({ x: 0, y: 0 });
      setShowAlt(false);
      setIsCopied(false);
      dragY.set(0);
    }
  }, [isOpen, initialIndex, dragY]);

  // Réinitialiser le zoom au changement d'image
  const resetZoom = useCallback(() => {
    setScale(1);
    setPosition({ x: 0, y: 0 });
    dragY.set(0);
  }, [dragY]);

  const handleNext = useCallback(() => {
    if (images.length <= 1) return;
    resetZoom();
    setCurrentIndex((prev) => (prev + 1) % images.length);
  }, [images.length, resetZoom]);

  const handlePrev = useCallback(() => {
    if (images.length <= 1) return;
    resetZoom();
    setCurrentIndex((prev) => (prev - 1 + images.length) % images.length);
  }, [images.length, resetZoom]);

  // Zoom Helpers
  const zoomIn = useCallback(() => {
    setScale((prev) => Math.min(4, Number((prev + 0.5).toFixed(1))));
  }, []);

  const zoomOut = useCallback(() => {
    setScale((prev) => {
      const next = Math.max(1, Number((prev - 0.5).toFixed(1)));
      if (next === 1) setPosition({ x: 0, y: 0 });
      return next;
    });
  }, []);

  const toggleZoom = useCallback(() => {
    if (scale > 1) {
      resetZoom();
    } else {
      setScale(2.5);
    }
  }, [scale, resetZoom]);

  // Contrôles Clavier
  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      } else if (e.key === 'ArrowRight') {
        handleNext();
      } else if (e.key === 'ArrowLeft') {
        handlePrev();
      } else if (e.key === '+' || e.key === '=') {
        zoomIn();
      } else if (e.key === '-') {
        zoomOut();
      } else if (e.key === '0') {
        resetZoom();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, handleNext, handlePrev, zoomIn, zoomOut, resetZoom, onClose]);

  // Molette de souris pour zoomer
  const handleWheel = useCallback((e: React.WheelEvent) => {
    e.preventDefault();
    if (e.deltaY < 0) {
      setScale((prev) => Math.min(4, Number((prev + 0.25).toFixed(2))));
    } else {
      setScale((prev) => {
        const next = Math.max(1, Number((prev - 0.25).toFixed(2)));
        if (next === 1) setPosition({ x: 0, y: 0 });
        return next;
      });
    }
  }, []);

  // Pan (glisser quand zoomé)
  const handleMouseDown = (e: React.MouseEvent) => {
    if (scale <= 1) return;
    isDragging.current = true;
    dragStart.current = { x: e.clientX - position.x, y: e.clientY - position.y };
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    if (!isDragging.current || scale <= 1) return;
    const maxPan = (scale - 1) * 350;
    const newX = Math.max(-maxPan, Math.min(maxPan, e.clientX - dragStart.current.x));
    const newY = Math.max(-maxPan, Math.min(maxPan, e.clientY - dragStart.current.y));
    setPosition({ x: newX, y: newY });
  };

  const handleMouseUp = () => {
    isDragging.current = false;
  };

  if (!isOpen || images.length === 0) return null;

  const currentImage = images[currentIndex] || images[0]!;

  const handleDownload = () => {
    if (!currentImage?.url) return;
    const link = document.createElement('a');
    link.href = currentImage.url;
    link.download = `qoe-image-${currentIndex + 1}.webp`;
    link.target = '_blank';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handleCopyLink = async () => {
    if (!currentImage?.url) return;
    try {
      await navigator.clipboard.writeText(currentImage.url);
      setIsCopied(true);
      setTimeout(() => setIsCopied(false), 2000);
    } catch {
      // Ignorer si permissions clipboard indisponibles
    }
  };

  return (
    <AnimatePresence>
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.2 }}
        style={{ opacity: backdropOpacity }}
        className="fixed inset-0 z-modal flex items-center justify-center bg-scrim/92 backdrop-blur-2xl font-sans select-none overflow-hidden"
        onClick={scale === 1 ? onClose : undefined}
      >
        {/* Barre de Contrôles Supérieure */}
        <div
          role="presentation"
          className="absolute top-0 left-0 right-0 p-4 flex items-center justify-between z-sticky bg-gradient-to-b from-scrim/85 via-scrim/40 to-transparent"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="flex items-center gap-2">
            <span className="text-on-media/90 text-xs font-semibold px-3 py-1.5 rounded-full bg-paper/10 backdrop-blur-md border border-on-media/10">
              {currentIndex + 1} / {images.length}
            </span>
            {scale > 1 && (
              <span className="text-on-media/70 text-xs font-mono px-2 py-1 rounded-md bg-paper/5 backdrop-blur-md">
                {Math.round(scale * 100)}%
              </span>
            )}
          </div>

          <div className="flex items-center gap-2">
            {/* Boutons de Zoom */}
            <div className="hidden sm:flex items-center gap-1 bg-paper/10 backdrop-blur-md rounded-full p-1 border border-on-media/10">
              <IconButton
                label={t`Dézoomer (-)`}
                tooltip={false}
                variant="ghost"
                size="sm"
                onClick={zoomOut}
                disabled={scale <= 1}
                iconSize="md"
                className="text-on-media hover:bg-paper/15 hover:text-on-media"
                title={t`Dézoomer (-)`}
              >
                <ZoomOut />
              </IconButton>
              <IconButton
                label={t`Taille normale (0)`}
                tooltip={false}
                variant="ghost"
                size="sm"
                onClick={resetZoom}
                iconSize="md"
                className="text-on-media/80 hover:text-on-media"
                title={t`Taille normale (0)`}
              >
                <RotateCcw />
              </IconButton>
              <IconButton
                label={t`Zoomer (+)`}
                tooltip={false}
                variant="ghost"
                size="sm"
                onClick={zoomIn}
                disabled={scale >= 4}
                iconSize="md"
                className="text-on-media hover:bg-paper/15 hover:text-on-media"
                title={t`Zoomer (+)`}
              >
                <ZoomIn />
              </IconButton>
            </div>

            {/* Alt-Text */}
            {currentImage?.alt && (
              <IconButton
                label={t`Afficher la description de l'image`}
                tooltip={false}
                variant="ghost"
                size="lg"
                onClick={() => setShowAlt((prev) => !prev)}
                aria-pressed={showAlt}
                iconSize="md"
                className={`rounded-full border border-on-media/10 ${
                  showAlt
                    ? 'bg-primary text-primary-foreground hover:bg-primary/90 hover:text-primary-foreground'
                    : 'bg-paper/10 text-on-media hover:bg-paper/20 hover:text-on-media'
                }`}
                title={t`Afficher la description de l'image`}
              >
                <Info />
              </IconButton>
            )}

            {/* Copier URL */}
            <IconButton
              label={t`Copier le lien de l'image`}
              tooltip={false}
              variant="ghost"
              size="lg"
              onClick={handleCopyLink}
              iconSize="md"
              className="rounded-full border border-on-media/10 bg-paper/10 text-on-media hover:bg-paper/20 hover:text-on-media"
              title={t`Copier le lien de l'image`}
            >
              {isCopied ? <Check className="text-primary" /> : <Copy />}
            </IconButton>

            {/* Télécharger HD */}
            <IconButton
              label={t`Télécharger l'image HD`}
              tooltip={false}
              variant="ghost"
              size="lg"
              onClick={handleDownload}
              iconSize="md"
              className="rounded-full border border-on-media/10 bg-paper/10 text-on-media hover:bg-paper/20 hover:text-on-media"
              title={t`Télécharger l'image HD`}
            >
              <Download />
            </IconButton>

            {/* Fermer */}
            <IconButton
              label={t`Fermer (Échap)`}
              tooltip={false}
              variant="ghost"
              size="lg"
              onClick={onClose}
              style={{ width: 40, height: 40 }}
              iconSize="lg"
              className="ml-1 rounded-full border border-on-media/10 bg-paper/15 text-on-media hover:bg-paper/25 hover:text-on-media"
              title={t`Fermer (Échap)`}
            >
              <X />
            </IconButton>
          </div>
        </div>

        {/* Flèche Gauche */}
        {images.length > 1 && (
          <IconButton
            label={t`Image précédente (Flèche gauche)`}
            tooltip={false}
            variant="ghost"
            size="lg"
            onClick={(e) => {
              e.stopPropagation();
              handlePrev();
            }}
            style={{ width: 48, height: 48 }}
            iconSize="xl"
            className="absolute left-4 z-sticky rounded-full border border-on-media/10 bg-paper/10 text-on-media backdrop-blur-md hover:scale-105 hover:bg-paper/20 hover:text-on-media"
            title={t`Image précédente (Flèche gauche)`}
          >
            <ChevronLeft />
          </IconButton>
        )}

        {/* Conteneur d'Affichage & d'Interaction */}
        <div
          className="relative w-full h-full flex items-center justify-center p-4 cursor-grab active:cursor-grabbing"
          onWheel={handleWheel}
          onMouseDown={handleMouseDown}
          onMouseMove={handleMouseMove}
          onMouseUp={handleMouseUp}
          onDoubleClick={toggleZoom}
          onClick={(e) => e.stopPropagation()}
        >
          <motion.div
            style={{
              x: position.x,
              y: scale === 1 ? dragY : position.y,
              scale,
            }}
            drag={scale === 1 ? 'y' : false}
            dragConstraints={{ top: 0, bottom: 0 }}
            dragElastic={0.8}
            onDragEnd={(_, info) => {
              if (
                scale === 1 &&
                (Math.abs(info.offset.y) > 120 || Math.abs(info.velocity.y) > 400)
              ) {
                onClose();
              }
            }}
            transition={{ type: 'spring', damping: 25, stiffness: 300 }}
            className="relative max-w-[92vw] max-h-[85vh] flex items-center justify-center"
          >
            <SafeImage
              src={currentImage.url}
              alt={currentImage.alt || t`Aperçu média qoefi`}
              width={currentImage.width || 1920}
              height={currentImage.height || 1080}
              unoptimized
              className="max-w-full max-h-[82vh] w-auto h-auto object-contain rounded-xl shadow-2xl pointer-events-none"
            />
          </motion.div>

          {/* Panneau Alt-Text Déroulant */}
          <AnimatePresence>
            {showAlt && currentImage.alt && (
              <motion.div
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: 20 }}
                className="absolute bottom-16 left-6 right-6 sm:left-auto sm:right-6 sm:max-w-md p-4 rounded-2xl bg-scrim/85 text-on-media/90 text-sm leading-relaxed border border-on-media/15 backdrop-blur-xl max-h-48 overflow-y-auto shadow-2xl z-sticky"
              >
                <div className="font-semibold text-primary mb-1 flex items-center gap-1.5">
                  <Info className="w-4 h-4" /> {t`Description de l’image`}
                </div>
                <p className="text-on-media/80">{currentImage.alt}</p>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* Flèche Droite */}
        {images.length > 1 && (
          <IconButton
            label={t`Image suivante (Flèche droite)`}
            tooltip={false}
            variant="ghost"
            size="lg"
            onClick={(e) => {
              e.stopPropagation();
              handleNext();
            }}
            style={{ width: 48, height: 48 }}
            iconSize="xl"
            className="absolute right-4 z-sticky rounded-full border border-on-media/10 bg-paper/10 text-on-media backdrop-blur-md hover:scale-105 hover:bg-paper/20 hover:text-on-media"
            title={t`Image suivante (Flèche droite)`}
          >
            <ChevronRight />
          </IconButton>
        )}

        {/* Barre de Vignettes / Indicateurs Inférieurs */}
        {images.length > 1 && (
          <div
            role="presentation"
            className="absolute bottom-4 left-0 right-0 flex items-center justify-center gap-2 p-2 z-sticky"
            onClick={(e) => e.stopPropagation()}
          >
            {images.map((_, idx) => (
              <Button
                key={idx}
                type="button"
                variant="link"
                aria-label={t`Aller à l'image ${idx + 1}`}
                aria-pressed={idx === currentIndex}
                onClick={() => {
                  resetZoom();
                  setCurrentIndex(idx);
                }}
                className={`relative h-2 rounded-full p-0 before:absolute before:-inset-2 before:content-[''] ${
                  idx === currentIndex ? 'w-7 bg-primary' : 'w-2 bg-paper/30 hover:bg-paper/60'
                }`}
                title={t`Aller à l'image ${idx + 1}`}
              />
            ))}
          </div>
        )}
      </motion.div>
    </AnimatePresence>
  );
}

// =====================================================================
// 🌐 Contexte Global de Lightbox pour utilisation en 1 ligne dans toute l'app
// =====================================================================

interface LightboxContextValue {
  openLightbox: (images: (string | LightboxImageItem)[], initialIndex?: number) => void;
  closeLightbox: () => void;
}

const LightboxContext = createContext<LightboxContextValue | null>(null);

export function LightboxProvider({ children }: { children: ReactNode }) {
  const [isOpen, setIsOpen] = useState(false);
  const [images, setImages] = useState<LightboxImageItem[]>([]);
  const [initialIndex, setInitialIndex] = useState(0);

  const openLightbox = useCallback((inputImages: (string | LightboxImageItem)[], index = 0) => {
    const normalized = inputImages.map((item) => (typeof item === 'string' ? { url: item } : item));
    setImages(normalized);
    setInitialIndex(index);
    setIsOpen(true);
  }, []);

  const closeLightbox = useCallback(() => {
    setIsOpen(false);
  }, []);

  return (
    <LightboxContext.Provider value={{ openLightbox, closeLightbox }}>
      {children}
      <ZoomableLightbox
        isOpen={isOpen}
        images={images}
        initialIndex={initialIndex}
        onClose={closeLightbox}
      />
    </LightboxContext.Provider>
  );
}

export function useZoomableLightbox() {
  const ctx = useContext(LightboxContext);
  if (!ctx) {
    throw new Error('useZoomableLightbox must be used within a LightboxProvider');
  }
  return ctx;
}
