// Route /join/media — deep link d'invitation à rejoindre une publication média.

import { useLocalSearchParams } from 'expo-router';

import { normalizeInviteParam } from '@/features/join/join-helpers';
import { JoinMediaScreen } from '@/features/join/join-media-screen';

export default function JoinMediaRoute() {
  const params = useLocalSearchParams<{ token?: string | string[]; mediaId?: string | string[] }>();
  const token = normalizeInviteParam(params.token);
  const mediaId = normalizeInviteParam(params.mediaId);
  return <JoinMediaScreen token={token || undefined} mediaId={mediaId || undefined} />;
}
