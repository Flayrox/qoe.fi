// Package emailtrack — suivi des clics des e-mails de masse, sans pixel.
//
// Un lien du corps d'une newsletter ou d'une parution d'article est remplacé
// par une URL interne opaque (`/v1/email/click/{token}`) au moment de l'envoi.
// La destination réelle reste stockée en base : la route de redirection ne
// lit jamais d'URL dans la requête (pas d'open redirect). Le jeton est
// aléatoire (256 bits, base64url) : aucune adresse e-mail ni URL de destination
// n'apparaît dans le lien.
//
// Aucune IP ni aucun agent utilisateur n'est conservé. Les e-mails sensibles
// (sécurité, confirmation, désinscription, maintien, avis légaux) ne passent
// pas par ce réécrivain : la fonction ignore explicitement les routes
// `/v1/newsletters/{unsubscribe,confirm,keep}`.
package emailtrack

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"errors"
	"html"
	"log"
	"net/url"
	"regexp"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"
)

const (
	// TypeNewsletterIssue identifie un message direct de newsletter.
	TypeNewsletterIssue = "newsletter_issue"
	// TypeArticleRelease identifie une parution d'article envoyée aux abonnés.
	TypeArticleRelease = "article_release"

	// maxTrackedURL longueur maximale d'une destination stockée.
	maxTrackedURL = 2048
	// ClickPathPrefix est le chemin public du redirecteur.
	ClickPathPrefix = "/v1/email/click/"
	// topLinksLimit borne les classements de liens renvoyés aux interfaces.
	topLinksLimit = 50
)

// ErrLinkNotFound : jeton de clic inconnu (lien jamais émis ou supprimé).
var ErrLinkNotFound = errors.New("lien de suivi inconnu")

// DBTX est la surface minimale de base utilisée par le package (pgxpool.Pool
// et les pools étroits des tests la satisfont).
type DBTX interface {
	Exec(ctx context.Context, sql string, arguments ...any) (pgconn.CommandTag, error)
	Query(ctx context.Context, sql string, args ...any) (pgx.Rows, error)
	QueryRow(ctx context.Context, sql string, args ...any) pgx.Row
}

// MessageRef identifie le message porteur d'un lien suivi.
type MessageRef struct {
	Type        string
	ID          string
	PublisherID string
}

// LinkStat est le compteur agrégé d'un lien (destination).
type LinkStat struct {
	URL              string `json:"url"`
	Clicks           int64  `json:"clicks"`
	UniqueRecipients int64  `json:"uniqueRecipients"`
}

// MessageStat est le compteur agrégé d'un message (newsletter ou parution).
type MessageStat struct {
	MessageType      string `json:"messageType"`
	MessageID        string `json:"messageId"`
	Title            string `json:"title"`
	Clicks           int64  `json:"clicks"`
	UniqueRecipients int64  `json:"uniqueRecipients"`
}

// PublisherStats porte les statistiques visibles côté créateur (sa publication
// uniquement) : totaux, classement des liens et détail par message.
type PublisherStats struct {
	Clicks           int64         `json:"clicks"`
	UniqueRecipients int64         `json:"uniqueRecipients"`
	Links            []LinkStat    `json:"links"`
	Messages         []MessageStat `json:"messages"`
}

// GlobalStats porte les statistiques globales (console admin) sur une fenêtre.
type GlobalStats struct {
	Clicks           int64      `json:"clicks"`
	UniqueRecipients int64      `json:"uniqueRecipients"`
	TopLinks         []LinkStat `json:"topLinks"`
}

// ValidType indique si le type de message est suivi.
func ValidType(t string) bool {
	return t == TypeNewsletterIssue || t == TypeArticleRelease
}

// hrefDoubleRe / hrefSingleRe capturent l'attribut href d'une balise (le pack
// regexp de Go ne gère pas les références arrière : deux passes, une par
// guillemet). Le corps du HTML n'est pas reparsé/sérialisé : seules les URL
// changent, le reste du message est conservé à l'octet près.
var (
	hrefDoubleRe = regexp.MustCompile(`(?i)(href\s*=\s*")([^"]*)(")`)
	hrefSingleRe = regexp.MustCompile(`(?i)(href\s*=\s*')([^']*)(')`)
)

