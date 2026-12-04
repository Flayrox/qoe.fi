-- +goose Up
SET lock_timeout = '2s';

-- Suppression de la table legacy "ArticleComment" (chantier graphe de contenu).
-- Les commentaires d'articles vivent dans "Post" ("rootArticleId") depuis 00097,
-- et "Notification"."commentId" pointe déjà sur "Post".
-- Numéro 00109 (et non 00100 réservé dans CONTENT-GRAPH-PLAN.md) car
-- cmd/migrate exécute goose.Up sans WithAllowMissing() et la base est déjà
-- en version 108 (00108_post_language.sql).
DROP TABLE IF EXISTS "ArticleComment";

-- +goose Down
SET lock_timeout = '2s';

CREATE TABLE IF NOT EXISTS "ArticleComment" (
    "id" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "articleId" TEXT NOT NULL,
    "authorId" UUID NOT NULL,
    "parentId" TEXT,

    CONSTRAINT "ArticleComment_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "ArticleComment_articleId_createdAt_idx" ON "ArticleComment"("articleId", "createdAt");
CREATE INDEX IF NOT EXISTS "ArticleComment_articleId_parentId_createdAt_idx" ON "ArticleComment"("articleId", "parentId", "createdAt");
CREATE INDEX IF NOT EXISTS "ArticleComment_authorId_idx" ON "ArticleComment"("authorId");
CREATE INDEX IF NOT EXISTS "ArticleComment_parentId_idx" ON "ArticleComment"("parentId");

ALTER TABLE "ArticleComment" ADD CONSTRAINT "ArticleComment_articleId_fkey" FOREIGN KEY ("articleId") REFERENCES "Article"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ArticleComment" ADD CONSTRAINT "ArticleComment_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ArticleComment" ADD CONSTRAINT "ArticleComment_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "ArticleComment"("id") ON DELETE CASCADE ON UPDATE CASCADE;
