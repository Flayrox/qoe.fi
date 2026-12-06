// cmd/migrate - executable de migrations (goose).
//
// Usage : qoe-migrate [-dir sql/migrations] [--allow-destructive] [commande]
//
// Commandes :
//
//	up            applique les migrations en attente (defaut)
//	up-to N       applique jusqu'a la version N incluse
//	down          annule la derniere migration (destructif)
//	down-to 0     annule tout (destructif)
//	status        liste les migrations appliquees / en attente
//	version       version courante
//
// Connexion : DATABASE_URL.
// Les migrations vivent dans apps/api/sql/migrations/*.sql.
package main

import (
	"database/sql"
	"flag"
	"fmt"
	"log"
	"net/url"
	"os"
	"path/filepath"
	"strconv"
	"strings"

	_ "github.com/jackc/pgx/v5/stdlib" // driver postgres pour database/sql
	"github.com/pressly/goose/v3"
)

// loadEnvFile lit `apps/api/.env` quand DATABASE_URL n'est pas déjà exporté.
//
// Sans cela, `pnpm db:migrate` (qui lance simplement `go run ./cmd/migrate up`)
// échouait avec « DATABASE_URL non definie » : le processus Go ne lit aucun
// fichier d'environnement, contrairement à Next.js. Les variables déjà
// présentes dans le processus restent prioritaires (en CI/prod, l'environnement
// réel gagne toujours).
func loadEnvFile() {
	if strings.TrimSpace(os.Getenv("DATABASE_URL")) != "" {
		return
	}
	candidates := []string{".env"}
	if exe, err := os.Executable(); err == nil {
		candidates = append(candidates, filepath.Join(filepath.Dir(exe), "..", ".env"))
	}
	for _, path := range candidates {
		raw, err := os.ReadFile(path)
		if err != nil {
			continue
		}
		for _, line := range strings.Split(string(raw), "\n") {
			trimmed := strings.TrimSpace(strings.TrimSuffix(line, "\r"))
			if trimmed == "" || strings.HasPrefix(trimmed, "#") {
				continue
			}
			key, value, found := strings.Cut(trimmed, "=")
			if !found {
				continue
			}
			key = strings.TrimSpace(strings.TrimPrefix(key, "export "))
			value = strings.TrimSpace(value)
			value = strings.Trim(value, "\"'")
			if key == "" || os.Getenv(key) != "" {
				continue
			}
			_ = os.Setenv(key, value)
		}
		if strings.TrimSpace(os.Getenv("DATABASE_URL")) != "" {
			return
		}
	}
}

func main() {
	loadEnvFile()

	dir := flag.String("dir", "sql/migrations", "repertoire des migrations SQL")
	allowDestructive := flag.Bool("allow-destructive", false, "autorise down/down-to uniquement sur une base *_test")
	flag.Parse()

	dsn := strings.TrimSpace(os.Getenv("DATABASE_URL"))
	if dsn == "" {
		log.Fatal("DATABASE_URL non definie (ex: postgresql://user:pass@host:5432/db)")
	}

	command := "up"
	if flag.NArg() > 0 {
		command = flag.Arg(0)
	}
	if isDestructive(command) {
		if !*allowDestructive {
			log.Fatalf("migration %q refusee sans --allow-destructive; la base dev ne doit jamais etre detruite", command)
		}
		if err := validateDestructiveDatabase(dsn); err != nil {
			log.Fatal(err)
		}
	}

	db, err := sql.Open("pgx", dsn)
	if err != nil {
		// Le driver peut recopier le DSN (mot de passe) dans son erreur.
		log.Fatalf("ouverture base: %T", err)
	}
	defer db.Close()
	if err := db.Ping(); err != nil {
		log.Fatalf("connexion base: %v", err)
	}

	if err := goose.SetDialect("postgres"); err != nil {
		log.Fatalf("dialecte: %v", err)
	}

	switch command {
	case "up":
		err = goose.Up(db, *dir)
	case "up-to":
		n := mustVersion(flag.Arg(1))
		err = goose.UpTo(db, *dir, n)
	case "down":
		err = goose.Down(db, *dir)
	case "down-to":
		n := mustVersion(flag.Arg(1))
		err = goose.DownTo(db, *dir, n)
	case "status":
		err = goose.Status(db, *dir)
	case "version":
		var v int64
		v, err = goose.GetDBVersion(db)
		if err == nil {
			log.Printf("version courante : %d", v)
		}
	default:
		log.Fatalf("commande inconnue %q (up | up-to | down | down-to | status | version)", command)
	}
	if err != nil {
		log.Fatalf("migrations (%s): %v", command, err)
	}
	log.Printf("migrations %q : OK", command)
}

func isDestructive(command string) bool {
	return command == "down" || command == "down-to"
}

func validateDestructiveDatabase(rawDSN string) error {
	parsed, err := url.Parse(rawDSN)
	if err != nil {
		// Ne pas recopier l'URL (mot de passe) dans l'erreur de démarrage.
		return fmt.Errorf("DATABASE_URL invalide (%T)", err)
	}
	database := strings.TrimPrefix(parsed.Path, "/")
	if database == "" || !strings.HasSuffix(strings.ToLower(database), "_test") {
		return fmt.Errorf("operation destructive refusee: la base %q n'est pas une base *_test", database)
	}
	return nil
}

func mustVersion(v string) int64 {
	n, err := parseVersion(v)
	if err != nil {
		log.Fatalf("version invalide %q", v)
	}
	return n
}

// parseVersion parse une version de migration (séparé pour être testable).
func parseVersion(v string) (int64, error) {
	return strconv.ParseInt(v, 10, 64)
}