// urlTextRe capture les URL http(s) dans une partie texte.
var urlTextRe = regexp.MustCompile(`https?://[^\s<>"']+`)

// skipDestination indique si une URL ne doit jamais être transformée en lien
// suivi : schémas non web, liens internes au flux d'abonnement, déjà suivis.
func skipDestination(raw string) bool {
	raw = strings.TrimSpace(raw)
	if raw == "" || len(raw) > maxTrackedURL {
		return true
	}
	lower := strings.ToLower(raw)
	if strings.HasPrefix(lower, "#") ||
		strings.HasPrefix(lower, "mailto:") ||
		strings.HasPrefix(lower, "tel:") ||
		strings.HasPrefix(lower, "javascript:") ||
		strings.HasPrefix(lower, "data:") {
		return true
	}
	u, err := url.Parse(raw)
	if err != nil || (u.Scheme != "http" && u.Scheme != "https") || u.Host == "" {
		return true
	}
	path := strings.ToLower(u.Path)
	for _, sensitive := range []string{
		"/v1/newsletters/unsubscribe",
		"/v1/newsletters/confirm",
		"/v1/newsletters/keep",
		"/v1/email/click/",
	} {
		if strings.Contains(path, sensitive) {
			return true
		}
	}
	return false
}

func randomToken() (string, error) {
	var raw [24]byte
	if _, err := rand.Read(raw[:]); err != nil {
		return "", err
	}
	return base64.RawURLEncoding.EncodeToString(raw[:]), nil
}

func randomID(prefix string) (string, error) {
	var raw [16]byte
	if _, err := rand.Read(raw[:]); err != nil {
		return "", err
	}
	return prefix + hex.EncodeToString(raw[:]), nil
}

func urlHash(destination string) string {
	sum := sha256.Sum256([]byte(destination))
	return hex.EncodeToString(sum[:])
}

// trackingURL construit l'URL publique du redirecteur pour un jeton.
func trackingURL(baseURL, token string) string {
	return strings.TrimRight(strings.TrimSpace(baseURL), "/") + ClickPathPrefix + token
}

// storeLink crée (ou retrouve) le lien suivi du couple message × e-mail × URL
// et rend son jeton. La contrainte unique rend l'opération idempotente.
func storeLink(ctx context.Context, db DBTX, ref MessageRef, email, destination string) (string, error) {
	id, err := randomID("elink_")
	if err != nil {
		return "", err
	}
	token, err := randomToken()
	if err != nil {
		return "", err
	}
	var storedToken string
	err = db.QueryRow(ctx, `
		INSERT INTO "EmailTrackedLink"
			(id, token, "messageType", "messageId", "publisherId", email, "urlHash", "destinationUrl", "createdAt")
		VALUES ($1, $2, $3, $4, $5, LOWER(TRIM($6)), $7, $8, now())
		ON CONFLICT ("messageType", "messageId", email, "urlHash")
		DO UPDATE SET "destinationUrl" = EXCLUDED."destinationUrl"
		RETURNING token`,
		id, token, ref.Type, ref.ID, ref.PublisherID, email, urlHash(destination), destination,
	).Scan(&storedToken)
	if err != nil {
		return "", err
	}
	return storedToken, nil
}

