// =====================================================================
// 🎫 Contenu du centre d'aide (module pur, sans JSX — testable vitest).
// Points déjà traités, bilingues. Évolution : générer depuis les dossiers
// résolus — pas avant le volume (contenu statique versionné en code).
// =====================================================================

interface FaqEntry {
  id: string;
  qFr: string;
  aFr: string;
  qEn: string;
  aEn: string;
  link?: { href: string; labelFr: string; labelEn: string };
}

const FAQ: FaqEntry[] = [
  {
    id: 'compte-perdu',
    qFr: 'Je ne peux plus me connecter à mon compte',
    aFr: "Utilisez le formulaire ci-dessous (motif « Compte perdu ») avec l'e-mail du compte : le staff vérifie et vous répond. Ne recréez pas de second compte.",
    qEn: 'I can no longer log in to my account',
    aEn: 'Use the form below (“Lost account”) with the account email: staff will verify and reply. Do not create a second account.',
  },
  {
    id: 'confirmation',
    qFr: "Je n'ai pas reçu l'e-mail de confirmation",
    aFr: 'Vérifiez vos spams, puis cliquez à nouveau sur votre lien : la page propose « Recevoir un nouveau lien ». Chaque demande invalide la précédente.',
    qEn: 'I did not receive the confirmation email',
    aEn: 'Check your spam folder, then click your link again: the page offers “Send me a new link”. Each request invalidates the previous one.',
  },
  {
    id: 'desabonnement',
    qFr: 'Comment me désabonner d’une newsletter ?',
    aFr: 'Chaque e-mail contient un lien de désabonnement en un clic (en bas de page). Il agit immédiatement, sans connexion.',
    qEn: 'How do I unsubscribe from a newsletter?',
    aEn: 'Every email contains a one-click unsubscribe link (at the bottom). It acts immediately, no login needed.',
  },
  {
    id: 'mesure',
    qFr: 'Une mesure vise mon compte (limitation, suspension)',
    aFr: 'Contestez depuis votre espace (recours) : déposer ne lève rien à lui seul, le staff revoit chaque dossier. Sans compte accessible, utilisez le formulaire ci-dessous.',
    qEn: 'A measure targets my account (limitation, suspension)',
    aEn: 'Appeal from your space (recours): filing alone lifts nothing, staff reviews every case. Without accessible account, use the form below.',
  },
  {
    id: 'contenu',
    qFr: 'Signaler un contenu ou un compte',
    aFr: 'Utilisez le bouton de signalement sur le contenu lui-même (pris en compte pour la revue). Pour un suivi, ouvrez un dossier ci-dessous (motif « Signalement »).',
    qEn: 'Report content or an account',
    aEn: 'Use the report button on the content itself (used for review). For follow-up, open a case below (“Report”).',
  },
  {
    id: 'import',
    qFr: "J'ai reçu un e-mail d'une publication à laquelle je ne suis pas abonné",
    aFr: "C'est un envoi encadré après import de contacts : vous n'êtes abonné à rien. Ignorez-le, ou répondez « stop » — aucun abonnement ne sera créé sans votre clic.",
    qEn: 'I received an email from a publication I never subscribed to',
    aEn: 'This is a supervised sending after contact import: you are subscribed to nothing. Ignore it — no subscription is ever created without your click.',
  },
  {
    id: 'api',
    qFr: "Demande d'accès API refusée ou en attente",
    aFr: "Ouvrez un dossier ci-dessous (motif « Accès API ») en précisant l'usage prévu : le staff instruit les demandes au cas par cas.",
    qEn: 'API access request refused or pending',
    aEn: 'Open a case below (“API access”) describing the intended use: staff reviews requests individually.',
  },
  {
    id: 'delai',
    qFr: 'En combien de temps aurai-je une réponse ?',
    aFr: 'Chaque dossier est lu par un humain. Le délai varie selon la charge (visible dans la console staff) — relancer ne fait pas avancer plus vite, écrire dans le dossier ouvert, si.',
    qEn: 'How long until I get an answer?',
    aEn: 'Every case is read by a human. Delay varies with load — bumping does not help, writing in the open case does.',
  },
  // ── E-mails : pages lecteur ──────────────────────────────────────────
  {
    id: 'mail-no-receipt',
    qFr: "Je ne reçois plus les e-mails d'une publication",
    aFr: "Vérifiez votre dossier spam, puis ajoutez l'expéditeur à vos contacts. Vous pouvez aussi vous réabonner sur la page de la publication. Si rien n'arrive, écrivez au support avec votre adresse et le nom de la publication.",
    qEn: 'I no longer receive emails from a publication',
    aEn: 'Check your spam folder, then add the sender to your contacts. You can also subscribe again on the publication page. If nothing arrives, write to support with your address and the publication name.',
  },
  {
    id: 'mail-unsolicited',
    qFr: "Je reçois une newsletter sans m'être inscrit",
    aFr: "Aucun abonnement n'est créé sans votre clic : chaque inscription demande une confirmation par e-mail (double opt-in). Si vous n'avez rien confirmé, signalez le message comme spam et utilisez le lien de désinscription en un clic.",
    qEn: 'I receive a newsletter I never signed up for',
    aEn: 'No subscription is created without your click: every sign-up asks for an email confirmation (double opt-in). If you confirmed nothing, report the message as spam and use the one-click unsubscribe link.',
  },
  {
    id: 'mail-unsubscribe',
    qFr: 'Comment me désinscrire d’une newsletter ?',
    aFr: "Utilisez le lien en bas de chaque e-mail, ou le bouton « Se désinscrire » de votre messagerie. Vous pouvez aussi répondre « stop » à l'e-mail. La désinscription est immédiate.",
    qEn: 'How do I unsubscribe from a newsletter?',
    aEn: 'Use the link at the bottom of each email, or the “Unsubscribe” button in your mail app. You can also reply “stop” to the email. The unsubscribe takes effect immediately.',
  },
  {
    id: 'mail-confirm',
    qFr: "Je n'arrive pas à confirmer mon inscription",
    aFr: "Le lien de confirmation a peut-être expiré ou servi une seule fois. Refaites la demande d'inscription pour recevoir un nouvel e-mail, puis vérifiez l'adresse saisie. Pensez à regarder vos spams.",
    qEn: "I can't confirm my subscription",
    aEn: 'The confirmation link may have expired or was already used once. Sign up again to receive a new email, then check the address you typed. Also look in your spam folder.',
  },
  {
    id: 'mail-why-qoefi',
    qFr: 'Pourquoi cette publication utilise-t-elle qoefi ?',
    aFr: "qoefi héberge la newsletter et l'envoi des e-mails. L'expéditeur que vous voyez est la publication, pas qoefi. qoefi reste joignable via le support pour les questions techniques.",
    qEn: 'Why does this publication use qoefi?',
    aEn: 'qoefi hosts the newsletter and email delivery. The sender you see is the publication, not qoefi. qoefi stays reachable through support for technical questions.',
  },
  {
    id: 'mail-gdpr',
    qFr: 'Mes données et mes droits (RGPD)',
    aFr: "Vous pouvez demander l'accès, la rectification, l'effacement ou l'opposition en écrivant au support. Les traces d'e-mails (destinataires, liens suivis, clics) sont conservées 24 mois, et les notifications 90 jours.",
    qEn: 'My data and my rights (GDPR)',
    aEn: 'You can ask for access, correction, deletion or objection by writing to support. Email records (recipients, tracked links, clicks) are kept for 24 months, and notifications for 90 days.',
  },
  {
    id: 'mail-who-sees',
    qFr: 'Qui voit mon adresse e-mail ?',
    aFr: "La publication à laquelle vous êtes abonné, et l'équipe support qoefi pour la délivrabilité. Votre adresse n'est jamais vendue ni transmise à des tiers.",
    qEn: 'Who can see my email address?',
    aEn: 'The publication you subscribed to, and the qoefi support team for deliverability. Your address is never sold or passed to third parties.',
  },
  // ── Règles créateur ─────────────────────────────────────────────────
  {
    id: 'creator-email-rules',
    qFr: 'Ce qu’un créateur doit savoir avant d’envoyer des e-mails',
    aFr: "Le double opt-in est obligatoire, sauf l'abonnement explicite d'un compte connecté. La première newsletter est relue par un humain. Les plafonds d'envoi augmentent progressivement. Un import de liste passe seulement par une demande au staff : pas de liste achetée. Le HTML est nettoyé avant envoi. Les noms qui usurpent un média ou une marque sont interdits. Un créateur qui quitte qoefi ne peut pas exporter ses abonnés : seul le support traite une demande conforme.",
    qEn: 'What a creator must know before sending emails',
    aEn: 'Double opt-in is required, except the explicit subscription of a logged-in account. The first newsletter is reviewed by a human. Sending caps rise gradually. List imports go only through a staff request: no bought lists. HTML is cleaned before sending. Names that impersonate a media or a brand are forbidden. A creator who leaves qoefi cannot export subscribers: only support handles a compliant request.',
  },
  // ── Modèles de réponse support ───────────────────────────────────────
  {
    id: 'support-tpl-unsolicited',
    qFr: 'Modèle support — réclamation d’envoi non sollicité',
    aFr: "Bonjour, nous avons bien reçu votre signalement. Aucun abonnement n'est créé sans confirmation par e-mail. Nous avons désinscrit votre adresse et vérifions l'origine de l'envoi avec la publication. Merci de nous indiquer l'adresse concernée et la date du message.",
    qEn: 'Support template — unsolicited sending complaint',
    aEn: 'Hello, we received your report. No subscription is created without email confirmation. We have unsubscribed your address and are checking the origin of the sending with the publication. Please tell us the address concerned and the date of the message.',
  },
  {
    id: 'support-tpl-unsubscribe',
    qFr: 'Modèle support — demande de désinscription d’un lecteur',
    aFr: 'Bonjour, votre désinscription est enregistrée immédiatement. Chaque e-mail contient aussi un lien de désinscription en un clic et le bouton « Se désinscrire » de votre messagerie fonctionne. Si vous recevez encore un message de cette publication, répondez à ce dossier.',
    qEn: 'Support template — reader unsubscribe request',
    aEn: 'Hello, your unsubscribe is recorded immediately. Each email also has a one-click unsubscribe link and the “Unsubscribe” button in your mail app works. If you still receive a message from this publication, reply to this case.',
  },
  {
    id: 'support-tpl-export',
    qFr: 'Modèle support — demande d’export d’abonnés par un créateur qui part',
    aFr: "Bonjour, un créateur qui quitte qoefi ne peut pas exporter la liste de ses abonnés. Seul le support peut traiter une demande d'export conforme, avec vérification de vos droits et des consentements. Merci d'ouvrir un dossier avec le nom de votre publication.",
    qEn: 'Support template — subscriber export request from a leaving creator',
    aEn: 'Hello, a creator who leaves qoefi cannot export their subscriber list. Only support can handle a compliant export request, after checking your rights and the consents. Please open a case with your publication name.',
  },
  {
    id: 'support-tpl-impostor',
    qFr: 'Modèle support — signalement d’un nom ou d’une publication trompeuse',
    aFr: 'Bonjour, merci pour votre signalement. Nous vérifions le nom et la publication concernés : usurper un média ou une marque est interdit et entraîne la suspension des envois. Nous vous tenons informé dès la fin de la vérification.',
    qEn: 'Support template — report of a misleading name or publication',
    aEn: 'Hello, thank you for your report. We are checking the name and the publication: impersonating a media or a brand is forbidden and leads to sending suspension. We will keep you informed once the check is done.',
  },
];

