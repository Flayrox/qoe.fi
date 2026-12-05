/**
 * Shape canonique du profil lecteur Go (`GET /v1/me`).
 *
 * Source unique : le SDK la ré-exporte (`ReaderProfileData`), `DbUser` en
 * dérive, et `MeProfile` / `MeProfileDTO` n'en sont que des alias. Un champ
 * ajouté ici ne se recopie plus dans quatre packages.
 */
export interface ReaderProfile {
  id: string;
  email: string;
  name: string | null;
  username: string | null;
  logoUrl: string | null;
  onboardingText: string | null;
  pronouns: string | null;
  role: string;
  walletBalanceCents: number;
  hasCompletedOnboarding: boolean;
  isCertified: boolean;
  advancedSettingsMode: boolean;
  readingLanguages: string[];
  createdAt: string;
  followsCount: number;
  mutedWordsCount: number;
}