// TrackHTMLText réécrit les liens http(s) d'un corps HTML et d'une partie
// texte. skip (optionnel) exclut des destinations précises (pied de page
// plateforme, page de désinscription explicite). Best-effort : une erreur de
// base laisse le lien d'origine intact — l'envoi de l'e-mail n'échoue jamais
// à cause du suivi.
func TrackHTMLText(ctx context.Context, db DBTX, ref MessageRef, email, baseURL, bodyHTML, bodyText string, skip func(string) bool) (string, string) {
	if db == nil || ref.ID == "" || !ValidType(ref.Type) || strings.TrimSpace(email) == "" {
		return bodyHTML, bodyText
	}
	rewrite := func(raw string) string {
		destination := strings.TrimSpace(html.UnescapeString(raw))
		if skipDestination(destination) {
			return raw
		}
		if skip != nil && skip(destination) {
			return raw
		}
		token, err := storeLink(ctx, db, ref, email, destination)
		if err != nil {
			log.Printf("[emailtrack] lien %s (%s): %v", ref.ID, ref.Type, err)
			return raw
		}
		return trackingURL(baseURL, token)
	}

	outHTML := bodyHTML
	if outHTML != "" {
		replaceHref := func(re *regexp.Regexp, in string) string {
			return re.ReplaceAllStringFunc(in, func(match string) string {
				parts := re.FindStringSubmatch(match)
				if len(parts) != 4 {
					return match
				}
				prefix, rawURL, quote := parts[1], parts[2], parts[3]
				rewritten := rewrite(rawURL)
				if rewritten == rawURL {
					return match
				}
				return prefix + rewritten + quote
			})
		}
		outHTML = replaceHref(hrefDoubleRe, outHTML)
		outHTML = replaceHref(hrefSingleRe, outHTML)
	}

	outText := bodyText
	if outText != "" {
		outText = urlTextRe.ReplaceAllStringFunc(outText, func(match string) string {
			trailing := ""
			trimmed := match
			for len(trimmed) > 0 {
				last := trimmed[len(trimmed)-1]
				if strings.ContainsRune(".,;:!?)]}", rune(last)) {
					trailing = string(last) + trailing
					trimmed = trimmed[:len(trimmed)-1]
					continue
				}
				break
			}
			rewritten := rewrite(trimmed)
			if rewritten == trimmed {
				return match
			}
			return rewritten + trailing
		})
	}
	return outHTML, outText
}

// RecordClick retrouve la destination d'un jeton et incrémente le compteur
// (lien × e-mail). La destination est rendue même si l'écriture du compteur
// échoue : un incident de statistiques ne casse jamais le lien de l'e-mail.
func RecordClick(ctx context.Context, db DBTX, token string) (string, error) {
	token = strings.TrimSpace(token)
	if db == nil || token == "" || len(token) > 128 {
		return "", ErrLinkNotFound
	}
	var (
		linkID, email, msgType, msgID, publisherID, destination string
	)
	err := db.QueryRow(ctx, `
		SELECT id, email, "messageType", "messageId", "publisherId", "destinationUrl"
		FROM "EmailTrackedLink"
		WHERE token = $1`, token,
	).Scan(&linkID, &email, &msgType, &msgID, &publisherID, &destination)
	if errors.Is(err, pgx.ErrNoRows) {
		return "", ErrLinkNotFound
	}
	if err != nil {
		return "", err
	}
	// Destination stockée uniquement via storeLink (http/https, longueur bornée) :
	// on revalide malgré tout avant de la placer dans l'en-tête Location.
	if skipDestination(destination) {
		return "", ErrLinkNotFound
	}
	clickID, idErr := randomID("eclick_")
	if idErr == nil {
		if _, execErr := db.Exec(ctx, `
			INSERT INTO "EmailClick"
				(id, "linkId", email, "messageType", "messageId", "publisherId", "destinationUrl",
				 clicks, "firstClickedAt", "lastClickedAt")
			VALUES ($1, $2, $3, $4, $5, $6, $7, 1, now(), now())
			ON CONFLICT ("linkId") DO UPDATE
			SET clicks = "EmailClick".clicks + 1,
			    "lastClickedAt" = now()`,
			clickID, linkID, email, msgType, msgID, publisherID, destination,
		); execErr != nil {
			log.Printf("[emailtrack] comptage clic %s: %v", linkID, execErr)
		}
	}
	return destination, nil
}