// filterFaq : recherche insensible à la casse, FR+EN mélangés — un
// anglophone trouve avec ses mots, et inversement. Exporté pour les tests.
export function filterFaq(entries: FaqEntry[], query: string): FaqEntry[] {
  const q = query.trim().toLowerCase();
  if (!q) return entries;
  return entries.filter((e) => `${e.qFr} ${e.aFr} ${e.qEn} ${e.aEn}`.toLowerCase().includes(q));
}

// ManagedArticle : article publié servi par l'API (console staff).
export interface ManagedArticle {
  slug: string;
  titleFr: string;
  titleEn: string;
  bodyFr: string;
  bodyEn: string;
}

// mergeFaq combine statique + gérés : les gérés d'abord (ordre API =
// position voulue par le staff), puis les statiques NON surchargés. Même
// slug qu'une entrée statique = la version console la REMPLACE (le staff
// corrige sans redéployer) ; API injoignable = statique seul (repli).
export function mergeFaq(managed: ManagedArticle[]): FaqEntry[] {
  const bySlug = new Map(managed.map((m) => [m.slug, m]));
  const out: FaqEntry[] = managed.map((m) => ({
    id: m.slug,
    qFr: m.titleFr,
    aFr: m.bodyFr,
    qEn: m.titleEn,
    aEn: m.bodyEn,
  }));
  for (const e of FAQ) {
    if (!bySlug.has(e.id)) out.push(e);
  }
  return out;
}

// defaultFaq : le statique seul (repli quand l'API est injoignable).
export function defaultFaq(): FaqEntry[] {
  return FAQ;
}
