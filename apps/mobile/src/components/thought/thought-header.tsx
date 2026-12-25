import { router } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';

import { Avatar, type AvatarUser } from '@/components/thought/avatar';
import { TimeElapsed } from '@/components/thought/time-elapsed';
import { NativeUserHandle } from '@/components/ui';
import { Spacing } from '@/constants/theme';

// =====================================================================
// 🧑 ThoughtHeader — Ligne d'auteur d'une carte pensée.
// Avatar (pressable → profil) + identité unifiée (nom, badge vérifié,
// handle gris) + temps relatif.
// =====================================================================

export function ThoughtHeader({
  author,
  createdAt,
  size = 'md',
  showAvatar = true,
  onPressProfile,
}: {
  author: AvatarUser & { username?: string | null; id?: string; isCertified?: boolean };
  createdAt: string;
  /** Force la taille d'affichage (sm pour les cartes compactes). */
  size?: 'sm' | 'md';
  /** L'avatar est rendu dans la colonne de gauche de ThoughtCard — on peut
   *  le masquer ici pour éviter un double affichage (fix bug « photo 2× »). */
  showAvatar?: boolean;
  onPressProfile?: (username: string) => void;
}) {
  const avatarSize = size === 'sm' ? 'sm' : 'md';

  const openProfile = () => {
    const username = author?.username || author?.id;
    if (!username) return;
    if (onPressProfile) {
      onPressProfile(username);
      return;
    }
    router.push({ pathname: '/user/[username]', params: { username } });
  };

  return (
    <View style={styles.row}>
      {showAvatar ? (
        <Pressable onPress={openProfile} hitSlop={6}>
          <Avatar user={author} size={avatarSize} />
        </Pressable>
      ) : null}
      <Pressable onPress={openProfile} style={styles.meta} hitSlop={6}>
        <NativeUserHandle
          user={{
            id: author?.id,
            name: author?.name,
            username: author?.username,
            logoUrl: author?.logoUrl,
            isCertified: author?.isCertified,
            type: author?.type,
          }}
          size={size === 'sm' ? 'xs' : 'sm'}
          handle="inline"
          numberOfLines={1}
          style={styles.identity}
        />
        <TimeElapsed timestamp={createdAt} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
  },
  meta: {
    flex: 1,
    minWidth: 0,
  },
  identity: {
    alignItems: 'center',
  },
});