// PublisherClickStats agrège les clics d'une publication : totaux, liens et
// messages. Les compteurs viennent d'EmailClick (une ligne par e-mail × lien) :
// les clics sont exacts par lien et le nombre de destinataires distincts est
// exact par e-mail (un même destinataire n'est compté qu'une fois).
func PublisherClickStats(ctx context.Context, db DBTX, publisherID string) (PublisherStats, error) {
	out := PublisherStats{Links: []LinkStat{}, Messages: []MessageStat{}}
	if db == nil {
		return out, errors.New("base de données indisponible")
	}
	publisherID = strings.TrimSpace(publisherID)
	if publisherID == "" {
		return out, errors.New("publication requise")
	}
	if err := db.QueryRow(ctx, `
		SELECT COALESCE(SUM(clicks), 0)::bigint, COUNT(DISTINCT email)::bigint
		FROM "EmailClick"
		WHERE "publisherId" = $1`, publisherID,
	).Scan(&out.Clicks, &out.UniqueRecipients); err != nil {
		return out, err
	}

	rows, err := db.Query(ctx, `
		SELECT "destinationUrl", SUM(clicks)::bigint, COUNT(DISTINCT email)::bigint
		FROM "EmailClick"
		WHERE "publisherId" = $1
		GROUP BY "destinationUrl"
		ORDER BY SUM(clicks) DESC, "destinationUrl" ASC
		LIMIT $2`, publisherID, topLinksLimit)
	if err != nil {
		return out, err
	}
	for rows.Next() {
		var l LinkStat
		if err := rows.Scan(&l.URL, &l.Clicks, &l.UniqueRecipients); err != nil {
			rows.Close()
			return out, err
		}
		out.Links = append(out.Links, l)
	}
	if err := rows.Err(); err != nil {
		rows.Close()
		return out, err
	}
	rows.Close()

	msgRows, err := db.Query(ctx, `
		SELECT c."messageType", c."messageId",
		       COALESCE(MAX(ni.subject), MAX(a.title), '')::text,
		       SUM(c.clicks)::bigint, COUNT(DISTINCT c.email)::bigint
		FROM "EmailClick" c
		LEFT JOIN "NewsletterIssue" ni
		       ON c."messageType" = 'newsletter_issue' AND ni.id = c."messageId"
		LEFT JOIN "Article" a
		       ON c."messageType" = 'article_release' AND a.id = c."messageId"
		WHERE c."publisherId" = $1
		GROUP BY c."messageType", c."messageId"
		ORDER BY SUM(c.clicks) DESC, c."messageType" ASC, c."messageId" ASC
		LIMIT 100`, publisherID)
	if err != nil {
		return out, err
	}
	for msgRows.Next() {
		var m MessageStat
		if err := msgRows.Scan(&m.MessageType, &m.MessageID, &m.Title, &m.Clicks, &m.UniqueRecipients); err != nil {
			msgRows.Close()
			return out, err
		}
		out.Messages = append(out.Messages, m)
	}
	if err := msgRows.Err(); err != nil {
		msgRows.Close()
		return out, err
	}
	msgRows.Close()
	return out, nil
}

// GlobalClickStats agrège les clics de la plateforme depuis `since` (console
// admin) : totaux et liens les plus cliqués.
func GlobalClickStats(ctx context.Context, db DBTX, since time.Time, limit int) (GlobalStats, error) {
	out := GlobalStats{TopLinks: []LinkStat{}}
	if db == nil {
		return out, errors.New("base de données indisponible")
	}
	if limit <= 0 || limit > 100 {
		limit = 10
	}
	if err := db.QueryRow(ctx, `
		SELECT COALESCE(SUM(clicks), 0)::bigint, COUNT(DISTINCT email)::bigint
		FROM "EmailClick"
		WHERE "lastClickedAt" >= $1`, since,
	).Scan(&out.Clicks, &out.UniqueRecipients); err != nil {
		return out, err
	}
	rows, err := db.Query(ctx, `
		SELECT "destinationUrl", SUM(clicks)::bigint, COUNT(DISTINCT email)::bigint
		FROM "EmailClick"
		WHERE "lastClickedAt" >= $1
		GROUP BY "destinationUrl"
		ORDER BY SUM(clicks) DESC, "destinationUrl" ASC
		LIMIT $2`, since, limit)
	if err != nil {
		return out, err
	}
	defer rows.Close()
	for rows.Next() {
		var l LinkStat
		if err := rows.Scan(&l.URL, &l.Clicks, &l.UniqueRecipients); err != nil {
			return out, err
		}
		out.TopLinks = append(out.TopLinks, l)
	}
	if err := rows.Err(); err != nil {
		return out, err
	}
	return out, nil
}

// Pool vérifie au passage que le pool de production satisfait DBTX.
var _ DBTX = (*pgxpool.Pool)(nil)
