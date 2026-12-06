package creator

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"io"
	"log"
	"net/http"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/qoefi/api/internal/middleware"
	"github.com/qoefi/api/internal/modules/mediaassets"
	"github.com/qoefi/api/internal/netguard"
	"github.com/qoefi/api/internal/response"
	"github.com/qoefi/api/internal/supastorage"
)

// maxMediaBytes borne la taille des uploads (10 Mo — couvertures/corps).
const maxMediaBytes = 10 << 20

// WithMediaUpload injecte le client de stockage + le registre d'assets
// (upload d'images créateur). Nil-safe : sans eux, POST /v1/creator/media
// répond 503 explicite plutôt que de planter.
func (h *Handler) WithMediaUpload(storage *supastorage.Client, assets *mediaassets.Service) *Handler {
	h.mediaStorage = storage
	h.mediaAssets = assets
	return h
}

// WithMediaCDNBase fixe l'origine CDN publique des URLs retournées
// (ex: https://cdn.qoe.fi). Vide = URL Supabase brute.
func (h *Handler) WithMediaCDNBase(base string) *Handler {
	h.mediaCDNBase = base
	return h
}

// apiMediaUpload — POST /v1/creator/media (scope WRITE) : upload une image
// (multipart champ `file` ou body brut) vers Supabase Storage, l'enregistre
// dans la médiathèque (dédoublonnage SHA-256) et retourne l'URL publique.
// Réponse : 201 {id, url, sha256, storagePath, mimeType, sizeBytes, targetType}.
// writeMediaAssetError mappe un refus du registre média (validation, quota,
// throttle) sans fuiter l'erreur interne.
func (h *Handler) writeMediaAssetError(w http.ResponseWriter, err error) {
	var verr mediaassets.ValidationError
	switch {
	case errors.As(err, &verr):
		response.BadRequest(w, verr.Msg)
	case errors.Is(err, mediaassets.ErrThrottled):
		w.Header().Set("Retry-After", "3600")
		response.Error(w, http.StatusTooManyRequests, "Trop d'uploads, réessayez plus tard")
	case errors.Is(err, mediaassets.ErrQuotaExceeded):
		response.Error(w, http.StatusRequestEntityTooLarge, "Quota de stockage dépassé")
	default:
		log.Printf("[creator] media asset: %v", err)
		response.Internal(w)
	}
}

