// Package testutil - helpers de tests d'integration.
//
// Les tests utilisent par defaut le PostgreSQL de test local provisionne par
// `pnpm db:local:start` (127.0.0.1:55432, base qoe_test, pgvector).
// TEST_DATABASE_URL reste le mode CI/base distante, mais il est refuse si le
// nom de base ne finit pas par _test : cette barriere empeche les fixtures
// (TRUNCATE) de viser la base dev.
//
// Aucune indisponibilite n'est skippee : le harnais echoue avec la commande a
// lancer. Les paquets qui n'ont pas besoin de base n'appellent simplement pas
// Pool/MustPool.
package testutil

import (
	"context"
	"database/sql"
	"fmt"
	"log"
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	_ "github.com/jackc/pgx/v5/stdlib"
	"github.com/pressly/goose/v3"
)

const migrationsDirName = "sql/migrations"

// DefaultTestDatabaseURL est le DSN du cluster local cree par
// scripts/db-local.sh. Il ne vise jamais la base de dev.
const DefaultTestDatabaseURL = "postgresql://qoe@127.0.0.1:55432/qoe_test?sslmode=disable"

// ServerURL retourne le serveur PostgreSQL de test : TEST_DATABASE_URL s'il
// est pose, sinon le cluster local documente dans docs/DEVELOPMENT.md.
func ServerURL() string {
	if raw := strings.TrimSpace(os.Getenv("TEST_DATABASE_URL")); raw != "" {
		return raw
	}
	return DefaultTestDatabaseURL
}

var dbSeq atomic.Int64

// actionable ajoute la commande de provisionnement a toute erreur de
// connexion/migration : un test qui echoue doit dire quoi lancer.
func actionable(err error) error {
	return fmt.Errorf("%w\n  → lancez `pnpm db:local:start` à la racine du dépôt, ou définissez TEST_DATABASE_URL vers une base *_test", err)
}

var (
	poolOnce sync.Once
	pool     *pgxpool.Pool
	poolErr  error
)

// Pool retourne le pool PostgreSQL de test, partage pendant le processus.
func Pool(ctx context.Context) (*pgxpool.Pool, error) {
	poolOnce.Do(func() {
		pool, poolErr = startDatabase(ctx)
	})
	return pool, poolErr
}

// MustPool est la variante de Pool qui echoue le test si la base ne demarre
// pas. Aucun skip, meme avec une variable d'environnement.
func MustPool(tb testing.TB) *pgxpool.Pool {
	tb.Helper()
	p, err := Pool(context.Background())
	if err != nil {
		tb.Fatalf("PostgreSQL de test indisponible : %v", err)
	}
	return p
}

// MustPoolMain est l'equivalent pour TestMain, qui n'a pas de *testing.T.
// Il termine le binaire de test avec un message actionnable si la base est
// absente : un paquet qui depend de PostgreSQL ne peut plus passer en skip.
func MustPoolMain() *pgxpool.Pool {
	p, err := Pool(context.Background())
	if err != nil {
		log.Fatalf("PostgreSQL de test indisponible : %v", err)
	}
	return p
}

// NewDatabase cree une base neuve et jetable sur le serveur de test, pour les
// suites qui doivent partir d'un schema vierge (migrations goose, down/up).
// La base est supprimee a la fin du test.
func NewDatabase(tb testing.TB) string {
	tb.Helper()
	base := ServerURL()
	if err := validateTestDatabaseURL(base); err != nil {
		tb.Fatalf("base de test jetable : %v", err)
	}
	name := fmt.Sprintf("qoe_tmp_%d_%d_test", os.Getpid(), dbSeq.Add(1))
	ctx := context.Background()
	admin, err := pgx.Connect(ctx, base)
	if err != nil {
		tb.Fatalf("PostgreSQL de test indisponible : %v", actionable(err))
	}
	defer admin.Close(ctx)
	if _, err := admin.Exec(ctx, `CREATE DATABASE `+pgx.Identifier{name}.Sanitize()); err != nil {
		tb.Fatalf("création de la base jetable %s : %v", name, err)
	}

	u, err := url.Parse(base)
	if err != nil {
		tb.Fatalf("URL de test invalide : %v", err)
	}
	u.Path = "/" + name

	tb.Cleanup(func() {
		cleanupCtx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
		defer cancel()
		conn, err := pgx.Connect(cleanupCtx, base)
		if err != nil {
			tb.Logf("nettoyage base jetable %s : %v", name, err)
			return
		}
		defer conn.Close(cleanupCtx)
		if _, err := conn.Exec(cleanupCtx, `DROP DATABASE IF EXISTS `+pgx.Identifier{name}.Sanitize()+` WITH (FORCE)`); err != nil {
			tb.Logf("nettoyage base jetable %s : %v", name, err)
		}
	})
	return u.String()
}

// ClosePool ferme le pool. Les packages existants utilisent Cleanup ci-dessous.
func ClosePool() {
	if pool != nil {
		pool.Close()
		pool = nil
	}
}

func startDatabase(ctx context.Context) (*pgxpool.Pool, error) {
	rawURL := ServerURL()
	if err := validateTestDatabaseURL(rawURL); err != nil {
		return nil, err
	}
	url, err := withUTCTimezone(rawURL)
	if err != nil {
		return nil, err
	}
	// Sur le cluster local jetable, chaque paquet repart d'un schéma vide :
	// les ids fixes des fixtures ne collisionnent pas d'un run à l'autre.
	// Avec TEST_DATABASE_URL (CI/base partagée), le reset reste explicite.
	isLocal := strings.TrimSpace(os.Getenv("TEST_DATABASE_URL")) == ""
	if err := resetSchemaIfRequested(url, isLocal); err != nil {
		return nil, actionable(err)
	}
	if err := applyMigrations(url); err != nil {
		return nil, actionable(err)
	}
	p, err := connect(ctx, url)
	if err != nil {
		return nil, actionable(err)
	}
	return p, nil
}

