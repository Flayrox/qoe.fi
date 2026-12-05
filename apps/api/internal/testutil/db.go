// Package testutil - helpers de tests d'integration.
//
// Les tests utilisent par defaut un conteneur PostgreSQL ephemere avec
// pgvector. TEST_DATABASE_URL est un mode explicite pour une base de test
// persistante, mais il est refuse si le nom de base ne finit pas par _test.
// Cette barriere empeche les fixtures (TRUNCATE) de viser la base dev.
package testutil

import (
	"context"
	"database/sql"
	"fmt"
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
	_ "github.com/jackc/pgx/v5/stdlib"
	"github.com/pressly/goose/v3"
	"github.com/testcontainers/testcontainers-go"
	"github.com/testcontainers/testcontainers-go/modules/postgres"
	"github.com/testcontainers/testcontainers-go/wait"
)

const migrationsDirName = "sql/migrations"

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

// MustPool est la variante de Pool qui echoue le test si la base ne demarre pas.
func MustPool(tb testing.TB) *pgxpool.Pool {
	tb.Helper()
	p, err := Pool(context.Background())
	if err != nil {
		if os.Getenv("QOE_DB_TESTS_OPTIONAL") != "" {
			tb.Skipf("postgres de test indisponible (QOE_DB_TESTS_OPTIONAL=1) : %v", err)
			return nil
		}
		tb.Fatalf("postgres de test: %v", err)
	}
	return p
}

// TryPool est la variante de Pool qui ne panique jamais : testcontainers
// lève un panic (pas une erreur) quand Docker est indisponible. Retourne
// (nil, err) dans ce cas pour que les TestMain skippent les tests DB tout
// en laissant tourner les tests unitaires purs.
func TryPool(ctx context.Context) (p *pgxpool.Pool, err error) {
	defer func() {
		if r := recover(); r != nil {
			p, err = nil, fmt.Errorf("testcontainers: %v", r)
		}
	}()
	return Pool(ctx)
}

// ClosePool ferme le pool. Les packages existants utilisent Cleanup ci-dessous.
func ClosePool() {
	if pool != nil {
		pool.Close()
		pool = nil
	}
}

func startDatabase(ctx context.Context) (*pgxpool.Pool, error) {
	if url := strings.TrimSpace(os.Getenv("TEST_DATABASE_URL")); url != "" {
		if err := validateTestDatabaseURL(url); err != nil {
			return nil, err
		}
		url, err := withUTCTimezone(url)
		if err != nil {
			return nil, err
		}
		if err := resetSchemaIfRequested(url); err != nil {
			return nil, err
		}
		if err := applyMigrations(url); err != nil {
			return nil, err
		}
		return connect(ctx, url)
	}

	container, err := postgres.Run(ctx,
		"pgvector/pgvector:pg16",
		postgres.WithDatabase("qoe_test"),
		postgres.WithUsername("qoe"),
		postgres.WithPassword("qoe"),
		testcontainers.WithWaitStrategy(
			wait.ForLog("database system is ready to accept connections").
				WithOccurrence(2).WithStartupTimeout(120*time.Second),
		),
	)
	if err != nil {
		return nil, fmt.Errorf("demarrage conteneur postgres: %w", err)
	}

	stopContainer := func() {
		_ = container.Terminate(context.Background())
	}
	url, err := container.ConnectionString(ctx, "sslmode=disable")
	if err != nil {
		stopContainer()
		return nil, fmt.Errorf("connection string: %w", err)
	}
	url, err = withUTCTimezone(url)
	if err != nil {
		stopContainer()
		return nil, err
	}
	if err := applyMigrations(url); err != nil {
		stopContainer()
		return nil, err
	}
	p, err := connect(ctx, url)
	if err != nil {
		stopContainer()
		return nil, err
	}

	stopOnce := sync.OnceFunc(stopContainer)
	tcStop = append(tcStop, func() { stopOnce() })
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

// resetSchemaIfRequested repart d'un schéma public vide quand
// QOE_TEST_DB_RESET=1. Sur une base de test persistante (mode
// TEST_DATABASE_URL, `pnpm test:api`), plusieurs packages insèrent des ids
// fixes sans nettoyer : sans reset, le deuxième run échoue en 23505/23503
// alors que le code est sain. La barrière `_test` garantit qu'on ne vise
// jamais la base de dev. Coût : une passe de migrations par package.
func resetSchemaIfRequested(url string) error {
	if strings.TrimSpace(os.Getenv("QOE_TEST_DB_RESET")) == "" {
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

// tcStop contient les fonctions d'arret des conteneurs ephemeres.
var tcStop []func()

// Cleanup stoppe les conteneurs demarres par Pool.
func Cleanup() {
	for _, stop := range tcStop {
		stop()
	}
	tcStop = nil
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
