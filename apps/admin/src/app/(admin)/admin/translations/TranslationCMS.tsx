'use client';

import React, { useRef, useState, useTransition } from 'react';
import {
  Search,
  Save,
  Trash2,
  Globe,
  AlertCircle,
  Sparkles,
  Filter,
  X,
  Download,
  Upload,
} from 'lucide-react';
import { Badge } from '@qoe/ui/badge';
import { toast } from '@qoe/ui/toast';
import { ConfirmDialog, type ConfirmAction } from '@qoe/ui/confirm-dialog';
import { Button } from '@qoe/ui/button';
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@qoe/ui/dialog';
import { Input, InputGroup } from '@qoe/ui/input';
import { setSystemConfigAction } from '@/lib/admin-aux-actions';
import { Select } from '@qoe/ui/select';

interface TranslationOverrides {
  fr: Record<string, string>;
  en: Record<string, string>;
}

interface TranslationCMSProps {
  defaultFr: Record<string, string>;
  defaultEn: Record<string, string>;
  initialOverrides: TranslationOverrides;
}

export function TranslationCMS({ defaultFr, defaultEn, initialOverrides }: TranslationCMSProps) {
  const [overrides, setOverrides] = useState<TranslationOverrides>(initialOverrides);
  const [confirmAction, setConfirmAction] = useState<ConfirmAction | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedNamespace, setSelectedNamespace] = useState<string>('all');
  const [isPending, startTransition] = useTransition();
  const [saveStatus, setSaveStatus] = useState<'idle' | 'success' | 'error'>('idle');
  const [showModal, setShowModal] = useState(false);
  const [showUntranslatedOnly, setShowUntranslatedOnly] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Get all unique keys from French (primary) and English
  const allKeys = Array.from(
    new Set([...Object.keys(defaultFr), ...Object.keys(defaultEn)])
  ).sort();

  // Détection automatique des clés non traduites : une clé est considérée
  // comme « à traduire » quand la version anglaise est absente, ou quand elle
  // est identique au français sans être un mot neutre court (marque, chiffre).
  // Une surcharge EN non vide compte comme traduction fournie par l'admin.
  const isKeyTranslated = (key: string): boolean => {
    const frVal = defaultFr[key] || '';
    const enVal = defaultEn[key] || '';
    const enOverride = overrides.en?.[key] || '';
    if (!frVal.trim()) return true; // pas de source → rien à traduire
    if (enOverride.trim()) return true; // surcharge admin fournie
    if (!enVal.trim()) return false; // clé EN manquante
    if (enVal === frVal) {
      // Valeur identique : suspicion de copier-coller, sauf mot neutre court
      // (ex. "Articles", "Premium", "MRR") ou valeur sans lettre.
      const words = frVal.trim().split(/\s+/);
      const hasAccent = /[àâçéèêëîïôöùûüÿœ]/.test(frVal);
      const hasLetter = /[a-zA-Z]/.test(frVal);
      if (!hasLetter) return true;
      return words.length === 1 && !hasAccent;
    }
    return true;
  };

  const untranslatedKeys = allKeys.filter((key) => !isKeyTranslated(key));
  const untranslatedSet = new Set(untranslatedKeys);

  // Extract unique namespaces (first segment of the key, e.g. "login" from "login.title")
  const namespaces = Array.from(new Set(allKeys.map((key) => key.split('.')[0]))).sort();

  // Filter keys based on search term and namespace
  const filteredKeys = allKeys.filter((key) => {
    const namespaceMatches = selectedNamespace === 'all' || key.startsWith(selectedNamespace + '.');

    const frVal = defaultFr[key] || '';
    const enVal = defaultEn[key] || '';
    const frOverride = overrides.fr?.[key] || '';
    const enOverride = overrides.en?.[key] || '';

    const searchMatches =
      searchTerm === '' ||
      key.toLowerCase().includes(searchTerm.toLowerCase()) ||
      frVal.toLowerCase().includes(searchTerm.toLowerCase()) ||
      enVal.toLowerCase().includes(searchTerm.toLowerCase()) ||
      frOverride.toLowerCase().includes(searchTerm.toLowerCase()) ||
      enOverride.toLowerCase().includes(searchTerm.toLowerCase());

    return namespaceMatches && searchMatches && (!showUntranslatedOnly || untranslatedSet.has(key));
  });

  const handleOverrideChange = (lang: 'fr' | 'en', key: string, val: string) => {
    setSaveStatus('idle');
    setOverrides((prev) => {
      const nextLang = { ...(prev[lang] || {}) };
      if (val.trim() === '') {
        delete nextLang[key];
      } else {
        nextLang[key] = val;
      }
      return {
        ...prev,
        [lang]: nextLang,
      };
    });
  };

  const handleClearKey = (key: string) => {
    setSaveStatus('idle');
    setOverrides((prev) => {
      const nextFr = { ...(prev.fr || {}) };
      const nextEn = { ...(prev.en || {}) };
      delete nextFr[key];
      delete nextEn[key];
      return {
        fr: nextFr,
        en: nextEn,
      };
    });
  };

  const handleResetAll = () => {
    setConfirmAction({
      title: 'Supprimer toutes les surcharges ?',
      description:
        'Le site reviendra à ses textes par défaut. Les surcharges non enregistrées seront perdues.',
      confirmLabel: 'Tout supprimer',
      destructive: true,
      onConfirm: () => {
        setOverrides({ fr: {}, en: {} });
        setSaveStatus('idle');
      },
    });
  };

  // Get list of modified translations (diff) compared to starting state
  const getDiff = () => {
    const diffList: { key: string; lang: 'fr' | 'en'; oldVal: string; newVal: string }[] = [];

    allKeys.forEach((key) => {
      // Check FR
      const oldFr = initialOverrides.fr?.[key] || '';
      const newFr = overrides.fr?.[key] || '';
      if (oldFr !== newFr) {
        diffList.push({
          key,
          lang: 'fr',
          oldVal: oldFr || `(Texte par défaut: ${defaultFr[key] || ''})`,
          newVal: newFr || '(Remis à zéro)',
        });
      }

      // Check EN
      const oldEn = initialOverrides.en?.[key] || '';
      const newEn = overrides.en?.[key] || '';
      if (oldEn !== newEn) {
        diffList.push({
          key,
          lang: 'en',
          oldVal: oldEn || `(Default text: ${defaultEn[key] || ''})`,
          newVal: newEn || '(Reset to default)',
        });
      }
    });

    return diffList;
  };

  const diff = getDiff();
  const isDirty = diff.length > 0;

  const parseCSVLine = (line: string) => {
    const result = [];
    let current = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const char = line[i];
      if (char === '"') {
        if (inQuotes && line[i + 1] === '"') {
          current += '"';
          i++;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (char === ',' && !inQuotes) {
        result.push(current);
        current = '';
      } else {
        current += char;
      }
    }
    result.push(current);
    return result;
  };

  const handleExportCSV = () => {
    let csvContent = 'data:text/csv;charset=utf-8,\uFEFF'; // BOM for Excel formatting
    csvContent += 'Key,Default FR,Default EN,Override FR,Override EN\n';

    allKeys.forEach((key) => {
      const defFr = `"${(defaultFr[key] || '').replace(/"/g, '""')}"`;
      const defEn = `"${(defaultEn[key] || '').replace(/"/g, '""')}"`;
      const overFr = `"${(overrides.fr?.[key] || '').replace(/"/g, '""')}"`;
      const overEn = `"${(overrides.en?.[key] || '').replace(/"/g, '""')}"`;
      csvContent += `"${key}",${defFr},${defEn},${overFr},${overEn}\n`;
    });

    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', 'qoe_translations_export.csv');
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handleExportJSON = () => {
    const dataStr =
      'data:text/json;charset=utf-8,' + encodeURIComponent(JSON.stringify(overrides, null, 2));
    const link = document.createElement('a');
    link.setAttribute('href', dataStr);
    link.setAttribute('download', 'qoe_translations_overrides.json');
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      const content = event.target?.result as string;
      if (file.name.endsWith('.json')) {
        try {
          const parsed = JSON.parse(content);
          if (parsed && (parsed.fr || parsed.en)) {
            setOverrides({
              fr: parsed.fr || {},
              en: parsed.en || {},
            });
            setSaveStatus('idle');
            toast.success(
              'Surcharges de traduction JSON chargées — cliquez sur Enregistrer pour appliquer.'
            );
          } else {
            toast.error(
              "Format de fichier JSON invalide : il doit contenir des objets 'fr' ou 'en'."
            );
          }
        } catch {
          toast.error('Échec de la lecture du fichier JSON.');
        }
      } else if (file.name.endsWith('.csv')) {
        try {
          const lines = content.split(/\r?\n/).filter((line) => line.trim() !== '');
          if (lines.length < 2) return;

          const newFr: Record<string, string> = {};
          const newEn: Record<string, string> = {};

          for (let i = 1; i < lines.length; i++) {
            const columns = parseCSVLine(lines[i]);
            if (columns.length >= 5) {
              const key = columns[0];
              const overFr = columns[3];
              const overEn = columns[4];

              if (overFr && overFr.trim() !== '') newFr[key] = overFr;
              if (overEn && overEn.trim() !== '') newEn[key] = overEn;
            }
          }

          setOverrides({ fr: newFr, en: newEn });
          setSaveStatus('idle');
          toast.success(
            'Fichier de traduction CSV chargé — cliquez sur Enregistrer pour appliquer.'
          );
        } catch {
          toast.error('Échec de la lecture du fichier CSV.');
        }
      }
    };
    reader.readAsText(file);
  };

  const confirmSave = () => {
    setShowModal(false);
    startTransition(async () => {
      try {
        const res = await setSystemConfigAction({
          // ⚠️ Clé lue au runtime par packages/i18n (GET /v1/home/config) :
          // TRANSLATIONS_OVERRIDE (avec S) — l'ancienne clé TRANSLATION_OVERRIDES
          // était une clé morte : les surcharges ne s'appliquaient jamais.
          key: 'TRANSLATIONS_OVERRIDE',
          value: JSON.stringify(overrides),
          description: 'System translation overrides',
        });
        if (res.success) {
          setSaveStatus('success');
          setTimeout(() => setSaveStatus('idle'), 3000);
        } else {
          setSaveStatus('error');
        }
      } catch {
        setSaveStatus('error');
      }
    });
  };

  // Stats
  const overriddenCount =
    Object.keys(overrides.fr || {}).length + Object.keys(overrides.en || {}).length;

  return (
    <div className="space-y-6 max-w-6xl mx-auto font-sans text-foreground pb-16">
      <ConfirmDialog action={confirmAction} onClose={() => setConfirmAction(null)} />
      {/* Top Header */}
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center border-b border-border pb-4 gap-4">
        <div>
          <h1 className="text-xl font-bold tracking-tight flex items-center gap-2">
            Base de traduction dynamique
            <Sparkles className="w-4 h-4 text-primary" />
          </h1>
          <p className="text-[11px] text-muted-foreground mt-0.5">
            Surchargez les textes du site en direct dans la base de données.
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <Button type="button" variant="outline" size="xs" onClick={handleExportCSV}>
            <Download /> Export CSV
          </Button>
          <Button type="button" variant="outline" size="xs" onClick={handleExportJSON}>
            <Download /> Export JSON
          </Button>

          <Button
            type="button"
            variant="outline"
            size="xs"
            onClick={() => fileInputRef.current?.click()}
          >
            <Upload className="w-3.5 h-3.5" /> Import
          </Button>
          {/* `hidden` et non `sr-only` : le champ n'est pas un arrêt de
              tabulation mort ; c'est le bouton, focusable, qui l'ouvre. */}
          <Input
            ref={fileInputRef}
            type="file"
            accept=".csv,.json"
            onChange={handleFileUpload}
            className="hidden"
          />

          {overriddenCount > 0 && (
            <Button
              type="button"
              variant="outline"
              tone="danger"
              size="xs"
              onClick={handleResetAll}
            >
              <Trash2 /> Réinitialiser tout
            </Button>
          )}

          {isDirty && (
            <Button
              type="button"
              variant="solid"
              tone="brand"
              size="xs"
              onClick={() => setShowModal(true)}
            >
              <Save /> Enregistrer ({diff.length})
            </Button>
          )}
        </div>
      </div>

      {/* Mini Active Overrides Status Bar */}
      {overriddenCount > 0 && (
        <div className="bg-highlight/10 border border-highlight/30 px-3 py-2 rounded-xl flex items-center gap-2 text-[10px] text-highlight">
          <Globe className="w-3.5 h-3.5 text-highlight shrink-0" />
          <span>
            <strong>{overriddenCount} surcharges</strong> actives en base de données.
          </span>
        </div>
      )}

      {/* Dense Controls Row */}
      <div className="bg-card border border-border rounded-xl p-3.5 flex flex-col md:flex-row gap-3 items-center">
        {/* Search */}
        <div className="flex-1 w-full">
          <InputGroup size="sm" left={<Search />}>
            <Input
              className=" h-auto! [font-size:inherit]! leading-[inherit]! [font-weight:inherit]! whitespace-normal! justify-normal inline-block "
              type="text"
              placeholder="Rechercher par clé ou texte..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
            />
          </InputGroup>
        </div>

        {/* Namespace Select */}
        <div className="flex items-center gap-1.5 w-full md:w-auto shrink-0">
          <Filter className="w-3.5 h-3.5 text-muted-foreground hidden md:block" />
          <Select
            label="Module"
            hideLabel
            size="sm"
            className="w-full md:w-40"
            value={selectedNamespace}
            onValueChange={setSelectedNamespace}
            options={[
              { id: 'all', label: 'Tous les modules' },
              ...namespaces.map((namespace) => ({
                id: namespace,
                label: namespace.toUpperCase(),
              })),
            ]}
          />
        </div>

        {/* Untranslated Filter Toggle */}
        <Button
          variant="ghost"
          size="xs"
          onClick={() => setShowUntranslatedOnly((v) => !v)}
          className={`items-center gap-1.5 rounded-lg border px-3 py-1.5 text-[11px]! font-bold! hover:bg-transparent ${
            showUntranslatedOnly
              ? 'bg-highlight text-highlight-foreground border-highlight'
              : 'border-border text-muted-foreground hover:bg-muted hover:text-foreground'
          } h-auto! leading-[inherit]! whitespace-normal! justify-normal `}
        >
          <AlertCircle className="w-3.5! h-3.5!" />
          Non traduites ({untranslatedKeys.length})
          {showUntranslatedOnly && (
            <X
              className="w-3.5! h-3.5! ml-0.5"
              onClick={(e) => {
                e.stopPropagation();
                setShowUntranslatedOnly(false);
              }}
            />
          )}
        </Button>
      </div>

      {/* Save Notification */}
      {saveStatus !== 'idle' && (
        <div
          className={`p-3 rounded-lg border flex items-center gap-2 text-[11px] font-bold ${
            saveStatus === 'success'
              ? 'bg-success/10 border-success text-success-text'
              : 'bg-destructive/10 border-destructive text-primary'
          }`}
        >
          <AlertCircle className="w-3.5 h-3.5 shrink-0" />
          <span>
            {saveStatus === 'success'
              ? 'Modifications enregistrées et cache revalidé !'
              : "Une erreur est survenue lors de l'enregistrement."}
          </span>
        </div>
      )}

      {/* Untranslated Summary Banner */}
      {untranslatedKeys.length > 0 && (
        <div className="bg-highlight/10 border border-highlight/30 px-3 py-2 rounded-xl flex items-center gap-2 text-[10px] text-highlight">
          <AlertCircle className="w-3.5 h-3.5 shrink-0" />
          <span>
            <strong>{untranslatedKeys.length} clés</strong> encore non traduites en anglais (valeur
            absente ou copiée du français). Saisissez une traduction dans la colonne 🇬🇧, puis
            enregistrez.
          </span>
          <Button
            variant="ghost"
            size="xs"
            onClick={() => setShowUntranslatedOnly(true)}
            className="ml-auto p-0 text-[10px]! font-bold! underline underline-offset-2 hover:bg-transparent hover:opacity-80 h-auto! leading-[inherit]! whitespace-normal! justify-normal inline-block "
          >
            Voir
          </Button>
        </div>
      )}

      {/* High-density grid-table of keys */}
      <div className="border border-border rounded-xl overflow-hidden bg-card shadow-xs">
        {/* Table Header */}
        <div className="grid grid-cols-12 gap-4 bg-muted border-b border-border px-4 py-2 text-[10px] uppercase font-bold text-muted-foreground select-none">
          <div className="col-span-3">Clé / Identifiant</div>
          <div className="col-span-4">🇫🇷 Version Française</div>
          <div className="col-span-4">🇬🇧 Version Anglaise</div>
          <div className="col-span-1 text-center">Reset</div>
        </div>

        {/* Table Rows */}
        <div className="divide-y divide-border max-h-[600px] overflow-y-auto">
          {filteredKeys.length === 0 ? (
            <div className="text-center py-12 text-xs text-muted-foreground bg-muted/20">
              {showUntranslatedOnly && untranslatedKeys.length === 0
                ? 'Aucune clé non traduite : les catalogues fr/en sont synchronisés.'
                : 'Aucune clé de traduction trouvée.'}
            </div>
          ) : (
            filteredKeys.map((key) => {
              const defaultFrVal = defaultFr[key] || '';
              const defaultEnVal = defaultEn[key] || '';

              const isOverriddenFr = overrides.fr?.[key] !== undefined;
              const isOverriddenEn = overrides.en?.[key] !== undefined;
              const isAnyOverridden = isOverriddenFr || isOverriddenEn;
              const isUntranslated = untranslatedSet.has(key);

              // Extract namespace badge for display (les IDs Lingui n'ont pas de point)
              const parts = key.split('.');
              const hasNamespace = parts.length > 1;
              const namespace = hasNamespace ? parts[0] : '';
              const restKey = hasNamespace ? parts.slice(1).join('.') : key;

              return (
                <div
                  key={key}
                  className={`grid grid-cols-12 gap-4 px-4 py-2.5 items-center hover:bg-muted/30 transition-colors ${
                    isAnyOverridden ? 'bg-destructive/5' : isUntranslated ? 'bg-highlight/5' : ''
                  }`}
                >
                  {/* Key Column */}
                  <div className="col-span-3 min-w-0 pr-2">
                    <div className="flex flex-col gap-0.5">
                      {hasNamespace && (
                        <span className="text-[9px] uppercase font-bold bg-muted text-muted-foreground rounded px-1 w-max">
                          {namespace}
                        </span>
                      )}
                      <span
                        className="text-[11px] font-semibold text-foreground break-all select-all leading-tight"
                        title={key}
                      >
                        {restKey}
                      </span>
                      {isUntranslated && (
                        <span className="inline-flex items-center gap-1 text-[9px] uppercase font-bold bg-highlight/15 text-highlight border border-highlight/30 rounded px-1.5 py-0.5 w-max">
                          <AlertCircle className="w-2.5 h-2.5" />À traduire
                        </span>
                      )}
                    </div>
                  </div>

                  {/* FR Translation Input */}
                  <div className="col-span-4 space-y-1">
                    <span
                      className="text-[10px] text-muted-foreground block truncate leading-none"
                      title={defaultFrVal}
                    >
                      Défaut: {defaultFrVal}
                    </span>
                    <Input
                      type="text"
                      value={overrides.fr?.[key] ?? ''}
                      placeholder={defaultFrVal}
                      onChange={(e) => handleOverrideChange('fr', key, e.target.value)}
                      className={`w-full! bg-muted/30 border rounded-lg px-2 py-1 text-[11px]! focus:ring-1 focus:ring-primary focus:border-primary focus:bg-card outline-none transition-colors ${
                        isOverriddenFr
                          ? 'border-primary/40 bg-destructive/10 font-medium'
                          : 'border-border'
                      } h-auto! leading-[inherit]! [font-weight:inherit]! whitespace-normal! justify-normal inline-block `}
                    />
                  </div>

                  {/* EN Translation Input */}
                  <div className="col-span-4 space-y-1">
                    <span
                      className={`text-[10px] block truncate leading-none ${
                        isUntranslated && !isOverriddenEn
                          ? 'text-highlight font-bold'
                          : 'text-muted-foreground'
                      }`}
                      title={defaultEnVal}
                    >
                      Default: {defaultEnVal || '—'}
                    </span>
                    <Input
                      type="text"
                      value={overrides.en?.[key] ?? ''}
                      placeholder={defaultEnVal || (defaultFrVal ? 'Traduire en anglais…' : '')}
                      onChange={(e) => handleOverrideChange('en', key, e.target.value)}
                      className={`w-full! bg-muted/30 border rounded-lg px-2 py-1 text-[11px]! focus:ring-1 focus:ring-primary focus:border-primary focus:bg-card outline-none transition-colors ${
                        isOverriddenEn
                          ? 'border-primary/40 bg-destructive/10 font-medium'
                          : isUntranslated
                            ? 'border-highlight/50 bg-highlight/10 placeholder:text-highlight/60'
                            : 'border-border'
                      } h-auto! leading-[inherit]! [font-weight:inherit]! whitespace-normal! justify-normal inline-block `}
                    />
                  </div>

                  {/* Clear Button */}
                  <div className="col-span-1 flex justify-center">
                    {isAnyOverridden ? (
                      <Button
                        variant="ghost"
                        shape="icon"
                        size="xs"
                        onClick={() => handleClearKey(key)}
                        title="Réinitialiser"
                        className="rounded-md p-1 text-muted-foreground hover:bg-destructive/10 hover:text-destructive-text h-auto! [font-size:inherit]! leading-[inherit]! [font-weight:inherit]! whitespace-normal! justify-normal inline-block "
                      >
                        <Trash2 className="w-3.5! h-3.5!" />
                      </Button>
                    ) : (
                      <span className="w-1.5 h-1.5 rounded-full bg-border" />
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* Floating Save Banner (only if dirty) */}
      {isDirty && (
        <div className="fixed bottom-6 right-6 z-40 bg-card border border-border rounded-lg px-5 py-3 shadow-xl flex items-center gap-4 animate-in fade-in slide-in-from-bottom-4 duration-300">
          <div className="flex flex-col gap-0.5">
            <span className="text-xs font-bold text-foreground">Modifications en attente</span>
            <span className="text-[10px] text-muted-foreground">
              {diff.length} clé(s) modifiée(s)
            </span>
          </div>
          <Button
            variant="solid"
            tone="brand"
            onClick={() => setShowModal(true)}
            className="items-center gap-1.5 rounded-xl px-4 py-2.5 text-xs! font-bold! shadow-sm leading-[16px]! h-auto! whitespace-normal! justify-normal "
          >
            <Save className="w-4! h-4!" /> Enregistrer
          </Button>
        </div>
      )}

      {/* Confirmation Diffs Modal */}
      <Dialog open={showModal} onOpenChange={setShowModal} size="lg">
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Récapitulatif des modifications</DialogTitle>
            <DialogDescription>
              Vérifiez la liste de vos changements avant de les appliquer en ligne :
            </DialogDescription>
          </DialogHeader>

          <DialogBody>
            {/* List of changes */}
            <div className="max-h-64 overflow-y-auto divide-y divide-border border border-border/80 rounded-xl p-3 bg-muted/50">
              {diff.map((item, index) => (
                <div key={index} className="py-2 first:pt-0 last:pb-0 text-xs flex flex-col gap-1">
                  <div className="flex justify-between items-center gap-2">
                    <span className="font-semibold text-foreground truncate break-all pr-4">
                      {item.key}
                    </span>
                    <Badge variant="soft" tone="neutral" size="xs">
                      {item.lang === 'fr' ? '🇫🇷 FR' : '🇬🇧 EN'}
                    </Badge>
                  </div>
                  <div className="text-[10px] text-muted-foreground flex items-center gap-1.5 flex-wrap">
                    <span
                      className="line-through text-muted-foreground truncate max-w-[200px]"
                      title={item.oldVal}
                    >
                      {item.oldVal}
                    </span>
                    <span>→</span>
                    <span
                      className="font-bold text-primary truncate max-w-[240px]"
                      title={item.newVal}
                    >
                      {item.newVal}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </DialogBody>

          <DialogFooter className="pt-2 border-t border-border">
            <Button type="button" variant="ghost" size="sm" onClick={() => setShowModal(false)}>
              Annuler
            </Button>
            <Button
              type="button"
              variant="solid"
              tone="brand"
              size="sm"
              disabled={isPending}
              onClick={confirmSave}
            >
              {isPending ? 'Sauvegarde...' : "Confirmer l'enregistrement"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
