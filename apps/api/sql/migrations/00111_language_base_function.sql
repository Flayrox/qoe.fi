-- +goose Up
SET lock_timeout = '2s';

-- Normalisation BCP-47 canonique pour les comparaisons de langue en SQL.
-- Le pendant Go est language.Base : trim, minuscule, `_` → `-`, puis
-- sous-étiquette avant le premier tiret. Une seule fonction pour le prédicat
-- d'éligibilité, la recherche lexicale et la recherche sémantique.
-- +goose StatementBegin
CREATE OR REPLACE FUNCTION language_base(value TEXT) RETURNS TEXT
LANGUAGE sql
IMMUTABLE
PARALLEL SAFE
AS $$
  SELECT lower(split_part(replace(btrim(coalesce(value, '')), '_', '-'), '-', 1));
$$;
-- +goose StatementEnd

-- +goose Down
SET lock_timeout = '2s';

-- +goose StatementBegin
DROP FUNCTION IF EXISTS language_base(TEXT);
-- +goose StatementEnd