// withUTCTimezone fixe la session PostgreSQL en UTC. Les colonnes
// temporelles applicatives sont des TIMESTAMP(3) sans fuseau qui stockent des
// instants UTC ; sans ce réglage, `now()` est interprété dans le fuseau du
// serveur et une publication programmée peut être vue comme due en avance.
// Fonction pure, testée sans base.
func withUTCTimezone(rawURL string) (string, error) {
	if _, err := pgxpool.ParseConfig(rawURL); err != nil {
		return "", fmt.Errorf("URL base de test invalide: %w", err)
	}
	u, err := url.Parse(rawURL)
	if err != nil {
		return "", fmt.Errorf("URL base de test invalide: %w", err)
	}
	// DSN mot-clé libpq (host=… dbname=…) : on ajoute le paramètre tel quel.
	if u.Scheme == "" {
		return rawURL + " timezone=UTC", nil
	}
	q := u.Query()
	q.Set("timezone", "UTC")
	u.RawQuery = q.Encode()
	return u.String(), nil
}

// validateTestDatabaseURL refuse les bases qui ne sont pas explicitement des
// bases de test. Cette fonction est pure pour pouvoir etre testee sans Docker.
func validateTestDatabaseURL(rawURL string) error {
	cfg, err := pgxpool.ParseConfig(rawURL)
	if err != nil {
		return fmt.Errorf("TEST_DATABASE_URL invalide: %w", err)
	}
	database := strings.ToLower(strings.TrimSpace(cfg.ConnConfig.Database))
	if database == "" {
		return fmt.Errorf("TEST_DATABASE_URL doit contenir un nom de base")
	}
	if !strings.HasSuffix(database, "_test") {
		return fmt.Errorf("TEST_DATABASE_URL refusee: la base %q ne finit pas par _test; la base dev est protegee", database)
	}
	return nil
}

// resetSchemaIfRequested repart d'un schéma public vide sur le cluster local
// (force=true) ou quand QOE_TEST_DB_RESET=1. Plusieurs packages insèrent des
// ids fixes sans nettoyer : sans reset, un deuxième run échoue en 23505/23503
// alors que le code est sain. La barrière `_test` garantit qu'on ne vise
// jamais la base de dev. Coût : une passe de migrations par package ; avec
// TEST_DATABASE_URL (CI/base partagée), le reset reste explicite.
func resetSchemaIfRequested(url string, force bool) error {
	if !force && strings.TrimSpace(os.Getenv("QOE_TEST_DB_RESET")) == "" {
		return nil
	}
	db, err := sql.Open("pgx", url)
	if err != nil {
		return fmt.Errorf("ouverture base de test: %w", err)
	}
	defer db.Close()
	if _, err := db.Exec(`DROP SCHEMA IF EXISTS public CASCADE; CREATE SCHEMA public;`); err != nil {
		return fmt.Errorf("reset schema: %w", err)
	}
	return nil
}

func applyMigrations(url string) error {
	db, err := sql.Open("pgx", url)
	if err != nil {
		return fmt.Errorf("ouverture base de test: %w", err)
	}
	defer db.Close()
	db.SetMaxOpenConns(1)
	db.SetMaxIdleConns(1)
	if err := db.Ping(); err != nil {
		return fmt.Errorf("ping base de test: %w", err)
	}
	dir, err := MigrationsDir()
	if err != nil {
		return err
	}
	if err := goose.SetDialect("postgres"); err != nil {
		return fmt.Errorf("dialecte goose: %w", err)
	}
	if err := goose.Up(db, dir); err != nil {
		return fmt.Errorf("migrations goose: %w", err)
	}
	return nil
}

// Cleanup ferme le pool partage en fin de TestMain. Le cluster local n'est
// pas arrete : il est partage entre les paquets et gere par db-local.sh.
func Cleanup() {
	ClosePool()
}

// MigrationsDir retourne le dossier des migrations goose, trouvé en remontant
// depuis le répertoire de travail. Exporté pour que les tests d'un paquet qui
// pilote lui-même goose (up/down ciblé, base jetable par test) appliquent
// exactement les mêmes migrations que la base de test partagée.
func MigrationsDir() (string, error) {
	dir, err := os.Getwd()
	if err != nil {
		return "", fmt.Errorf("getwd: %w", err)
	}
	for {
		candidate := filepath.Join(dir, migrationsDirName)
		if _, err := os.Stat(candidate); err == nil {
			return candidate, nil
		}
		parent := filepath.Dir(dir)
		if parent == dir {
			break
		}
		dir = parent
	}
	return "", fmt.Errorf("migrations introuvables depuis %s", dir)
}

func connect(ctx context.Context, url string) (*pgxpool.Pool, error) {
	cfg, err := pgxpool.ParseConfig(url)
	if err != nil {
		return nil, fmt.Errorf("parse base de test: %w", err)
	}
	cfg.MaxConns = 4
	// Même fuseau que l'application : les TIMESTAMP stockent des instants UTC.
	cfg.ConnConfig.RuntimeParams["timezone"] = "UTC"
	pool, err := pgxpool.NewWithConfig(ctx, cfg)
	if err != nil {
		return nil, fmt.Errorf("creation pool: %w", err)
	}
	if err := pool.Ping(ctx); err != nil {
		pool.Close()
		return nil, fmt.Errorf("ping pool: %w", err)
	}
	return pool, nil
}
