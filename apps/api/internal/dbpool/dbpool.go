// Package dbpool fournit le pool de connexions PostgreSQL (pgx).
package dbpool

import (
	"context"
	"fmt"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

// New crée et valide un pool pgx calibré pour un VPS.
func New(ctx context.Context, url string, poolSize int32) (*pgxpool.Pool, error) {
	cfg, err := newConfig(url, poolSize)
	if err != nil {
		return nil, err
	}

	pool, err := pgxpool.NewWithConfig(ctx, cfg)
	if err != nil {
		return nil, fmt.Errorf("create pool: %w", err)
	}

	pingCtx, cancel := context.WithTimeout(ctx, 10*time.Second)
	defer cancel()
	if err := pool.Ping(pingCtx); err != nil {
		pool.Close()
		return nil, fmt.Errorf("ping postgres: %w", err)
	}

	return pool, nil
}

// newConfig construit la configuration du pool. Séparé de New pour être
// vérifiable sans base (fuseau de session, timeouts, mode PgBouncer).
func newConfig(url string, poolSize int32) (*pgxpool.Config, error) {
	if url == "" {
		return nil, fmt.Errorf("DATABASE_URL est vide")
	}

	cfg, err := pgxpool.ParseConfig(url)
	if err != nil {
		// L'erreur pgx peut citer l'URL complète, donc le mot de passe, et ce
		// message finit dans les logs de démarrage. On ne garde que le type.
		return nil, fmt.Errorf("parse DATABASE_URL: configuration invalide (%T)", err)
	}

	// `PG_POOL_SIZE` peut descendre à 1 sur un VPS à budget de connexions serré :
	// une réserve d'inactivité fixée à 2 dépasserait alors le maximum du pool
	// (configuration contradictoire). La réserve suit donc le plafond, et une
	// valeur nulle/négative laisse le défaut de pgxpool.
	if poolSize > 0 {
		cfg.MaxConns = poolSize
	}
	cfg.MinConns = min(int32(2), cfg.MaxConns)
	cfg.MaxConnLifetime = time.Hour
	cfg.MaxConnIdleTime = 30 * time.Minute
	// pgxpool gère le health check ; on calibre aussi les timeouts.
	cfg.ConnConfig.ConnectTimeout = 10 * time.Second

	// Les colonnes temporelles applicatives sont des TIMESTAMP(3) sans fuseau
	// qui stockent des instants UTC, alors que `now()` rend un timestamptz
	// interprété dans le fuseau de session. Sans session UTC, un article
	// programmé à +1 h UTC paraît dû en Europe/Paris (UTC+1) et le
	// planificateur le publie jusqu'à une heure en avance. `timezone` est un
	// paramètre de démarrage accepté par PgBouncer (mode transaction).
	cfg.ConnConfig.RuntimeParams["timezone"] = "UTC"

	// Compatibilité PgBouncer / Supabase transaction pooler :
	// Désactive le cache de prepared statements nommés ("stmtcache_...") qui échoue
	// en mode transaction (SQLSTATE 26000).
	cfg.ConnConfig.DefaultQueryExecMode = pgx.QueryExecModeExec
	cfg.ConnConfig.StatementCacheCapacity = 0

	// Garde-fous anti-saturation DB : aucune requête pathologique (> 10 s) ni
	// transaction abandonnée (> 30 s) ne doit immobiliser le pool ou Postgres.
	// Appliqué via AfterConnect (best-effort) pour rester 100 % compatible avec
	// PgBouncer en mode transaction sans rejeter les paramètres de démarrage.
	cfg.AfterConnect = func(ctx context.Context, conn *pgx.Conn) error {
		tCtx, cancel := context.WithTimeout(ctx, 3*time.Second)
		defer cancel()
		_, _ = conn.Exec(tCtx, "SET statement_timeout = 10000; SET idle_in_transaction_session_timeout = 30000")
		return nil
	}

	return cfg, nil
}
