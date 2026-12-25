// Route /join/collaborate — deep link d'invitation à collaborer sur un article.

import { useLocalSearchParams } from 'expo-router';

import { normalizeInviteParam } from '@/features/join/join-helpers';
import { JoinCollaborateScreen } from '@/features/join/join-collaborate-screen';

export default function JoinCollaborateRoute() {
  const params = useLocalSearchParams<{ token?: string | string[] }>();
  const token = normalizeInviteParam(params.token);
  return <JoinCollaborateScreen token={token || undefined} />;
}
