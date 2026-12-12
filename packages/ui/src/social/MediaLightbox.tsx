'use client';

import React, { useEffect, useState, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { t } from '@lingui/core/macro';
import { X, ChevronLeft, ChevronRight, Download, Info } from 'lucide-react';
import { Button } from '../primitives/button/button';
import { IconButton } from '../primitives/icon-button/icon-button';

export interface MediaLightboxImage {
  url: string;
  alt?: string | null;
}

export interface MediaLightboxProps {
  isOpen: boolean;
  images: MediaLightboxImage[];
  initialIndex?: number;
  onClose: () => void;
}

export function MediaLightbox({ isOpen, images, initialIndex = 0, onClose }: MediaLightboxProps) {
  const [currentIndex, setCurrentIndex] = useState(initialIndex);
  const [showAlt, setShowAlt] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setCurrentIndex(initialIndex);
      setShowAlt(false);
    }
  }, [isOpen, initialIndex]);

  const handleNext = useCallback(() => {
    if (images.length <= 1) return;
    setCurrentIndex((prev) => (prev + 1) % images.length);
  }, [images.length]);

  const handlePrev = useCallback(() => {
    if (images.length <= 1) return;
    setCurrentIndex((prev) => (prev - 1 + images.length) % images.length);
  }, [images.length]);

  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      } else if (e.key === 'ArrowRight') {
        handleNext();
      } else if (e.key === 'ArrowLeft') {
        handlePrev();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, handleNext, handlePrev, onClose]);

  if (!isOpen || images.length === 0) return null;

  const currentImage = images[currentIndex] || images[0];

  const handleDownload = () => {
    if (!currentImage?.url) return;
    const link = document.createElement('a');
    link.href = currentImage.url;
    link.download = `qoe-media-${currentIndex + 1}.jpg`;
    link.target = '_blank';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <AnimatePresence>
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.2 }}
        className="fixed inset-0 z-modal flex items-center justify-center bg-scrim/90 backdrop-blur-2xl font-sans select-none"
        onClick={onClose}
      >
        {/* Top Controls Bar */}
        <div
          role="presentation"
          className="absolute top-0 left-0 right-0 p-4 flex items-center justify-between z-raised bg-gradient-to-b from-scrim/80 to-transparent"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="text-on-media/80 text-xs font-medium px-3 py-1.5 rounded-full bg-paper/10 backdrop-blur-md">
            {currentIndex + 1} / {images.length}
          </div>

          <div className="flex items-center gap-2">
            {currentImage?.alt && (
              <IconButton
                label={t`Afficher la description (Alt-Text)`}
                tooltip={false}
                variant="ghost"
                size="lg"
                onClick={() => setShowAlt((prev) => !prev)}
                aria-pressed={showAlt}
                iconSize="md"
                className={`rounded-full ${
                  showAlt
                    ? 'bg-primary text-primary-foreground hover:bg-primary/90 hover:text-primary-foreground'
                    : 'bg-paper/10 text-on-media hover:bg-paper/20 hover:text-on-media'
                }`}
                title={t`Afficher la description (Alt-Text)`}
              >
                <Info />
              </IconButton>
            )}

            <IconButton
              label={t`Télécharger l'image`}
              tooltip={false}
              variant="ghost"
              size="lg"
              onClick={handleDownload}
              iconSize="md"
              className="rounded-full bg-paper/10 text-on-media hover:bg-paper/20 hover:text-on-media"
              title={t`Télécharger l'image`}
            >
              <Download />
            </IconButton>

            <IconButton
              label={t`Fermer (Échap)`}
              tooltip={false}
              variant="ghost"
              size="lg"
              onClick={onClose}
              style={{ width: 40, height: 40 }}
              iconSize="lg"
              className="rounded-full bg-paper/10 text-on-media hover:bg-paper/20 hover:text-on-media"
              title={t`Fermer (Échap)`}
            >
              <X />
            </IconButton>
          </div>
        </div>

        {/* Previous Arrow */}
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
            className="absolute left-4 z-raised rounded-full bg-paper/10 text-on-media backdrop-blur-md hover:scale-105 hover:bg-paper/20 hover:text-on-media"
            title={t`Image précédente (Flèche gauche)`}
          >
            <ChevronLeft />
          </IconButton>
        )}

        {/* Main Image View */}
        <div
          role="presentation"
          className="relative max-w-[90vw] max-h-[85vh] flex items-center justify-center p-2"
          onClick={(e) => e.stopPropagation()}
        >
          <motion.img
            key={currentImage.url}
            initial={{ scale: 0.95, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={{ scale: 0.95, opacity: 0 }}
            transition={{ type: 'spring', damping: 25, stiffness: 300 }}
            src={currentImage.url}
            alt={currentImage.alt || t`Aperçu média qoefi`}
            className="max-w-full max-h-[80vh] object-contain rounded-xl shadow-2xl"
          />

          {/* Alt-Text Overlay */}
          {showAlt && currentImage.alt && (
            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 10 }}
              className="absolute bottom-4 left-4 right-4 p-4 rounded-xl bg-scrim/85 text-on-media/90 text-xs leading-relaxed border border-on-media/10 backdrop-blur-md max-h-32 overflow-y-auto"
            >
              <span className="font-bold text-primary mr-1">ALT :</span>
              {currentImage.alt}
            </motion.div>
          )}
        </div>

        {/* Next Arrow */}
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
            className="absolute right-4 z-raised rounded-full bg-paper/10 text-on-media backdrop-blur-md hover:scale-105 hover:bg-paper/20 hover:text-on-media"
            title={t`Image suivante (Flèche droite)`}
          >
            <ChevronRight />
          </IconButton>
        )}

        {/* Thumbnail Dots Bar */}
        {images.length > 1 && (
          <div
            role="presentation"
            className="absolute bottom-4 left-0 right-0 flex items-center justify-center gap-2 p-2 z-raised"
            onClick={(e) => e.stopPropagation()}
          >
            {images.map((_, idx) => (
              <Button
                key={idx}
                type="button"
                variant="link"
                aria-label={t`Aller à l'image ${idx + 1}`}
                aria-pressed={idx === currentIndex}
                onClick={() => setCurrentIndex(idx)}
                className={`relative h-2 rounded-full p-0 before:absolute before:-inset-2 before:content-[''] ${
                  idx === currentIndex ? 'w-6 bg-primary' : 'w-2 bg-paper/30 hover:bg-paper/50'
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
