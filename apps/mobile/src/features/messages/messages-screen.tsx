// =====================================================================
// ✉️ MessagesScreen — Messagerie directe (DMs) : liste des conversations
// =====================================================================

import { StyleSheet } from 'react-native';

import { NativePageHeader, NativeScreen } from '@/components/ui';
import { ConversationList } from '@/features/messages/conversation-list';
import { t } from '@/lib/i18n';

export function MessagesScreen() {
  return (
    <NativeScreen edges={['top']}>
      <NativePageHeader
        title={t('messages.title', 'Messages')}
        subtitle={t('messages.privacy_note', 'Messages privés entre vous et l’autre personne.')}
      />
      <ConversationList style={styles.list} />
    </NativeScreen>
  );
}

const styles = StyleSheet.create({
  list: {
    flex: 1,
  },
});
