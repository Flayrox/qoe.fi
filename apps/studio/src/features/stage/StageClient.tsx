// =====================================================================
// StageClient.tsx — Orchestrateur central de Qoefi Stage
// =====================================================================

'use client';

import React, { useRef } from 'react';
import type { LayoutConfig } from '@qoe/ui/templates';
import { parseSiteLayouts } from '@qoe/ui/templates';
import { StageEngineProvider, useStageEngine, StageEditorMode } from './context/StageEngineContext';
import { StageEditorProvider } from './engine';
import { TopBar } from './top-bar/TopBar';
import { StageCanvas } from './canvas/StageCanvas';
import { LeftPanelFull } from './left-panel/LeftPanelFull';
import { RightPanel } from './right-panel/RightPanel';
import { BottomBar } from './bottom-bar/BottomBar';
import { ContextualEditorBar } from './editor-bar/ContextualEditorBar';
import { SidebarDrawer } from './sidebar-drawer/SidebarDrawer';
import type { StageClientProps } from './types';
import { t } from '@lingui/core/macro';

function StageWorkbench({ sidebarProps }: { sidebarProps?: StageClientProps['sidebarProps'] }) {
  const engine = useStageEngine();

  return (
    <div className="fixed inset-0 w-screen h-screen flex flex-col bg-background overflow-hidden z-50">
      {/* ── 1. TopBar 40px ── */}
      <TopBar
        publisherName={engine.publisher.name || t`Publication`}
        domain={engine.publisher.domain || 'nom.qoe.fi'}
        mode={engine.editorMode === StageEditorMode.PREVIEW ? 'preview' : 'design'}
        onModeChange={(m) =>
          engine.setEditorMode(m === 'preview' ? StageEditorMode.PREVIEW : StageEditorMode.DESIGN)
        }
        scale={engine.scale}
        onZoomIn={engine.zoomIn}
        onZoomOut={engine.zoomOut}
        onResetZoom={engine.resetZoom}
        canUndo={engine.canUndo}
        canRedo={engine.canRedo}
        onUndo={engine.undo}
        onRedo={engine.redo}
        onSave={engine.save}
        isSaving={engine.isSaving}
        hasUnsavedChanges={engine.hasUnsavedChanges}
        onPublish={engine.publish}
        isPublishing={engine.isPublishing}
        unpublished={engine.unpublished}
        saveError={engine.saveError}
        onToggleSidebar={() => engine.setIsSidebarOpen(true)}
      />

      {/* ── 2. Workbench ── */}
      <main className="relative flex-1 w-full h-[calc(100vh-40px)] overflow-hidden">
        {/* Canvas Infini */}
        <StageCanvas
          layout={engine.layout}
          publisher={engine.publisher}
          articles={engine.articles}
          device={engine.device}
          mode={engine.editorMode === StageEditorMode.PREVIEW ? 'preview' : 'design'}
          transform={{ x: engine.position.x, y: engine.position.y, scale: engine.scale }}
          onTransformChange={(t) => {
            engine.setPosition({ x: t.x, y: t.y });
            engine.setScale(t.scale);
          }}
          selectedBlockId={engine.selectedBlockId}
          onSelectBlock={engine.selectBlock}
          onMoveBlock={engine.moveBlock}
          onDeleteBlock={engine.deleteBlock}
        />

        {/* Panneau gauche */}
        <LeftPanelFull />

        {/* Barre contextuelle */}
        <ContextualEditorBar />

        {/* Dock bas */}
        <BottomBar />

        {/* Inspecteur droit */}
        {engine.editorMode !== StageEditorMode.PREVIEW && (
          <div className="absolute top-4 right-4 z-40 max-h-[calc(100%-32px)] flex">
            <RightPanel
              layout={engine.layout}
              selectedBlockId={engine.selectedBlockId}
              selectedOid={engine.selectedOid}
              selectedNode={engine.selectedNode}
              onUpdateBlockProps={engine.updateBlockProps}
              onUpdateNode={engine.updateNode}
              onAddNode={engine.addNode}
              onRemoveNode={engine.removeNode}
              onMoveNode={engine.moveNode}
              onSelectNode={(oid, path, blockId) => engine.selectNode(oid, path, blockId)}
              onDuplicateBlock={engine.duplicateBlock}
              onDeleteBlock={engine.deleteBlock}
              onSelectBlock={engine.selectBlock}
              onToggleHiddenAt={engine.toggleHiddenAt}
            />
          </div>
        )}
      </main>

      {/* ── 3. Tiroir <Sidebar /> ── */}
      <SidebarDrawer
        isOpen={engine.isSidebarOpen}
        onClose={() => engine.setIsSidebarOpen(false)}
        sidebarProps={sidebarProps}
      />
    </div>
  );
}

export function StageClient({ publisher, articles, sidebarProps, initialDraft }: StageClientProps) {
  // Un seul thème : l'éditeur charge toujours le layout minimal, même pour
  // une publication historiquement en editorial/magazine.
  const initialLayouts = useRef(parseSiteLayouts('minimal')).current;
  const initialLayout = useRef<LayoutConfig>(initialLayouts.home).current;
  const initialArticleLayout = useRef(initialLayouts.article).current;
  const initialOverrides = useRef(initialLayouts.articleByCategory).current;
  const initialUnpublished = useRef(!!initialDraft).current;

  return (
    <StageEditorProvider>
      <StageEngineProvider
        initialLayout={initialLayout}
        initialArticleLayout={initialArticleLayout}
        initialOverrides={initialOverrides}
        initialUnpublished={initialUnpublished}
        publisher={publisher}
        articles={articles}
      >
        <StageWorkbench sidebarProps={sidebarProps} />
      </StageEngineProvider>
    </StageEditorProvider>
  );
}
