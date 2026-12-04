'use client';

import React from 'react';
import { UserAvatar, type UserAvatarProps } from './UserAvatar';

export * from './UserAvatar';

/**
 * @deprecated `AuthorAvatar` est l'ancien nom de `UserAvatar` avec aperçu.
 * Gardé le temps que les dernières surfaces migrent : utiliser
 * `<UserAvatar preview … />` dans le code neuf.
 */
export function AuthorAvatar(props: UserAvatarProps) {
  return <UserAvatar preview {...props} />;
}
