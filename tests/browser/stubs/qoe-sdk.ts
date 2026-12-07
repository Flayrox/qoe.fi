/** Le banc ne parle pas au serveur : la mutation optimiste s'exécute seule. */

// Les hooks de shadow renvoient l'entité fusionnée avec l'état optimiste :
// sans serveur, l'état optimiste est vide, donc l'entité telle quelle.
export const useArticleShadow = <T>(article: T): T => article;
export const updateArticleShadow = () => {};
export const useActorShadow = <T>(actor: T): T => actor;
export const updateActorShadow = () => {};
export const getArticleShadow = () => null;
export const getActorShadow = () => null;
export const notificationKeys = { all: ['notifications'] as const };
export const useUnreadNotificationCountQuery = () => ({ data: 0 });
export const executeDefaultEntityMutation = async () => ({ ok: true });
export const resolveEntityActions = () => [];
export const useMarkNotificationsAsReadMutation = () => ({ mutate: () => {} });
export const useNotificationsInfiniteQuery = () => ({
  data: { pages: [] },
  fetchNextPage: () => {},
});

export async function withShadowMutation<T>(options: {
  mutation: () => Promise<T> | T;
}): Promise<T | undefined> {
  return options.mutation();
}