func (h *Handler) apiMediaUpload(w http.ResponseWriter, r *http.Request) {
	if h.mediaStorage == nil || h.mediaAssets == nil {
		response.Error(w, http.StatusServiceUnavailable, "Upload d'images non configuré")
		return
	}
	userID, _ := middleware.UserID(r.Context())
	if userID == "" {
		response.Unauthorized(w, "Authentification requise")
		return
	}

	// Lecture du fichier : multipart (champ `file`) ou body brut (curl --data-binary).
	var (
		data []byte
		err  error
	)
	headerCT := strings.TrimSpace(strings.Split(r.Header.Get("Content-Type"), ";")[0])
	if strings.HasPrefix(headerCT, "multipart/form-data") {
		if err := r.ParseMultipartForm(maxMediaBytes); err != nil {
			response.BadRequest(w, "Formulaire invalide ou fichier trop volumineux (max 10 Mo)")
			return
		}
		file, _, ferr := r.FormFile("file")
		if ferr != nil {
			response.BadRequest(w, "Champ `file` manquant")
			return
		}
		defer file.Close()
		data, err = io.ReadAll(io.LimitReader(file, maxMediaBytes+1))
		if err != nil {
			response.BadRequest(w, "Lecture du fichier impossible")
			return
		}
	} else {
		data, err = io.ReadAll(io.LimitReader(r.Body, maxMediaBytes+1))
		if err != nil {
			response.BadRequest(w, "Lecture du fichier impossible")
			return
		}
	}

	if len(data) == 0 {
		response.BadRequest(w, "Fichier vide")
		return
	}
	if len(data) > maxMediaBytes {
		response.BadRequest(w, "Fichier trop volumineux (max 10 Mo)")
		return
	}
	contentType, ext, ok := netguard.SniffImageMIME(data)
	if !ok {
		response.BadRequest(w, "Type de fichier non supporté ou contenu invalide (jpeg, png, gif, webp, avif)")
		return
	}

	// Dédoublonnage CAS AVANT upload : un contenu déjà connu est réutilisé
	// sans pousser un nouvel objet au storage (anti-saturation du bucket —
	// le path unique timestampé ci-dessous créerait sinon un doublon).
	sum := sha256.Sum256(data)
	hexSum := hex.EncodeToString(sum[:])
	ctx := r.Context()
	if existing, err := h.mediaAssets.GetBySha256(ctx, userID, hexSum); err == nil {
		response.Created(w, map[string]any{
			"id":          existing.ID,
			"url":         existing.Url,
			"sha256":      hexSum,
			"storagePath": existing.StoragePath,
			"mimeType":    existing.MimeType,
			"sizeBytes":   existing.SizeBytes,
			"targetType":  string(existing.TargetType),
			"deduped":     true,
		})
		return
	} else if !errors.Is(err, pgx.ErrNoRows) {
		log.Printf("[creator] media dedup: %v", err)
		response.Internal(w)
		return
	}

	// Préflight AVANT l'écriture storage : sans lui, un client qui contourne
	// le preflight Next pouvait pousser des objets puis échouer au quota, en
	// laissant des orphelins facturables dans le bucket.
	if _, err := h.mediaAssets.Preflight(ctx, userID, mediaassets.PreflightInput{
		SizeBytes:  int32(len(data)),
		MimeType:   contentType,
		TargetType: "ARTICLE_COVER",
		Sha256:     hexSum,
	}); err != nil {
		h.writeMediaAssetError(w, err)
		return
	}

	// Chemin serveur, jamais client : creator/{userID}/{timestamp}-{hash}.{ext}.
	path := fmt.Sprintf("creator/%s/%d-%s.%s", userID, time.Now().UnixMilli(), hexSum[:12], ext)

	url, err := h.mediaStorage.Upload(ctx, "articles-media", path, contentType, bytes.NewReader(data))
	if err != nil {
		log.Printf("[creator] media upload: %v", err)
		response.Error(w, http.StatusBadGateway, "Échec de l'upload vers le stockage")
		return
	}
	// Réécriture CDN : les consommateurs reçoivent l'URL publique canonique,
	// identique à celle des routes d'upload Next.js.
	url = h.mediaStorage.PublicURL("articles-media", path, h.mediaCDNBase)

	asset, err := h.mediaAssets.RegisterAsset(ctx, userID, mediaassets.RegisterInput{
		Sha256:      hexSum,
		Url:         url,
		StoragePath: path,
		Bucket:      "articles-media",
		MimeType:    contentType,
		SizeBytes:   int32(len(data)),
		TargetType:  "ARTICLE_COVER",
	})
	if err != nil {
		// L'objet est déjà dans le bucket : le retirer si le registre refuse
		// (quota, course concurrente) pour ne pas laisser d'orphelin.
		cleanupCtx, cancel := context.WithTimeout(context.WithoutCancel(ctx), 5*time.Second)
		if derr := h.mediaStorage.Delete(cleanupCtx, "articles-media", path); derr != nil {
			log.Printf("[creator] media cleanup %s: %v", path, derr)
		}
		cancel()
		h.writeMediaAssetError(w, err)
		return
	}

	response.Created(w, map[string]any{
		"id":          asset.ID,
		"url":         url,
		"sha256":      hexSum,
		"storagePath": path,
		"mimeType":    contentType,
		"sizeBytes":   len(data),
		"targetType":  "ARTICLE_COVER",
	})
}
