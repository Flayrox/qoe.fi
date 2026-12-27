import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const composeSource = readFileSync(
  fileURLToPath(new URL('./compose-screen.tsx', import.meta.url)),
  'utf8'
);
const whoCanReplySource = readFileSync(
  fileURLToPath(new URL('../../components/thought/who-can-reply.tsx', import.meta.url)),
  'utf8'
);
const glassComposerSource = readFileSync(
  fileURLToPath(new URL('../../components/composer/glass-composer.tsx', import.meta.url)),
  'utf8'
);

describe('Création de posts — réciprocité Go API, toile nue et Liquid Glass cohérent', () => {
  it('aligne replyRestriction sur le vocabulaire fermé Go API (everyone, subscribers, following, mentioned)', () => {
    expect(whoCanReplySource).toContain(
      "export type ReplyRestriction = 'everyone' | 'subscribers' | 'following' | 'mentioned';"
    );
    expect(whoCanReplySource).not.toContain("'followed'");
    expect(whoCanReplySource).not.toContain("'nobody'");
    expect(composeSource).toContain('REPLY_RESTRICTIONS');
    expect(composeSource).not.toContain("'followed'");
    expect(composeSource).not.toContain("'nobody'");
  });

  it('préserve les contrats E2E et utilise une toile nue sans cadre NativeTextField', () => {
    expect(composeSource).toContain("'Exprimez votre pensée…'");
    expect(composeSource).toContain("'Brouillons ({count})'");
    expect(composeSource).toContain('calculateWeightedCharCount');
    expect(composeSource).toContain('triggerWarning');
    expect(composeSource).toContain('durationHours: pollDurationHours');
    expect(composeSource).not.toContain('textFieldContainer');
  });

  it('aligne GlassComposer sur la recette Liquid Glass iOS 26 de LiquidTabBar', () => {
    expect(glassComposerSource).toContain('variant="regular"');
    expect(glassComposerSource).not.toContain("scheme === 'dark' ? 'clear'");
    expect(glassComposerSource).toContain('calculateWeightedCharCount');
  });

  it('garde le clavier ouvert via NativeDropdownMenu et affiche le post parent complet', () => {
    expect(composeSource).toContain('REPLY_RESTRICTION_SF_SYMBOLS');
    expect(composeSource).toContain('actions={replyMenuActions}');
    expect(composeSource).not.toContain('replySheetOpen');
    expect(composeSource).toContain('apiClient.getThought(parentId!)');
    expect(composeSource).toContain('showParentCard');
  });

  it('redimensionne le ScrollView avec NativeKeyboardAvoidingView sans double insets.top modal', () => {
    expect(composeSource).toContain('NativeKeyboardAvoidingView');
    expect(composeSource).toContain('automaticOffset');
    expect(composeSource).toContain("Platform.OS === 'ios' ? 14 : insets.top + 8");
    expect(composeSource).not.toContain('NativeKeyboardStickyView');
  });
});
