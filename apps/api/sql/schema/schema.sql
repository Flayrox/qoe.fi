-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateExtension
CREATE EXTENSION IF NOT EXISTS "vector";

-- CreateEnum
CREATE TYPE "ContentVisibility" AS ENUM ('PUBLIC', 'MEMBERS_ONLY', 'PAID_SUBSCRIBERS', 'TIER_SPECIFIC');

-- CreateEnum
CREATE TYPE "SubscriptionStatus" AS ENUM ('ACTIVE', 'PAST_DUE', 'CANCELED', 'UNPAID', 'INCOMPLETE');

-- CreateEnum
CREATE TYPE "PublisherType" AS ENUM ('PERSONAL', 'MEDIA');

-- CreateEnum
CREATE TYPE "Gender" AS ENUM ('FEMALE', 'MALE', 'NON_BINARY', 'OTHER', 'PREFER_NOT_TO_SAY');

-- CreateEnum
CREATE TYPE "AgeRange" AS ENUM ('UNDER_18', 'AGE_18_24', 'AGE_25_34', 'AGE_35_44', 'AGE_45_54', 'AGE_55_64', 'AGE_65_PLUS', 'PREFER_NOT_TO_SAY');

-- CreateEnum
CREATE TYPE "NotificationType" AS ENUM ('LIKE', 'REPOST', 'REPLY', 'COMMENT', 'MENTION', 'FOLLOW', 'MEDIA_INVITE', 'MEDIA_MEMBER_JOINED', 'MEDIA_ARTICLE_PUBLISHED', 'MEDIA_ARTICLE_SUBMITTED', 'MEDIA_ARTICLE_APPROVED', 'MEDIA_ARTICLE_REJECTED', 'ARTICLE_CONTRIBUTOR_INVITED', 'ARTICLE_CONTRIBUTOR_ACCEPTED', 'ARTICLE_CONTRIBUTOR_DECLINED', 'ARTICLE_CONTRIBUTOR_REMOVED', 'SYSTEM_ALERT');

-- CreateEnum
CREATE TYPE "MediaAssetStatus" AS ENUM ('DRAFT_ORPHAN', 'ATTACHED', 'SOFT_DELETED', 'PURGED');

-- CreateEnum
CREATE TYPE "MediaAssetTargetType" AS ENUM ('ARTICLE_COVER', 'ARTICLE_BODY', 'THOUGHT_ATTACHMENT', 'USER_AVATAR', 'USER_BANNER', 'PUBLISHER_LOGO', 'PUBLISHER_BANNER', 'SHARED');

-- CreateEnum
CREATE TYPE "OAuthClientType" AS ENUM ('CONFIDENTIAL', 'PUBLIC');

-- CreateEnum
CREATE TYPE "OAuthClientStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED', 'REVOKED');

-- CreateTable
CREATE TABLE "SystemConfig" (
    "key" TEXT NOT NULL,
    "value" TEXT NOT NULL,
    "description" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SystemConfig_pkey" PRIMARY KEY ("key")
);

-- CreateTable
CREATE TABLE "RegistrationAllowlist" (
    "email" TEXT NOT NULL,
    "note" TEXT,
    "invitedBy" TEXT,
    "usedAt" TIMESTAMP(3),
    "usedBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RegistrationAllowlist_pkey" PRIMARY KEY ("email")
);

-- CreateTable
CREATE TABLE "User" (
    "id" UUID NOT NULL,
    "email" TEXT NOT NULL,
    "username" TEXT,
    "name" TEXT,
    "role" TEXT NOT NULL DEFAULT 'user',
    "isCertified" BOOLEAN NOT NULL DEFAULT false,
    "isShadowbanned" BOOLEAN NOT NULL DEFAULT false,
    "shadowbanReason" TEXT,
    "shadowbanUntil" TIMESTAMP(3),
    "shadowbanReviewAt" TIMESTAMP(3),
    "isSuspended" BOOLEAN NOT NULL DEFAULT false,
    "suspendReason" TEXT,
    "forceStandardTheme" BOOLEAN NOT NULL DEFAULT false,
    "onboardingText" TEXT,
    "logoUrl" TEXT,
    "publisherId" TEXT,
    "advancedSettingsMode" BOOLEAN NOT NULL DEFAULT false,
    "hasCompletedOnboarding" BOOLEAN NOT NULL DEFAULT false,
    "apiAccessStatus" TEXT NOT NULL DEFAULT 'none',
    "apiGrants" TEXT[] NOT NULL DEFAULT '{}',
    "apiApplicationReason" TEXT,
    "walletBalanceCents" INTEGER NOT NULL DEFAULT 0,
    "gender" "Gender",
    "ageRange" "AgeRange",
    "countryCode" TEXT,
    "languageCode" TEXT,
    "readingLanguages" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    "demographicsUpdatedAt" TIMESTAMP(3),
    "pronouns" TEXT,
    "phoneNumber" TEXT,
    "phoneVerifiedAt" TIMESTAMP(3),
    "stripeCustomerId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "embedding" vector(512),
    "lastSeenAt" TIMESTAMP(3),

    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Recommendation" (
    "id" TEXT NOT NULL,
    "recommenderId" TEXT NOT NULL,
    "recommendedId" TEXT NOT NULL,
    "description" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Recommendation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Tier" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "monthlyPriceCents" INTEGER NOT NULL,
    "yearlyPriceCents" INTEGER,
    "stripePriceIdMonthly" TEXT,
    "stripePriceIdYearly" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "publisherId" TEXT NOT NULL,

    CONSTRAINT "Tier_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MutedWord" (
    "id" TEXT NOT NULL,
    "word" TEXT NOT NULL,
    "userId" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MutedWord_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CapabilityBudget" (
    "id" TEXT NOT NULL,
    "scopeType" TEXT NOT NULL,
    "scopeId" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "window" TIMESTAMP(3) NOT NULL,
    "cap" INTEGER NOT NULL,
    "consumed" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CapabilityBudget_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "CapabilityBudget_cap_check" CHECK ("cap" > 0),
    CONSTRAINT "CapabilityBudget_consumed_check" CHECK ("consumed" >= 0)
);

-- CreateTable
CREATE TABLE "AbuseSignal" (
    "id" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "subjectType" TEXT NOT NULL,
    "subjectId" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "confidence" SMALLINT NOT NULL DEFAULT 50,
    "ruleVersion" TEXT NOT NULL DEFAULT 'v1',
    "observedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AbuseSignal_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "AbuseSignal_confidence_check" CHECK ("confidence" BETWEEN 0 AND 100)
);

-- CreateTable
CREATE TABLE "RiskDecision" (
    "id" TEXT NOT NULL,
    "policy" TEXT NOT NULL,
    "version" TEXT NOT NULL,
    "subjectType" TEXT NOT NULL,
    "subjectId" TEXT NOT NULL,
    "result" TEXT NOT NULL,
    "reasonCodes" TEXT[] NOT NULL DEFAULT '{}',
    "decidedBy" TEXT NOT NULL DEFAULT 'auto',
    "deciderId" TEXT,
    "note" TEXT,
    "expiresAt" TIMESTAMP(3),
    "appealRef" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RiskDecision_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "RiskDecision_result_check" CHECK ("result" IN (
        'allow', 'slow', 'challenge', 'needs_review',
        'limit_distribution', 'pause_sending', 'suspend'
    )),
    CONSTRAINT "RiskDecision_decidedby_check" CHECK ("decidedBy" IN ('auto', 'human'))
);

-- CreateTable
CREATE TABLE "AntiAbuseIncident" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'open',
    "scope" TEXT NOT NULL DEFAULT '',
    "impact" TEXT NOT NULL DEFAULT '',
    "measures" TEXT NOT NULL DEFAULT '',
    "openedBy" TEXT NOT NULL,
    "resolvedBy" TEXT,
    "resolvedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AntiAbuseIncident_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "AntiAbuseIncident_kind_check" CHECK ("kind" IN (
        'account_farm', 'report_raid', 'signup_flood', 'api_abuse',
        'impersonation', 'spam_wave', 'other'
    )),
    CONSTRAINT "AntiAbuseIncident_status_check" CHECK ("status" IN (
        'open', 'contained', 'resolved', 'reopened'
    )),
    CONSTRAINT "AntiAbuseIncident_title_check" CHECK (char_length("title") BETWEEN 5 AND 200)
);

-- CreateTable
CREATE TABLE "Appeal" (
    "id" TEXT NOT NULL,
    "subjectType" TEXT NOT NULL,
    "subjectId" TEXT NOT NULL,
    "decisionId" TEXT,
    "openedBy" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'open',
    "outcome" TEXT,
    "staffNote" TEXT NOT NULL DEFAULT '',
    "decidedBy" TEXT,
    "decidedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Appeal_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "Appeal_status_check" CHECK ("status" IN ('open', 'under_review', 'decided')),
    CONSTRAINT "Appeal_outcome_check" CHECK ("outcome" IS NULL OR "outcome" IN ('upheld', 'overturned')),
    CONSTRAINT "Appeal_decided_check" CHECK (
        ("status" = 'decided' AND "outcome" IS NOT NULL AND "decidedBy" IS NOT NULL AND "decidedAt" IS NOT NULL)
        OR ("status" <> 'decided')
    )
);

-- CreateTable
CREATE TABLE "AppealMessage" (
    "id" TEXT NOT NULL,
    "appealId" TEXT NOT NULL REFERENCES "Appeal"("id") ON DELETE CASCADE,
    "authorId" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AppealMessage_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "AppealMessage_body_check" CHECK (char_length("body") BETWEEN 1 AND 5000)
);

-- CreateTable
CREATE TABLE "SupportTicket" (
    "id" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "subject" TEXT NOT NULL,
    "openedBy" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'open',
    "assignee" TEXT,
    "relatedType" TEXT NOT NULL DEFAULT '',
    "relatedId" TEXT NOT NULL DEFAULT '',
    "staffNote" TEXT NOT NULL DEFAULT '',
    "closedBy" TEXT,
    "closedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SupportTicket_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "SupportTicket_kind_check" CHECK ("kind" IN (
        'account_restricted', 'account_lost', 'content_moderation',
        'api_access', 'import_issue', 'delivery', 'report_issue', 'other'
    )),
    CONSTRAINT "SupportTicket_status_check" CHECK ("status" IN ('open', 'under_review', 'closed')),
    CONSTRAINT "SupportTicket_subject_check" CHECK (char_length("subject") BETWEEN 5 AND 200),
    CONSTRAINT "SupportTicket_closed_check" CHECK (
        ("status" = 'closed' AND "closedBy" IS NOT NULL AND "closedAt" IS NOT NULL)
        OR ("status" <> 'closed')
    )
);

-- CreateTable
CREATE TABLE "SupportMessage" (
    "id" TEXT NOT NULL,
    "ticketId" TEXT NOT NULL REFERENCES "SupportTicket"("id") ON DELETE CASCADE,
    "authorId" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SupportMessage_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "SupportMessage_body_check" CHECK (char_length("body") BETWEEN 1 AND 5000)
);

-- CreateTable
CREATE TABLE "SupportArticle" (
    "id" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "titleFr" TEXT NOT NULL,
    "titleEn" TEXT NOT NULL,
    "bodyFr" TEXT NOT NULL,
    "bodyEn" TEXT NOT NULL,
    "position" INTEGER NOT NULL DEFAULT 0,
    "published" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SupportArticle_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "SupportArticle_slug_unique" UNIQUE ("slug"),
    CONSTRAINT "SupportArticle_slug_check" CHECK ("slug" ~ '^[a-z0-9-]{3,80}$'),
    CONSTRAINT "SupportArticle_title_check" CHECK (
        char_length("titleFr") BETWEEN 5 AND 200 AND char_length("titleEn") BETWEEN 5 AND 200),
    CONSTRAINT "SupportArticle_body_check" CHECK (
        char_length("bodyFr") BETWEEN 1 AND 10000 AND char_length("bodyEn") BETWEEN 1 AND 10000)
);

-- CreateTable
CREATE TABLE "ListenLater" (
    "id" TEXT NOT NULL,
    "userId" UUID NOT NULL REFERENCES "User"(id) ON DELETE CASCADE,
    "articleId" TEXT NOT NULL REFERENCES "Article"(id) ON DELETE CASCADE,
    "position" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ListenLater_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "ListenLater_unique" UNIQUE ("userId", "articleId")
);

-- CreateTable
CREATE TABLE "Ebook" (
    "id" TEXT NOT NULL,
    "ownerId" UUID NOT NULL REFERENCES "User"(id) ON DELETE CASCADE,
    "title" TEXT NOT NULL,
    "author" TEXT NOT NULL DEFAULT '',
    "language" TEXT NOT NULL DEFAULT '',
    "chapters" JSONB NOT NULL DEFAULT '[]'::jsonb,
    "chapterCount" INTEGER NOT NULL DEFAULT 0,
    "cover" BYTEA,
    "coverMime" TEXT,
    "fileSha" TEXT NOT NULL,
    "sizeBytes" INTEGER NOT NULL DEFAULT 0,
    "progressChapter" INTEGER NOT NULL DEFAULT 0,
    "progressPct" SMALLINT NOT NULL DEFAULT 0,
    "progressParagraph" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Ebook_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "Ebook_title_check" CHECK (char_length("title") BETWEEN 1 AND 300),
    CONSTRAINT "Ebook_progress_check" CHECK ("progressChapter" >= 0 AND "progressPct" BETWEEN 0 AND 100),
    CONSTRAINT "Ebook_paragraph_check" CHECK ("progressParagraph" >= 0),
    CONSTRAINT "Ebook_owner_file_unique" UNIQUE ("ownerId", "fileSha")
);

-- CreateTable
CREATE TABLE "EbookNote" (
    "id" TEXT NOT NULL,
    "ebookId" TEXT NOT NULL REFERENCES "Ebook"(id) ON DELETE CASCADE,
    "ownerId" UUID NOT NULL REFERENCES "User"(id) ON DELETE CASCADE,
    "chapterIndex" INTEGER NOT NULL,
    "chapterTitle" TEXT NOT NULL DEFAULT '',
    "excerpt" TEXT NOT NULL DEFAULT '',
    "note" TEXT NOT NULL DEFAULT '',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EbookNote_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "EbookNote_chapter_check" CHECK ("chapterIndex" >= 0),
    CONSTRAINT "EbookNote_excerpt_check" CHECK (char_length("excerpt") <= 1000),
    CONSTRAINT "EbookNote_note_check" CHECK (char_length("note") <= 4000),
    CONSTRAINT "EbookNote_not_empty_check" CHECK (char_length("excerpt") > 0 OR char_length("note") > 0)
);

-- CreateIndex
CREATE INDEX "EbookNote_ebook_idx" ON "EbookNote"("ebookId", "chapterIndex", "createdAt");

-- CreateIndex
CREATE INDEX "EbookNote_owner_idx" ON "EbookNote"("ownerId", "createdAt" DESC);

-- CreateTable
CREATE TABLE "BlockedUser" (
    "id" TEXT NOT NULL,
    "creatorId" UUID NOT NULL,
    "readerId" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BlockedUser_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MutedUser" (
    "id" TEXT NOT NULL,
    "muterId" UUID NOT NULL,
    "mutedId" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MutedUser_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WalletTransaction" (
    "id" TEXT NOT NULL,
    "userId" UUID NOT NULL,
    "amountCents" INTEGER NOT NULL,
    "type" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WalletTransaction_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Subscriber" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "status" "SubscriptionStatus" NOT NULL DEFAULT 'ACTIVE',
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "isPremium" BOOLEAN NOT NULL DEFAULT false,
    "ltvCents" INTEGER NOT NULL DEFAULT 0,
    "receiveArticles" BOOLEAN NOT NULL DEFAULT true,
    "receivePosts" BOOLEAN NOT NULL DEFAULT false,
    "locale" TEXT NOT NULL DEFAULT 'fr',
    "confirmedAt" TIMESTAMP(3),
    "confirmationToken" TEXT,
    "currentPeriodEnd" TIMESTAMP(3),
    "stripeSubscriptionId" TEXT,
    "stripeCustomerId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "publisherId" TEXT NOT NULL,
    "userId" UUID,
    "tierId" TEXT,
    "lastActivityAt" TIMESTAMP(3),
    "inactivityReminderSentAt" TIMESTAMP(3),
    "isPaused" BOOLEAN NOT NULL DEFAULT false,
    "pausedAt" TIMESTAMP(3),
    "pauseReason" TEXT,

    CONSTRAINT "Subscriber_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Follows" (
    "id" TEXT NOT NULL,
    "readerId" UUID NOT NULL,
    "publisherId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Follows_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Bookmark" (
    "id" TEXT NOT NULL,
    "readerId" UUID NOT NULL,
    "articleId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Bookmark_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Highlight" (
    "id" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "note" TEXT,
    "isPublic" BOOLEAN NOT NULL DEFAULT false,
    "isOfficial" BOOLEAN NOT NULL DEFAULT false,
    "quoteOrdinal" INTEGER NOT NULL DEFAULT 0,
    "canonicalStart" INTEGER,
    "canonicalEnd" INTEGER,
    "contentSha" TEXT,
    "upvotesCount" INTEGER NOT NULL DEFAULT 0,
    "readerId" UUID NOT NULL,
    "articleId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Highlight_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AnnotationComment" (
    "id" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "highlightId" TEXT NOT NULL,
    "authorId" UUID NOT NULL,

    CONSTRAINT "AnnotationComment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AnnotationUpvote" (
    "id" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "highlightId" TEXT NOT NULL,
    "userId" UUID NOT NULL,

    CONSTRAINT "AnnotationUpvote_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Letter" (
    "id" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "isPublic" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "senderId" UUID NOT NULL,
    "recipientId" UUID NOT NULL,
    "articleId" TEXT,

    CONSTRAINT "Letter_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SocialLink" (
    "id" TEXT NOT NULL,
    "platform" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "order" INTEGER NOT NULL DEFAULT 0,
    "publisherId" TEXT NOT NULL,

    CONSTRAINT "SocialLink_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Category" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "description" TEXT,
    "publisherId" TEXT NOT NULL,
    "parentId" TEXT,
    "isDefault" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "Category_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "NavigationItem" (
    "id" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "url" TEXT,
    "order" INTEGER NOT NULL DEFAULT 0,
    "isExternal" BOOLEAN NOT NULL DEFAULT false,
    "publisherId" TEXT NOT NULL,
    "parentId" TEXT,

    CONSTRAINT "NavigationItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Article" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "shortCode" TEXT,
    "content" TEXT NOT NULL,
    "draftContent" TEXT,
    "contentSha" TEXT,
    "imageUrl" TEXT,
    "coverAlt" TEXT NOT NULL DEFAULT '',
    "coverDecorative" BOOLEAN NOT NULL DEFAULT false,
    "published" BOOLEAN NOT NULL DEFAULT false,
    "isPremium" BOOLEAN NOT NULL DEFAULT false,
    "visibility" "ContentVisibility" NOT NULL DEFAULT 'PUBLIC',
    "readingTime" INTEGER NOT NULL DEFAULT 5,
    "completionRate" DOUBLE PRECISION NOT NULL DEFAULT 0.0,
    "semanticTags" TEXT[],
    "isEditorPick" BOOLEAN NOT NULL DEFAULT false,
    "allowPublicAnnotations" BOOLEAN NOT NULL DEFAULT true,
    "allowComments" BOOLEAN NOT NULL DEFAULT true,
    "allowDownload" BOOLEAN NOT NULL DEFAULT true,
    "showOnPersonalProfile" BOOLEAN NOT NULL DEFAULT true,
    "originArticleId" TEXT,
    "canonicalType" TEXT NOT NULL DEFAULT 'ORIGINAL',
    "isAuthorSovereignCopy" BOOLEAN NOT NULL DEFAULT false,
    "isClaimed" BOOLEAN NOT NULL DEFAULT true,
    "canonicalUrl" TEXT,
    "scheduledAt" TIMESTAMP(3),
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "publisherId" TEXT NOT NULL,
    "authorId" UUID NOT NULL,
    "categoryId" TEXT,
    "tierId" TEXT,
    "seoTitle" TEXT,
    "seoDescription" TEXT,
    "language" TEXT NOT NULL DEFAULT '',
    "isHiddenByModerator" BOOLEAN NOT NULL DEFAULT false,
    "hiddenByModeratorAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "embedding" vector(512),
    "emailStatus" TEXT NOT NULL DEFAULT 'NOT_SENT',
    "emailSentAt" TIMESTAMP(3),
    "emailSubject" TEXT,
    "emailPreviewText" TEXT,
    "emailSentCount" INTEGER NOT NULL DEFAULT 0,
    "emailFailedCount" INTEGER NOT NULL DEFAULT 0,
    "emailTotalRecipients" INTEGER NOT NULL DEFAULT 0,
    "emailResendCount" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "Article_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "ArticleSlug" (
    "id"          TEXT NOT NULL,
    "articleId"   TEXT NOT NULL,
    "ownerUserId" UUID NOT NULL,
    "slug"        TEXT NOT NULL,
    "createdAt"   TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt"   TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ArticleSlug_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "ArticleSlug_articleId_fkey" FOREIGN KEY ("articleId") REFERENCES "Article"(id) ON UPDATE CASCADE ON DELETE CASCADE,
    CONSTRAINT "ArticleSlug_ownerUserId_fkey" FOREIGN KEY ("ownerUserId") REFERENCES "User"(id) ON UPDATE CASCADE ON DELETE CASCADE,
    CONSTRAINT "ArticleSlug_slug_key" UNIQUE ("slug"),
    CONSTRAINT "ArticleSlug_article_owner_key" UNIQUE ("articleId", "ownerUserId")
);

CREATE INDEX "ArticleSlug_slug_idx" ON "ArticleSlug" ("slug");

CREATE TABLE "ArticleSlugHistory" (
    "id"        TEXT NOT NULL,
    "articleId" TEXT NOT NULL,
    "slug"      TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ArticleSlugHistory_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "ArticleSlugHistory_articleId_fkey" FOREIGN KEY ("articleId") REFERENCES "Article"(id) ON UPDATE CASCADE ON DELETE CASCADE,
    CONSTRAINT "ArticleSlugHistory_slug_key" UNIQUE ("slug")
);

CREATE INDEX "ArticleSlugHistory_slug_idx" ON "ArticleSlugHistory" ("slug");
CREATE INDEX "ArticleSlugHistory_articleId_idx" ON "ArticleSlugHistory" ("articleId");

-- CreateTable
CREATE TABLE "collab_documents" (
    "document_name" TEXT NOT NULL,
    "state" BYTEA NOT NULL,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "collab_documents_pkey" PRIMARY KEY ("document_name")
);

-- CreateTable
CREATE TABLE "ArticleAttribution" (
    "id" TEXT NOT NULL,
    "articleId" TEXT NOT NULL,
    "userId" UUID NOT NULL,
    "role" TEXT NOT NULL DEFAULT 'CO_AUTHOR',
    "order" INTEGER NOT NULL DEFAULT 0,
    "isVisible" BOOLEAN NOT NULL DEFAULT true,
    "consentStatus" TEXT NOT NULL DEFAULT 'ACCEPTED',
    "consentUpdatedAt" TIMESTAMP(3),
    "categoryId" TEXT REFERENCES "Category"("id") ON DELETE SET NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ArticleAttribution_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Publisher" (
    "id" TEXT NOT NULL,
    "type" "PublisherType" NOT NULL DEFAULT 'PERSONAL',
    "name" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "bio" TEXT,
    "logoUrl" TEXT,
    "isCertified" BOOLEAN NOT NULL DEFAULT false,
    "subdomain" TEXT,
    "customDomain" TEXT,
    "umamiWebsiteId" TEXT,
    "accentColor" TEXT,
    "fontFamily" TEXT,
    "heroText" TEXT,
    "headerImageUrl" TEXT,
    "footerText" TEXT,
    "themeMode" TEXT DEFAULT 'system',
    "layoutStyle" TEXT DEFAULT 'minimal',
    "allowIndexing" BOOLEAN NOT NULL DEFAULT true,
    "allowPublicAnnotations" BOOLEAN NOT NULL DEFAULT true,
    "allowComments" BOOLEAN NOT NULL DEFAULT true,
    "allowDownloadDefault" BOOLEAN NOT NULL DEFAULT true,
    "seoTitle" TEXT,
    "seoDescription" TEXT,
    "supportUrl" TEXT,
    "emailSettings" JSONB NOT NULL DEFAULT '{}'::jsonb,
    "siteOptions" JSONB NOT NULL DEFAULT '{}'::jsonb,
    "stripeAccountId" TEXT,
    "apiReadOnlyAt" TIMESTAMP(3),
    "apiReadOnlyReason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Publisher_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Media" (
    "id" TEXT NOT NULL,
    "publisherId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Media_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MediaMember" (
    "id" TEXT NOT NULL,
    "mediaId" TEXT NOT NULL,
    "userId" UUID NOT NULL,
    "role" TEXT NOT NULL DEFAULT 'writer',
    "permissions" TEXT[],
    "status" TEXT NOT NULL DEFAULT 'active',
    "joinedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MediaMember_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MediaAuditLog" (
    "id" TEXT NOT NULL,
    "mediaId" TEXT NOT NULL,
    "actorId" UUID NOT NULL,
    "action" TEXT NOT NULL,
    "metadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MediaAuditLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CollaborationRequest" (
    "id" TEXT NOT NULL,
    "articleId" TEXT NOT NULL,
    "inviterId" UUID NOT NULL,
    "inviteeId" UUID NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "requestedRole" TEXT NOT NULL DEFAULT 'CO_AUTHOR',
    "requestedOrder" INTEGER NOT NULL DEFAULT 1,
    "showOnPublicProfile" BOOLEAN NOT NULL DEFAULT true,
    "acceptedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CollaborationRequest_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CollaborationInviteLink" (
    "id" TEXT NOT NULL,
    "articleId" TEXT NOT NULL,
    "createdById" UUID NOT NULL,
    "token" TEXT NOT NULL,
    "role" TEXT NOT NULL DEFAULT 'CO_AUTHOR',
    "expiresAt" TIMESTAMP(3),
    "maxUses" INTEGER NOT NULL DEFAULT 1,
    "usedCount" INTEGER NOT NULL DEFAULT 0,
    "isRevoked" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CollaborationInviteLink_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MediaInviteLink" (
    "id" TEXT NOT NULL,
    "mediaId" TEXT NOT NULL,
    "createdById" UUID NOT NULL,
    "token" TEXT NOT NULL,
    "role" TEXT NOT NULL DEFAULT 'writer',
    "expiresAt" TIMESTAMP(3),
    "maxUses" INTEGER NOT NULL DEFAULT 1,
    "usedCount" INTEGER NOT NULL DEFAULT 0,
    "isRevoked" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MediaInviteLink_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Post" (
    "id" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "authorId" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "tags" TEXT[],
    "imageUrl" TEXT,
    "visibility" TEXT NOT NULL DEFAULT 'public',
    "contentVisibility" "ContentVisibility" NOT NULL DEFAULT 'PUBLIC',
    "isDraft" BOOLEAN NOT NULL DEFAULT false,
    "scheduledAt" TIMESTAMP(3),
    "triggerWarning" TEXT,
    "isPinned" BOOLEAN NOT NULL DEFAULT false,
    "deletedAt" TIMESTAMP(3),
    "tierId" TEXT,
    "replyRestriction" TEXT NOT NULL DEFAULT 'everyone',
    "isHiddenByAuthor" BOOLEAN NOT NULL DEFAULT false,
    "isHiddenByModerator" BOOLEAN NOT NULL DEFAULT false,
    "hiddenByModeratorAt" TIMESTAMP(3),
    "likeCount" INTEGER NOT NULL DEFAULT 0,
    "repostCount" INTEGER NOT NULL DEFAULT 0,
    "replyCount" INTEGER NOT NULL DEFAULT 0,
    "parentId" TEXT,
    "rootId" TEXT,
    "rootArticleId" TEXT,
    "repostId" TEXT,
    "quotedArticleId" TEXT,
    "quotedExcerpt" TEXT,
    "quotedAnnotation" JSONB,
    "embedding" vector(512),

    CONSTRAINT "Post_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Like" (
    "id" TEXT NOT NULL,
    "postId" TEXT NOT NULL,
    "userId" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Like_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Trend" (
    "id" TEXT NOT NULL,
    "hashtag" TEXT NOT NULL,
    "count" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Trend_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PartnerPromo" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "ctaText" TEXT,
    "ctaUrl" TEXT,
    "imageUrl" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PartnerPromo_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ApiKey" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "keyPrefix" TEXT NOT NULL,
    "keyHash" TEXT NOT NULL,
    "scopes" TEXT[] DEFAULT ARRAY['READ', 'WRITE', 'ANALYTICS']::TEXT[],
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "suspendedAt" TIMESTAMP(3),
    "suspendReason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastUsedAt" TIMESTAMP(3),
    "userId" UUID,
    "publisherId" TEXT,
    "createdByUserId" UUID,

    CONSTRAINT "ApiKey_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "chk_apikey_single_owner" CHECK (
        ("userId" IS NOT NULL AND "publisherId" IS NULL) OR
        ("userId" IS NULL AND "publisherId" IS NOT NULL)
    )
);

-- CreateTable
CREATE TABLE "SecurityEvent" (
    "id" TEXT NOT NULL DEFAULT gen_random_uuid()::text,
    "userId" UUID,
    "publisherId" TEXT,
    "apiKeyId" TEXT,
    "eventType" TEXT NOT NULL,
    "ipSubnet" TEXT,
    "userAgent" TEXT,
    "metadata" JSONB NOT NULL DEFAULT '{}'::jsonb,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SecurityEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Webhook" (
    "id" TEXT NOT NULL,
    "publisherId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "secret" TEXT NOT NULL,
    "events" TEXT[],
    "active" BOOLEAN NOT NULL DEFAULT true,
    "consecutiveFailures" INTEGER NOT NULL DEFAULT 0,
    "disabledReason" TEXT,
    "disabledAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Webhook_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WebhookDelivery" (
    "id" TEXT NOT NULL,
    "webhookId" TEXT NOT NULL,
    "event" TEXT NOT NULL,
    "payload" JSONB NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "httpStatus" INTEGER,
    "responseBody" TEXT,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WebhookDelivery_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AdminAuditLog" (
    "id" TEXT NOT NULL,
    "actorId" UUID NOT NULL,
    "action" TEXT NOT NULL,
    "targetType" TEXT NOT NULL DEFAULT 'user',
    "targetId" TEXT,
    "metadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AdminAuditLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TranslationAuditLog" (
    "id" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "lang" TEXT NOT NULL,
    "oldValue" TEXT,
    "newValue" TEXT,
    "authorId" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TranslationAuditLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Notification" (
    "id" TEXT NOT NULL,
    "recipientId" UUID NOT NULL,
    "senderId" UUID NOT NULL,
    "type" "NotificationType" NOT NULL,
    "thoughtId" TEXT,
    "articleId" TEXT,
    "commentId" TEXT,
    "publisherId" TEXT,
    "isRead" BOOLEAN NOT NULL DEFAULT false,
    "metadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Notification_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ArticleReviewLog" (
    "id" TEXT NOT NULL,
    "articleId" TEXT NOT NULL,
    "publisherId" TEXT NOT NULL,
    "reviewerId" UUID NOT NULL,
    "action" TEXT NOT NULL,
    "comment" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ArticleReviewLog_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "ArticleReviewLog_action_check" CHECK ("action" IN ('SUBMITTED', 'APPROVED', 'REJECTED', 'WITHDRAWN'))
);

-- CreateTable
CREATE TABLE "ArticleEvent" (
    "id"            TEXT NOT NULL DEFAULT gen_random_uuid()::text,
    "articleId"     TEXT NOT NULL,
    "publisherId" TEXT,
    "actorId"       UUID,
    "type"          TEXT NOT NULL,
    "fromStatus"    TEXT,
    "toStatus"      TEXT,
    "scheduledAt"   TIMESTAMP(3),
    "createdAt"     TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ArticleEvent_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "ArticleEvent_articleId_fkey" FOREIGN KEY ("articleId") REFERENCES "Article"("id") ON UPDATE CASCADE ON DELETE CASCADE,
    CONSTRAINT "ArticleEvent_type_check" CHECK ("type" IN (
        'CREATED', 'PUBLISHED', 'LIVE_UPDATED', 'UNPUBLISHED', 'SCHEDULED',
        'RESCHEDULED', 'SCHEDULE_CANCELLED', 'SCHEDULED_PUBLISHED',
        'SUBMITTED', 'APPROVED', 'REJECTED'
    ))
);

CREATE INDEX "ArticleEvent_articleId_createdAt_idx" ON "ArticleEvent" ("articleId", "createdAt" DESC);
CREATE INDEX "ArticleEvent_publisherId_createdAt_idx" ON "ArticleEvent" ("publisherId", "createdAt" DESC);

-- CreateTable
CREATE TABLE "ArticleSnapshot" (
    "id"          TEXT NOT NULL DEFAULT gen_random_uuid()::text,
    "articleId"   TEXT NOT NULL,
    "actorId"     UUID,
    "title"       TEXT NOT NULL,
    "content"     TEXT NOT NULL,
    "wordCount"   INTEGER NOT NULL DEFAULT 0,
    "reason"      TEXT NOT NULL DEFAULT 'AUTO',
    "contentHash" TEXT,
    "createdAt"   TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ArticleSnapshot_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "ArticleSnapshot_articleId_fkey" FOREIGN KEY ("articleId") REFERENCES "Article"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "ArticleSnapshot_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "ArticleSnapshot_reason_check" CHECK ("reason" IN (
        'INITIAL', 'AUTO', 'AUTHOR_SWITCH', 'SUBMITTED', 'PUBLISHED',
        'BEFORE_REVOCATION', 'BEFORE_RESTORE', 'MANUAL'
    ))
);

CREATE INDEX "ArticleSnapshot_articleId_createdAt_idx" ON "ArticleSnapshot" ("articleId", "createdAt" DESC);
CREATE INDEX "ArticleSnapshot_articleId_actorId_createdAt_idx" ON "ArticleSnapshot" ("articleId", "actorId", "createdAt" DESC);
CREATE INDEX "ArticleSnapshot_articleId_reason_createdAt_idx" ON "ArticleSnapshot" ("articleId", "reason", "createdAt" DESC);

-- CreateTable
CREATE TABLE "UserSettings" (
    "id" TEXT NOT NULL,
    "userId" UUID NOT NULL,
    "profileVisibility" TEXT NOT NULL DEFAULT 'PUBLIC',
    "allowMentions" BOOLEAN NOT NULL DEFAULT true,
    "allowCollaborationInvites" BOOLEAN NOT NULL DEFAULT true,
    "collaborationInvitePermission" TEXT NOT NULL DEFAULT 'EVERYONE',
    "showSensitiveContent" BOOLEAN NOT NULL DEFAULT true,
    "likeVisibility" TEXT NOT NULL DEFAULT 'PUBLIC',
    "autoplayMedia" BOOLEAN NOT NULL DEFAULT true,
    "reduceMotion" BOOLEAN NOT NULL DEFAULT false,
    "highContrast" BOOLEAN NOT NULL DEFAULT false,
    "fontScale" INTEGER NOT NULL DEFAULT 100,
    "defaultFeed" TEXT NOT NULL DEFAULT 'FOLLOWING',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "UserSettings_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "UserSettings_likeVisibility_check" CHECK ("likeVisibility" IN ('PUBLIC', 'PRIVATE'))
);

-- CreateTable
CREATE TABLE "AccountDeletionRequest" (
    "id" TEXT NOT NULL,
    "userId" UUID NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "reason" TEXT,
    "requestedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "processedAt" TIMESTAMP(3),

    CONSTRAINT "AccountDeletionRequest_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "NotificationDelivery" (
    "id" TEXT NOT NULL,
    "notificationId" TEXT NOT NULL,
    "channel" TEXT NOT NULL DEFAULT 'EMAIL',
    "status" TEXT NOT NULL DEFAULT 'QUEUED',
    "recipient" TEXT NOT NULL,
    "provider" TEXT,
    "providerId" TEXT,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "availableAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "sentAt" TIMESTAMP(3),
    "lastError" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "dedupeKey" TEXT NOT NULL,

    CONSTRAINT "NotificationDelivery_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "NotificationPreference" (
    "id" TEXT NOT NULL,
    "userId" UUID NOT NULL,
    "emailEnabled" BOOLEAN NOT NULL DEFAULT true,
    "emailLikes" BOOLEAN NOT NULL DEFAULT true,
    "pushLikes" BOOLEAN NOT NULL DEFAULT true,
    "emailReplies" BOOLEAN NOT NULL DEFAULT true,
    "pushReplies" BOOLEAN NOT NULL DEFAULT true,
    "emailMentions" BOOLEAN NOT NULL DEFAULT true,
    "pushMentions" BOOLEAN NOT NULL DEFAULT true,
    "emailFollows" BOOLEAN NOT NULL DEFAULT true,
    "pushFollows" BOOLEAN NOT NULL DEFAULT true,
    "emailReposts" BOOLEAN NOT NULL DEFAULT true,
    "pushReposts" BOOLEAN NOT NULL DEFAULT true,
    "emailComments" BOOLEAN NOT NULL DEFAULT true,
    "pushComments" BOOLEAN NOT NULL DEFAULT true,
    "emailMedia" BOOLEAN NOT NULL DEFAULT true,
    "pushMedia" BOOLEAN NOT NULL DEFAULT true,
    "emailCollaborations" BOOLEAN NOT NULL DEFAULT true,
    "pushCollaborations" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "NotificationPreference_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MediaAttachment" (
    "id" TEXT NOT NULL,
    "thoughtId" TEXT NOT NULL,
    "type" TEXT NOT NULL DEFAULT 'IMAGE',
    "url" TEXT NOT NULL,
    "altText" TEXT,
    "width" INTEGER,
    "height" INTEGER,
    "order" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MediaAttachment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Poll" (
    "id" TEXT NOT NULL,
    "thoughtId" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Poll_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PollOption" (
    "id" TEXT NOT NULL,
    "pollId" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "order" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "PollOption_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PollVote" (
    "id" TEXT NOT NULL,
    "pollId" TEXT NOT NULL,
    "optionId" TEXT NOT NULL,
    "userId" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PollVote_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ModerationReport" (
    "id" TEXT NOT NULL,
    "reporterId" UUID NOT NULL,
    "targetId" TEXT NOT NULL,
    "targetType" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "details" TEXT,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "actionTaken" TEXT NOT NULL DEFAULT 'none',
    "resolvedById" UUID,
    "resolvedAt" TIMESTAMP(3),
    "resolutionNote" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ModerationReport_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "NewsletterIssue" (
    "id" TEXT NOT NULL,
    "publisherId" TEXT NOT NULL,
    "subject" TEXT NOT NULL,
    "previewText" TEXT,
    "html" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "totalRecipients" INTEGER NOT NULL DEFAULT 0,
    "sentCount" INTEGER NOT NULL DEFAULT 0,
    "failedCount" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "sentAt" TIMESTAMP(3),
    "scheduledAt" TIMESTAMP(3),
    "articleId" TEXT,
    "isDigest" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "NewsletterIssue_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "NewsletterIssue_articleId_fkey" FOREIGN KEY ("articleId") REFERENCES "Article"("id") ON UPDATE CASCADE ON DELETE SET NULL
);

-- CreateTable
CREATE TABLE "NewsletterDelivery" (
    "id" TEXT NOT NULL,
    "issueId" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "subscriberId" TEXT,
    "status" TEXT NOT NULL DEFAULT 'QUEUED',
    "error" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "sentAt" TIMESTAMP(3),

    CONSTRAINT "NewsletterDelivery_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "NewsletterDelivery_issueId_fkey" FOREIGN KEY ("issueId") REFERENCES "NewsletterIssue"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "ArticleReleaseDelivery" (
    "id" TEXT NOT NULL,
    "articleId" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "subscriberId" TEXT,
    "status" TEXT NOT NULL DEFAULT 'QUEUED',
    "deliveryType" TEXT NOT NULL DEFAULT 'INITIAL',
    "error" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "sentAt" TIMESTAMP(3),

    CONSTRAINT "ArticleReleaseDelivery_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MediaAsset" (
    "id" TEXT NOT NULL,
    "sha256" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "storagePath" TEXT NOT NULL,
    "bucket" TEXT NOT NULL DEFAULT 'articles-media',
    "mimeType" TEXT NOT NULL,
    "width" INTEGER,
    "height" INTEGER,
    "sizeBytes" INTEGER NOT NULL,
    "blurhash" TEXT,
    "isNsfw" BOOLEAN NOT NULL DEFAULT false,
    "isSensitive" BOOLEAN NOT NULL DEFAULT false,
    "safetyScores" JSONB,
    "moderatedAt" TIMESTAMP(3),
    "status" "MediaAssetStatus" NOT NULL DEFAULT 'DRAFT_ORPHAN',
    "targetType" "MediaAssetTargetType" NOT NULL DEFAULT 'SHARED',
    "ownerId" TEXT NOT NULL,
    "attachedToId" TEXT,
    "purgeDueAt" TIMESTAMP(3),
    "deletedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MediaAsset_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OAuthClient" (
    "id" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "clientSecretHash" TEXT,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "logoUrl" TEXT,
    "homepageUrl" TEXT,
    "redirectUris" TEXT[],
    "scopes" TEXT[] DEFAULT ARRAY['openid', 'profile', 'email']::TEXT[],
    "clientType" "OAuthClientType" NOT NULL DEFAULT 'CONFIDENTIAL',
    "status" "OAuthClientStatus" NOT NULL DEFAULT 'PENDING',
    "publisherId" TEXT,
    "ownerUserId" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "OAuthClient_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OAuthAuthorizationCode" (
    "id" TEXT NOT NULL,
    "codeHash" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "userId" UUID NOT NULL,
    "redirectUri" TEXT NOT NULL,
    "scopes" TEXT[],
    "codeChallenge" TEXT,
    "codeChallengeMethod" TEXT,
    "nonce" TEXT,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "usedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "OAuthAuthorizationCode_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OAuthToken" (
    "id" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "userId" UUID NOT NULL,
    "accessTokenHash" TEXT NOT NULL,
    "refreshTokenHash" TEXT,
    "scopes" TEXT[],
    "accessTokenExpiresAt" TIMESTAMP(3) NOT NULL,
    "refreshTokenExpiresAt" TIMESTAMP(3),
    "revokedAt" TIMESTAMP(3),
    "lastUsedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "OAuthToken_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OAuthConsent" (
    "id" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "userId" UUID NOT NULL,
    "scopes" TEXT[],
    "grantedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "OAuthConsent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "_CoAuthors" (
    "A" TEXT NOT NULL,
    "B" UUID NOT NULL,

    CONSTRAINT "_CoAuthors_AB_pkey" PRIMARY KEY ("A","B")
);

-- CreateIndex
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");

-- CreateIndex
CREATE UNIQUE INDEX "User_username_key" ON "User"("username");

-- CreateIndex
CREATE UNIQUE INDEX "User_publisherId_key" ON "User"("publisherId");

-- CreateIndex
CREATE UNIQUE INDEX "User_phoneNumber_key" ON "User"("phoneNumber") WHERE "phoneNumber" IS NOT NULL;

-- CreateIndex
CREATE UNIQUE INDEX "User_stripeCustomerId_key" ON "User"("stripeCustomerId") WHERE "stripeCustomerId" IS NOT NULL;

-- CreateIndex
CREATE INDEX "Recommendation_recommenderId_idx" ON "Recommendation"("recommenderId");

-- CreateIndex
CREATE INDEX "Recommendation_recommendedId_idx" ON "Recommendation"("recommendedId");

-- CreateIndex
CREATE UNIQUE INDEX "Recommendation_recommenderId_recommendedId_key" ON "Recommendation"("recommenderId", "recommendedId");

-- CreateIndex
CREATE INDEX "Tier_publisherId_idx" ON "Tier"("publisherId");

-- CreateIndex
CREATE UNIQUE INDEX "MutedWord_userId_word_key" ON "MutedWord"("userId", "word");

-- CreateIndex
CREATE UNIQUE INDEX "BlockedUser_creatorId_readerId_key" ON "BlockedUser"("creatorId", "readerId");

-- CreateIndex
CREATE UNIQUE INDEX "MutedUser_muterId_mutedId_key" ON "MutedUser"("muterId", "mutedId");

-- CreateIndex
CREATE INDEX "WalletTransaction_userId_createdAt_idx" ON "WalletTransaction"("userId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "Subscriber_stripeSubscriptionId_key" ON "Subscriber"("stripeSubscriptionId");

-- CreateIndex
CREATE INDEX "Subscriber_publisherId_email_status_idx" ON "Subscriber"("publisherId", "email", "status");

-- CreateIndex
CREATE INDEX "Subscriber_userId_publisherId_idx" ON "Subscriber"("userId", "publisherId");

-- CreateIndex
CREATE INDEX "Subscriber_stripeSubscriptionId_idx" ON "Subscriber"("stripeSubscriptionId");

-- CreateIndex
CREATE UNIQUE INDEX "Subscriber_email_publisherId_key" ON "Subscriber"("email", "publisherId");

-- CreateIndex
CREATE INDEX "Follows_publisherId_idx" ON "Follows"("publisherId");

-- CreateIndex
CREATE UNIQUE INDEX "Follows_readerId_publisherId_key" ON "Follows"("readerId", "publisherId");

-- CreateIndex
CREATE INDEX "Bookmark_articleId_idx" ON "Bookmark"("articleId");

-- CreateIndex
CREATE UNIQUE INDEX "Bookmark_readerId_articleId_key" ON "Bookmark"("readerId", "articleId");

-- CreateIndex
CREATE INDEX "Highlight_articleId_isPublic_idx" ON "Highlight"("articleId", "isPublic");

-- CreateIndex
CREATE INDEX "Highlight_articleId_isOfficial_idx" ON "Highlight"("articleId", "isOfficial");

-- CreateIndex
CREATE INDEX "Highlight_articleId_readerId_idx" ON "Highlight"("articleId", "readerId");

-- CreateIndex
CREATE INDEX "Highlight_readerId_idx" ON "Highlight"("readerId");

-- CreateIndex
CREATE INDEX "AnnotationComment_highlightId_createdAt_idx" ON "AnnotationComment"("highlightId", "createdAt");

-- CreateIndex
CREATE INDEX "AnnotationComment_authorId_idx" ON "AnnotationComment"("authorId");

-- CreateIndex
CREATE INDEX "AnnotationUpvote_userId_idx" ON "AnnotationUpvote"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "AnnotationUpvote_highlightId_userId_key" ON "AnnotationUpvote"("highlightId", "userId");

-- CreateIndex
CREATE INDEX "Letter_recipientId_idx" ON "Letter"("recipientId");

-- CreateIndex
CREATE INDEX "Letter_senderId_idx" ON "Letter"("senderId");

-- CreateIndex
CREATE INDEX "SocialLink_publisherId_idx" ON "SocialLink"("publisherId");

-- CreateIndex
CREATE INDEX "Category_publisherId_idx" ON "Category"("publisherId");

-- CreateIndex
CREATE UNIQUE INDEX "Category_slug_publisherId_key" ON "Category"("slug", "publisherId");

-- CreateIndex
CREATE INDEX "NavigationItem_publisherId_idx" ON "NavigationItem"("publisherId");

-- CreateIndex
CREATE INDEX "Article_slug_idx" ON "Article"("slug");

-- CreateIndex
CREATE INDEX "Article_publisherId_published_createdAt_idx" ON "Article"("publisherId", "published", "createdAt");

-- CreateIndex
CREATE INDEX "Article_authorId_published_createdAt_idx" ON "Article"("authorId", "published", "createdAt");

-- CreateIndex
CREATE INDEX "Article_authorId_createdAt_idx" ON "Article"("authorId", "createdAt");

-- CreateIndex
CREATE INDEX "Article_published_createdAt_idx" ON "Article"("published", "createdAt");

-- CreateIndex
CREATE INDEX "Article_categoryId_idx" ON "Article"("categoryId");

-- CreateIndex
CREATE INDEX "Article_status_scheduledAt_idx" ON "Article"("status", "scheduledAt");

-- CreateIndex
CREATE UNIQUE INDEX "Article_publisherId_slug_key" ON "Article"("publisherId", "slug");

-- CreateIndex
CREATE UNIQUE INDEX "Article_shortCode_key" ON "Article"("shortCode");

-- AddConstraint
ALTER TABLE "Article" ADD CONSTRAINT "Article_sovereign_copy_check"
    CHECK (
        "isAuthorSovereignCopy" = ("canonicalType" = 'PERSONAL_FORK')
        AND (NOT "isAuthorSovereignCopy" OR "originArticleId" IS NOT NULL)
    );

-- CreateIndex
CREATE UNIQUE INDEX "Article_origin_author_sovereign_key"
    ON "Article"("originArticleId", "authorId")
    WHERE "isAuthorSovereignCopy" = true;

-- CreateIndex
CREATE INDEX "collab_documents_updated_at_idx" ON "collab_documents"("updated_at");

-- CreateIndex
CREATE INDEX "ArticleAttribution_articleId_order_idx" ON "ArticleAttribution"("articleId", "order");

-- CreateIndex
CREATE INDEX "ArticleAttribution_articleId_consentStatus_isVisible_idx" ON "ArticleAttribution"("articleId", "consentStatus", "isVisible");

-- CreateIndex
CREATE INDEX "ArticleAttribution_userId_idx" ON "ArticleAttribution"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "ArticleAttribution_articleId_userId_key" ON "ArticleAttribution"("articleId", "userId");

-- CreateIndex
CREATE UNIQUE INDEX "Publisher_slug_key" ON "Publisher"("slug");

-- CreateIndex
CREATE UNIQUE INDEX "Publisher_subdomain_key" ON "Publisher"("subdomain");

-- CreateIndex
CREATE UNIQUE INDEX "Publisher_customDomain_key" ON "Publisher"("customDomain");

-- CreateIndex
CREATE INDEX "Publisher_type_idx" ON "Publisher"("type");

-- CreateIndex
CREATE UNIQUE INDEX "Media_publisherId_key" ON "Media"("publisherId");

-- CreateIndex
CREATE INDEX "MediaMember_userId_idx" ON "MediaMember"("userId");

-- CreateIndex
CREATE INDEX "MediaMember_mediaId_idx" ON "MediaMember"("mediaId");

-- CreateIndex
CREATE UNIQUE INDEX "MediaMember_mediaId_userId_key" ON "MediaMember"("mediaId", "userId");

-- CreateIndex

-- CreateIndex

-- CreateIndex

-- CreateIndex

-- CreateIndex
CREATE INDEX "MediaAuditLog_mediaId_createdAt_idx" ON "MediaAuditLog"("mediaId", "createdAt");

-- CreateIndex
CREATE INDEX "AdminAuditLog_createdAt_idx" ON "AdminAuditLog"("createdAt" DESC);

-- CreateIndex
CREATE INDEX "AdminAuditLog_actorId_idx" ON "AdminAuditLog"("actorId");

-- CreateIndex
CREATE INDEX "AdminAuditLog_action_idx" ON "AdminAuditLog"("action");

-- CreateIndex
CREATE INDEX "CollaborationRequest_inviteeId_status_idx" ON "CollaborationRequest"("inviteeId", "status");

-- CreateIndex
CREATE INDEX "CollaborationRequest_articleId_idx" ON "CollaborationRequest"("articleId");

-- CreateIndex
CREATE UNIQUE INDEX "CollaborationRequest_articleId_inviteeId_key" ON "CollaborationRequest"("articleId", "inviteeId");

-- CreateIndex
CREATE INDEX "Post_authorId_createdAt_idx" ON "Post"("authorId", "createdAt");

-- CreateIndex
CREATE INDEX "Post_deletedAt_isDraft_authorId_createdAt_idx" ON "Post"("deletedAt", "isDraft", "authorId", "createdAt");

-- CreateIndex
CREATE INDEX "Post_authorId_isDraft_updatedAt_idx" ON "Post"("authorId", "isDraft", "updatedAt");

-- CreateIndex
CREATE INDEX "Post_parentId_idx" ON "Post"("parentId");

-- CreateIndex
CREATE INDEX "Post_rootId_idx" ON "Post"("rootId");

-- CreateIndex
CREATE INDEX "Post_rootArticleId_createdAt_idx" ON "Post"("rootArticleId", "createdAt") WHERE "rootArticleId" IS NOT NULL;

-- CreateIndex
CREATE INDEX "Post_parentId_createdAt_id_idx" ON "Post"("parentId", "createdAt", "id") WHERE "parentId" IS NOT NULL;

-- CreateIndex
CREATE INDEX "Post_rootId_createdAt_id_idx" ON "Post"("rootId", "createdAt", "id") WHERE "rootId" IS NOT NULL;

-- CreateIndex
CREATE INDEX "Post_rootArticleId_parentId_createdAt_id_idx" ON "Post"("rootArticleId", "createdAt", "id") WHERE "rootArticleId" IS NOT NULL AND "parentId" IS NULL;

-- CreateIndex
CREATE INDEX "Post_authorId_parentId_createdAt_id_idx" ON "Post"("authorId", "createdAt", "id") WHERE "parentId" IS NOT NULL;

-- CreateIndex
CREATE INDEX "Post_repostId_idx" ON "Post"("repostId");

-- CreateIndex
CREATE INDEX "Post_quotedArticleId_idx" ON "Post"("quotedArticleId");

-- CreateIndex
CREATE INDEX "Post_deletedAt_isDraft_idx" ON "Post"("deletedAt", "isDraft");

-- CreateIndex
CREATE INDEX "Like_userId_idx" ON "Like"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "Like_postId_userId_key" ON "Like"("postId", "userId");

-- CreateIndex
CREATE UNIQUE INDEX "Trend_hashtag_key" ON "Trend"("hashtag");

-- CreateIndex
CREATE UNIQUE INDEX "ApiKey_keyHash_key" ON "ApiKey"("keyHash");

-- CreateIndex
CREATE INDEX "ApiKey_userId_idx" ON "ApiKey"("userId");

-- CreateIndex
CREATE INDEX "ApiKey_keyHash_idx" ON "ApiKey"("keyHash");

-- CreateIndex
CREATE INDEX "ApiKey_publisherId_idx" ON "ApiKey"("publisherId");

-- CreateIndex
CREATE INDEX "ApiKey_createdByUserId_idx" ON "ApiKey"("createdByUserId");

-- CreateIndex
CREATE INDEX "Webhook_publisherId_idx" ON "Webhook"("publisherId");

-- CreateIndex
CREATE INDEX "WebhookDelivery_webhookId_idx" ON "WebhookDelivery"("webhookId");

-- CreateIndex
CREATE INDEX "WebhookDelivery_status_idx" ON "WebhookDelivery"("status");

-- CreateIndex
CREATE INDEX "Notification_recipientId_isRead_createdAt_idx" ON "Notification"("recipientId", "isRead", "createdAt");

-- CreateIndex
CREATE INDEX "Notification_thoughtId_idx" ON "Notification"("thoughtId");

-- CreateIndex
CREATE INDEX "Notification_senderId_idx" ON "Notification"("senderId");

-- CreateIndex
CREATE INDEX "Notification_publisherId_idx" ON "Notification"("publisherId");

-- CreateIndex
CREATE UNIQUE INDEX "UserSettings_userId_key" ON "UserSettings"("userId");

-- CreateIndex
CREATE INDEX "AccountDeletionRequest_userId_status_idx" ON "AccountDeletionRequest"("userId", "status");

-- CreateIndex
CREATE INDEX "AccountDeletionRequest_status_requestedAt_idx" ON "AccountDeletionRequest"("status", "requestedAt");

-- CreateIndex
CREATE UNIQUE INDEX "NotificationDelivery_dedupeKey_key" ON "NotificationDelivery"("dedupeKey");

-- CreateIndex
CREATE INDEX "NotificationDelivery_status_availableAt_idx" ON "NotificationDelivery"("status", "availableAt");

-- CreateIndex
CREATE INDEX "NotificationDelivery_notificationId_idx" ON "NotificationDelivery"("notificationId");

-- CreateIndex
CREATE INDEX "NotificationDelivery_recipient_channel_status_idx" ON "NotificationDelivery"("recipient", "channel", "status");

-- CreateIndex
CREATE UNIQUE INDEX "NotificationPreference_userId_key" ON "NotificationPreference"("userId");

-- CreateIndex
CREATE INDEX "MediaAttachment_thoughtId_order_idx" ON "MediaAttachment"("thoughtId", "order");

-- CreateIndex
CREATE UNIQUE INDEX "Poll_thoughtId_key" ON "Poll"("thoughtId");

-- CreateIndex
CREATE INDEX "PollOption_pollId_order_idx" ON "PollOption"("pollId", "order");

-- CreateIndex
CREATE INDEX "PollVote_optionId_idx" ON "PollVote"("optionId");

-- CreateIndex
CREATE INDEX "PollVote_userId_idx" ON "PollVote"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "PollVote_pollId_userId_key" ON "PollVote"("pollId", "userId");

-- CreateIndex
CREATE INDEX "ModerationReport_targetId_targetType_idx" ON "ModerationReport"("targetId", "targetType");

-- CreateIndex
CREATE INDEX "ModerationReport_reporterId_idx" ON "ModerationReport"("reporterId");

-- CreateIndex
CREATE INDEX "ModerationReport_status_idx" ON "ModerationReport"("status");

-- CreateIndex
CREATE UNIQUE INDEX "ModerationReport_reporter_target_pending_key" ON "ModerationReport"("reporterId", "targetId", "targetType") WHERE status = 'pending';

-- CreateIndex
CREATE INDEX "NewsletterIssue_publisherId_idx" ON "NewsletterIssue"("publisherId");

-- CreateIndex
CREATE INDEX "NewsletterIssue_articleId_idx" ON "NewsletterIssue"("articleId");

-- CreateIndex
CREATE UNIQUE INDEX "NewsletterDelivery_issueId_email_key" ON "NewsletterDelivery"("issueId", "email");

-- CreateIndex
CREATE INDEX "NewsletterDelivery_issueId_status_idx" ON "NewsletterDelivery"("issueId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "ArticleReleaseDelivery_article_email_delivery_key" ON "ArticleReleaseDelivery"("articleId", "email", "deliveryType");

-- CreateIndex
CREATE INDEX "ArticleReleaseDelivery_articleId_status_idx" ON "ArticleReleaseDelivery"("articleId", "status");

-- CreateIndex
CREATE INDEX "MediaAsset_sha256_idx" ON "MediaAsset"("sha256");

-- CreateIndex
CREATE INDEX "MediaAsset_status_purgeDueAt_idx" ON "MediaAsset"("status", "purgeDueAt");

-- CreateIndex
CREATE INDEX "MediaAsset_ownerId_idx" ON "MediaAsset"("ownerId");

-- CreateIndex
CREATE INDEX "MediaAsset_attachedToId_idx" ON "MediaAsset"("attachedToId");

-- CreateIndex
CREATE UNIQUE INDEX "OAuthClient_clientId_key" ON "OAuthClient"("clientId");

-- CreateIndex
CREATE INDEX "OAuthClient_ownerUserId_idx" ON "OAuthClient"("ownerUserId");

-- CreateIndex
CREATE INDEX "OAuthClient_status_idx" ON "OAuthClient"("status");

-- CreateIndex
CREATE UNIQUE INDEX "OAuthAuthorizationCode_codeHash_key" ON "OAuthAuthorizationCode"("codeHash");

-- CreateIndex
CREATE INDEX "OAuthAuthorizationCode_clientId_idx" ON "OAuthAuthorizationCode"("clientId");

-- CreateIndex
CREATE INDEX "OAuthAuthorizationCode_userId_idx" ON "OAuthAuthorizationCode"("userId");

-- CreateIndex
CREATE INDEX "OAuthAuthorizationCode_expiresAt_idx" ON "OAuthAuthorizationCode"("expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "OAuthToken_accessTokenHash_key" ON "OAuthToken"("accessTokenHash");

-- CreateIndex
CREATE UNIQUE INDEX "OAuthToken_refreshTokenHash_key" ON "OAuthToken"("refreshTokenHash");

-- CreateIndex
CREATE INDEX "OAuthToken_clientId_userId_idx" ON "OAuthToken"("clientId", "userId");

-- CreateIndex
CREATE INDEX "OAuthToken_refreshTokenHash_idx" ON "OAuthToken"("refreshTokenHash");

-- CreateIndex
CREATE INDEX "OAuthToken_accessTokenExpiresAt_idx" ON "OAuthToken"("accessTokenExpiresAt");

-- CreateIndex
CREATE INDEX "OAuthConsent_userId_idx" ON "OAuthConsent"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "OAuthConsent_clientId_userId_key" ON "OAuthConsent"("clientId", "userId");

-- CreateIndex
CREATE INDEX "_CoAuthors_B_index" ON "_CoAuthors"("B");

-- AddForeignKey
ALTER TABLE "User" ADD CONSTRAINT "User_publisherId_fkey" FOREIGN KEY ("publisherId") REFERENCES "Publisher"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Recommendation" ADD CONSTRAINT "Recommendation_recommenderId_fkey" FOREIGN KEY ("recommenderId") REFERENCES "Publisher"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Recommendation" ADD CONSTRAINT "Recommendation_recommendedId_fkey" FOREIGN KEY ("recommendedId") REFERENCES "Publisher"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Tier" ADD CONSTRAINT "Tier_publisherId_fkey" FOREIGN KEY ("publisherId") REFERENCES "Publisher"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MutedWord" ADD CONSTRAINT "MutedWord_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BlockedUser" ADD CONSTRAINT "BlockedUser_creatorId_fkey" FOREIGN KEY ("creatorId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BlockedUser" ADD CONSTRAINT "BlockedUser_readerId_fkey" FOREIGN KEY ("readerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MutedUser" ADD CONSTRAINT "MutedUser_muterId_fkey" FOREIGN KEY ("muterId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MutedUser" ADD CONSTRAINT "MutedUser_mutedId_fkey" FOREIGN KEY ("mutedId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WalletTransaction" ADD CONSTRAINT "WalletTransaction_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Subscriber" ADD CONSTRAINT "Subscriber_publisherId_fkey" FOREIGN KEY ("publisherId") REFERENCES "Publisher"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Subscriber" ADD CONSTRAINT "Subscriber_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Subscriber" ADD CONSTRAINT "Subscriber_tierId_fkey" FOREIGN KEY ("tierId") REFERENCES "Tier"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Follows" ADD CONSTRAINT "Follows_readerId_fkey" FOREIGN KEY ("readerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Follows" ADD CONSTRAINT "Follows_publisherId_fkey" FOREIGN KEY ("publisherId") REFERENCES "Publisher"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Bookmark" ADD CONSTRAINT "Bookmark_readerId_fkey" FOREIGN KEY ("readerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Bookmark" ADD CONSTRAINT "Bookmark_articleId_fkey" FOREIGN KEY ("articleId") REFERENCES "Article"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Highlight" ADD CONSTRAINT "Highlight_readerId_fkey" FOREIGN KEY ("readerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Highlight" ADD CONSTRAINT "Highlight_articleId_fkey" FOREIGN KEY ("articleId") REFERENCES "Article"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AnnotationComment" ADD CONSTRAINT "AnnotationComment_highlightId_fkey" FOREIGN KEY ("highlightId") REFERENCES "Highlight"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AnnotationComment" ADD CONSTRAINT "AnnotationComment_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AnnotationUpvote" ADD CONSTRAINT "AnnotationUpvote_highlightId_fkey" FOREIGN KEY ("highlightId") REFERENCES "Highlight"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AnnotationUpvote" ADD CONSTRAINT "AnnotationUpvote_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Letter" ADD CONSTRAINT "Letter_senderId_fkey" FOREIGN KEY ("senderId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Letter" ADD CONSTRAINT "Letter_recipientId_fkey" FOREIGN KEY ("recipientId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Letter" ADD CONSTRAINT "Letter_articleId_fkey" FOREIGN KEY ("articleId") REFERENCES "Article"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SocialLink" ADD CONSTRAINT "SocialLink_publisherId_fkey" FOREIGN KEY ("publisherId") REFERENCES "Publisher"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Category" ADD CONSTRAINT "Category_publisherId_fkey" FOREIGN KEY ("publisherId") REFERENCES "Publisher"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Category" ADD CONSTRAINT "Category_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "Category"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "NavigationItem" ADD CONSTRAINT "NavigationItem_publisherId_fkey" FOREIGN KEY ("publisherId") REFERENCES "Publisher"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "NavigationItem" ADD CONSTRAINT "NavigationItem_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "NavigationItem"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Article" ADD CONSTRAINT "Article_publisherId_fkey" FOREIGN KEY ("publisherId") REFERENCES "Publisher"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Article" ADD CONSTRAINT "Article_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Article" ADD CONSTRAINT "Article_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "Category"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Article" ADD CONSTRAINT "Article_tierId_fkey" FOREIGN KEY ("tierId") REFERENCES "Tier"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ArticleAttribution" ADD CONSTRAINT "ArticleAttribution_articleId_fkey" FOREIGN KEY ("articleId") REFERENCES "Article"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ArticleAttribution" ADD CONSTRAINT "ArticleAttribution_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Media" ADD CONSTRAINT "Media_publisherId_fkey" FOREIGN KEY ("publisherId") REFERENCES "Publisher"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MediaMember" ADD CONSTRAINT "MediaMember_mediaId_fkey" FOREIGN KEY ("mediaId") REFERENCES "Media"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MediaMember" ADD CONSTRAINT "MediaMember_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey

-- AddForeignKey

-- AddForeignKey
ALTER TABLE "MediaAuditLog" ADD CONSTRAINT "MediaAuditLog_mediaId_fkey" FOREIGN KEY ("mediaId") REFERENCES "Media"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MediaAuditLog" ADD CONSTRAINT "MediaAuditLog_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CollaborationRequest" ADD CONSTRAINT "CollaborationRequest_articleId_fkey" FOREIGN KEY ("articleId") REFERENCES "Article"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CollaborationRequest" ADD CONSTRAINT "CollaborationRequest_inviterId_fkey" FOREIGN KEY ("inviterId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CollaborationRequest" ADD CONSTRAINT "CollaborationRequest_inviteeId_fkey" FOREIGN KEY ("inviteeId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Post" ADD CONSTRAINT "Post_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Post" ADD CONSTRAINT "Post_tierId_fkey" FOREIGN KEY ("tierId") REFERENCES "Tier"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Post" ADD CONSTRAINT "Post_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "Post"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Post" ADD CONSTRAINT "Post_rootId_fkey" FOREIGN KEY ("rootId") REFERENCES "Post"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Post" ADD CONSTRAINT "Post_rootArticleId_fkey" FOREIGN KEY ("rootArticleId") REFERENCES "Article"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddCheckConstraint
ALTER TABLE "Post" ADD CONSTRAINT "Post_content_root_exclusive" CHECK ("rootArticleId" IS NULL OR "quotedArticleId" IS NULL);

-- AddForeignKey
ALTER TABLE "Post" ADD CONSTRAINT "Post_repostId_fkey" FOREIGN KEY ("repostId") REFERENCES "Post"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Post" ADD CONSTRAINT "Post_quotedArticleId_fkey" FOREIGN KEY ("quotedArticleId") REFERENCES "Article"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Like" ADD CONSTRAINT "Like_postId_fkey" FOREIGN KEY ("postId") REFERENCES "Post"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Like" ADD CONSTRAINT "Like_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "ApiKey" ADD CONSTRAINT "ApiKey_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ApiKey" ADD CONSTRAINT "ApiKey_publisherId_fkey" FOREIGN KEY ("publisherId") REFERENCES "Publisher"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ApiKey" ADD CONSTRAINT "ApiKey_createdByUserId_fkey" FOREIGN KEY ("createdByUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Webhook" ADD CONSTRAINT "Webhook_publisherId_fkey" FOREIGN KEY ("publisherId") REFERENCES "Publisher"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WebhookDelivery" ADD CONSTRAINT "WebhookDelivery_webhookId_fkey" FOREIGN KEY ("webhookId") REFERENCES "Webhook"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TranslationAuditLog" ADD CONSTRAINT "TranslationAuditLog_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Notification" ADD CONSTRAINT "Notification_recipientId_fkey" FOREIGN KEY ("recipientId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Notification" ADD CONSTRAINT "Notification_senderId_fkey" FOREIGN KEY ("senderId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Notification" ADD CONSTRAINT "Notification_thoughtId_fkey" FOREIGN KEY ("thoughtId") REFERENCES "Post"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Notification" ADD CONSTRAINT "Notification_articleId_fkey" FOREIGN KEY ("articleId") REFERENCES "Article"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Notification" ADD CONSTRAINT "Notification_commentId_fkey" FOREIGN KEY ("commentId") REFERENCES "Post"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Notification" ADD CONSTRAINT "Notification_publisherId_fkey" FOREIGN KEY ("publisherId") REFERENCES "Publisher"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UserSettings" ADD CONSTRAINT "UserSettings_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AccountDeletionRequest" ADD CONSTRAINT "AccountDeletionRequest_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "NotificationDelivery" ADD CONSTRAINT "NotificationDelivery_notificationId_fkey" FOREIGN KEY ("notificationId") REFERENCES "Notification"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "NotificationPreference" ADD CONSTRAINT "NotificationPreference_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MediaAttachment" ADD CONSTRAINT "MediaAttachment_thoughtId_fkey" FOREIGN KEY ("thoughtId") REFERENCES "Post"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Poll" ADD CONSTRAINT "Poll_thoughtId_fkey" FOREIGN KEY ("thoughtId") REFERENCES "Post"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PollOption" ADD CONSTRAINT "PollOption_pollId_fkey" FOREIGN KEY ("pollId") REFERENCES "Poll"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PollVote" ADD CONSTRAINT "PollVote_pollId_fkey" FOREIGN KEY ("pollId") REFERENCES "Poll"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PollVote" ADD CONSTRAINT "PollVote_optionId_fkey" FOREIGN KEY ("optionId") REFERENCES "PollOption"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PollVote" ADD CONSTRAINT "PollVote_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ModerationReport" ADD CONSTRAINT "ModerationReport_reporterId_fkey" FOREIGN KEY ("reporterId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OAuthClient" ADD CONSTRAINT "OAuthClient_ownerUserId_fkey" FOREIGN KEY ("ownerUserId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OAuthAuthorizationCode" ADD CONSTRAINT "OAuthAuthorizationCode_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "OAuthClient"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OAuthAuthorizationCode" ADD CONSTRAINT "OAuthAuthorizationCode_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OAuthToken" ADD CONSTRAINT "OAuthToken_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "OAuthClient"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OAuthToken" ADD CONSTRAINT "OAuthToken_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OAuthConsent" ADD CONSTRAINT "OAuthConsent_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "OAuthClient"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OAuthConsent" ADD CONSTRAINT "OAuthConsent_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- CreateTable
CREATE TABLE "ReadingSession" (
    "id" TEXT NOT NULL,
    "articleId" TEXT NOT NULL,
    "userId" UUID,
    "anonHash" TEXT,
    "source" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "scrollDepth" INTEGER NOT NULL DEFAULT 0,
    "dwellSeconds" INTEGER NOT NULL DEFAULT 0,
    "readingTimeMinutes" INTEGER NOT NULL DEFAULT 5,
    "hostname" TEXT,
    "referrerUsername" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "seq" BIGSERIAL NOT NULL,

    CONSTRAINT "ReadingSession_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ReadingSession_userId_createdAt_idx" ON "ReadingSession"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "ReadingSession_userId_seq_idx" ON "ReadingSession"("userId", "seq" DESC);

-- CreateIndex
CREATE INDEX "ReadingSession_articleId_createdAt_idx" ON "ReadingSession"("articleId", "createdAt");

-- CreateIndex
CREATE INDEX "ReadingSession_articleId_source_idx" ON "ReadingSession"("articleId", "source");

-- CreateIndex
CREATE INDEX "ReadingSession_articleId_hostname_idx" ON "ReadingSession"("articleId", "hostname");

-- CreateIndex
CREATE INDEX "ReadingSession_userId_articleId_idx" ON "ReadingSession"("userId", "articleId");

-- CreateIndex
CREATE INDEX "ReadingSession_anonHash_createdAt_idx" ON "ReadingSession"("anonHash", "createdAt") WHERE "anonHash" IS NOT NULL;

-- CreateIndex
CREATE INDEX "ReadingSession_createdAt_idx" ON "ReadingSession"("createdAt");

-- AddForeignKey
ALTER TABLE "ReadingSession" ADD CONSTRAINT "ReadingSession_articleId_fkey" FOREIGN KEY ("articleId") REFERENCES "Article"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReadingSession" ADD CONSTRAINT "ReadingSession_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "_CoAuthors" ADD CONSTRAINT "_CoAuthors_A_fkey" FOREIGN KEY ("A") REFERENCES "Article"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "_CoAuthors" ADD CONSTRAINT "_CoAuthors_B_fkey" FOREIGN KEY ("B") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- CreateTable
CREATE TABLE "FeedImpression" (
    "id" TEXT NOT NULL,
    "userId" UUID,
    "itemType" TEXT NOT NULL,
    "itemId" TEXT NOT NULL,
    "position" INTEGER NOT NULL DEFAULT 0,
    "isDiscovery" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FeedImpression_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "FeedImpression_itemType_itemId_idx" ON "FeedImpression"("itemType", "itemId");

-- CreateIndex
CREATE INDEX "FeedImpression_userId_createdAt_idx" ON "FeedImpression"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "FeedImpression_createdAt_idx" ON "FeedImpression"("createdAt");

-- AddForeignKey
ALTER TABLE "FeedImpression" ADD CONSTRAINT "FeedImpression_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- CreateTable
CREATE TABLE "ContentFeedback" (
    "id" TEXT NOT NULL,
    "userId" UUID NOT NULL,
    "articleId" TEXT,
    "thoughtId" TEXT,
    "type" TEXT NOT NULL DEFAULT 'SHOW_LESS',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ContentFeedback_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ContentFeedback_userId_type_idx" ON "ContentFeedback"("userId", "type");

-- CreateIndex
CREATE INDEX "ContentFeedback_articleId_idx" ON "ContentFeedback"("articleId");

-- CreateIndex
CREATE INDEX "ContentFeedback_thoughtId_idx" ON "ContentFeedback"("thoughtId");

-- CreateIndex
CREATE UNIQUE INDEX "ContentFeedback_userId_articleId_thoughtId_type_key" ON "ContentFeedback"("userId", "articleId", "thoughtId", "type");

-- AddForeignKey
ALTER TABLE "ContentFeedback" ADD CONSTRAINT "ContentFeedback_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ContentFeedback" ADD CONSTRAINT "ContentFeedback_articleId_fkey" FOREIGN KEY ("articleId") REFERENCES "Article"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ContentFeedback" ADD CONSTRAINT "ContentFeedback_thoughtId_fkey" FOREIGN KEY ("thoughtId") REFERENCES "Post"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- =====================================================================
-- 💬 Messagerie directe (DMs) — miroir de 00011_direct_messages.sql
-- =====================================================================
-- CreateTable
CREATE TABLE "Conversation" (
    "id" TEXT NOT NULL,
    "type" TEXT NOT NULL DEFAULT 'direct',
    "directKey" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Conversation_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "Conversation_directKey_key" UNIQUE ("directKey")
);

-- CreateTable
CREATE TABLE "ConversationMember" (
    "conversationId" TEXT NOT NULL,
    "userId" UUID NOT NULL,
    "lastReadAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ConversationMember_pkey" PRIMARY KEY ("conversationId", "userId")
);

-- CreateTable
CREATE TABLE "Message" (
    "id" TEXT NOT NULL,
    "conversationId" TEXT NOT NULL,
    "senderId" UUID NOT NULL,
    "content" TEXT NOT NULL,
    "attachmentUrl" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Message_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Message_conversationId_createdAt_idx" ON "Message" ("conversationId", "createdAt");

-- CreateIndex
CREATE INDEX "ConversationMember_userId_idx" ON "ConversationMember" ("userId");

-- CreateIndex
CREATE INDEX "ConversationMember_conversationId_userId_idx" ON "ConversationMember" ("conversationId", "userId");

-- AddForeignKey
ALTER TABLE "ConversationMember" ADD CONSTRAINT "ConversationMember_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "Conversation" ("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ConversationMember" ADD CONSTRAINT "ConversationMember_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Message" ADD CONSTRAINT "Message_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "Conversation" ("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Message" ADD CONSTRAINT "Message_senderId_fkey" FOREIGN KEY ("senderId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- CreateTable
CREATE TABLE IF NOT EXISTS "feature_flags" (
    "key" TEXT NOT NULL,
    "is_enabled" BOOLEAN NOT NULL DEFAULT false,
    "description" TEXT,
    "target_roles" TEXT[] NOT NULL DEFAULT '{all}',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "feature_flags_pkey" PRIMARY KEY ("key")
);

-- CreateTable
CREATE TABLE "ArticleImportJob" (
    "id"            TEXT NOT NULL,
    "userId"        UUID NOT NULL,
    "publisherId" TEXT NOT NULL,
    "status"        TEXT NOT NULL DEFAULT 'PENDING',
    "total"         INTEGER NOT NULL DEFAULT 0,
    "imported"      INTEGER NOT NULL DEFAULT 0,
    "duplicates"    INTEGER NOT NULL DEFAULT 0,
    "errors"        JSONB NOT NULL DEFAULT '[]',
    "articles"      JSONB NOT NULL DEFAULT '[]',
    "createdAt"     TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt"     TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ArticleImportJob_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ArticleImportJob_userId_idx" ON "ArticleImportJob"("userId");

-- CreateIndex
CREATE INDEX "ArticleImportJob_publisherId_idx" ON "ArticleImportJob"("publisherId");

-- AddForeignKey
ALTER TABLE "ArticleImportJob" ADD CONSTRAINT "ArticleImportJob_userId_fkey"
    FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- CreateTable
CREATE TABLE "legal_document" (
    "id"                  TEXT NOT NULL DEFAULT gen_random_uuid()::text,
    "slug"                TEXT NOT NULL,
    "category"            TEXT NOT NULL DEFAULT 'general',
    "audience"            TEXT NOT NULL DEFAULT 'all',
    "requires_acceptance" BOOLEAN NOT NULL DEFAULT false,
    "is_active"           BOOLEAN NOT NULL DEFAULT true,
    "sort_order"          INTEGER NOT NULL DEFAULT 100,
    "created_at"          TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at"          TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "legal_document_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "legal_document_slug_key" UNIQUE ("slug"),
    CONSTRAINT "legal_document_audience_check" CHECK ("audience" IN ('all', 'creators', 'media', 'developers', 'subscribers')),
    CONSTRAINT "legal_document_category_check" CHECK ("category" IN ('legal', 'privacy', 'commerce', 'creator', 'security', 'general'))
);

-- CreateIndex
CREATE INDEX "legal_document_active_order_idx" ON "legal_document" ("is_active", "sort_order");

-- CreateTable
CREATE TABLE "legal_document_version" (
    "id"           TEXT NOT NULL DEFAULT gen_random_uuid()::text,
    "document_id"  TEXT NOT NULL,
    "locale"       TEXT NOT NULL DEFAULT 'fr',
    "version"      TEXT NOT NULL,
    "title"        TEXT NOT NULL,
    "summary"      TEXT NOT NULL DEFAULT '',
    "body"         TEXT NOT NULL DEFAULT '',
    "status"       TEXT NOT NULL DEFAULT 'DRAFT',
    "changelog"    TEXT,
    "effective_at" TIMESTAMP(3),
    "published_at" TIMESTAMP(3),
    "archived_at"  TIMESTAMP(3),
    "scheduled_at" TIMESTAMP(3),
    "created_by"   UUID,
    "created_at"   TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at"   TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "legal_document_version_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "legal_document_version_key" UNIQUE ("document_id", "locale", "version"),
    CONSTRAINT "legal_document_version_status_check" CHECK ("status" IN ('DRAFT', 'PUBLISHED', 'ARCHIVED')),
    CONSTRAINT "legal_document_version_document_fkey" FOREIGN KEY ("document_id")
        REFERENCES "legal_document" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE UNIQUE INDEX "legal_document_version_one_published_idx"
    ON "legal_document_version" ("document_id", "locale")
    WHERE "status" = 'PUBLISHED';

-- CreateIndex
CREATE INDEX "legal_document_version_document_idx"
    ON "legal_document_version" ("document_id", "locale", "created_at" DESC);

-- CreateIndex
CREATE INDEX "legal_document_version_schedule_idx"
    ON "legal_document_version" ("status", "scheduled_at");

-- CreateTable
CREATE TABLE "legal_acceptance" (
    "id"          TEXT NOT NULL DEFAULT gen_random_uuid()::text,
    "user_id"     UUID NOT NULL,
    "document_id" TEXT NOT NULL,
    "version_id"  TEXT NOT NULL,
    "version"     TEXT NOT NULL,
    "locale"      TEXT NOT NULL DEFAULT 'fr',
    "accepted_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "ip"          TEXT,
    "user_agent"  TEXT,
    "source"      TEXT NOT NULL DEFAULT 'web',
    "method"      TEXT NOT NULL DEFAULT 'checkbox',

    CONSTRAINT "legal_acceptance_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "legal_acceptance_unique" UNIQUE ("user_id", "version_id"),
    CONSTRAINT "legal_acceptance_document_fkey" FOREIGN KEY ("document_id")
        REFERENCES "legal_document" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "legal_acceptance_version_fkey" FOREIGN KEY ("version_id")
        REFERENCES "legal_document_version" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX "legal_acceptance_user_idx" ON "legal_acceptance" ("user_id", "accepted_at" DESC);

-- CreateIndex
CREATE INDEX "legal_acceptance_document_idx" ON "legal_acceptance" ("document_id", "accepted_at" DESC);

-- CreateTable
CREATE TABLE "legal_notice" (
    "id"          TEXT NOT NULL DEFAULT gen_random_uuid()::text,
    "document_id" TEXT NOT NULL,
    "version_id"  TEXT NOT NULL,
    "locale"      TEXT NOT NULL DEFAULT 'fr',
    "version"     TEXT NOT NULL,
    "title"       TEXT NOT NULL,
    "changelog"   TEXT,
    "portal_path" TEXT NOT NULL DEFAULT '/legal',
    "created_by"  UUID,
    "created_at"  TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "legal_notice_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "legal_notice_version_key" UNIQUE ("version_id"),
    CONSTRAINT "legal_notice_document_fkey" FOREIGN KEY ("document_id")
        REFERENCES "legal_document" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "legal_notice_version_fkey" FOREIGN KEY ("version_id")
        REFERENCES "legal_document_version" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX "legal_notice_created_idx" ON "legal_notice" ("created_at" DESC);

-- CreateTable
CREATE TABLE "legal_notice_delivery" (
    "id"           TEXT NOT NULL DEFAULT gen_random_uuid()::text,
    "notice_id"    TEXT NOT NULL,
    "user_id"      UUID NOT NULL,
    "email"        TEXT NOT NULL,
    "status"       TEXT NOT NULL DEFAULT 'QUEUED',
    "attempts"     INTEGER NOT NULL DEFAULT 0,
    "provider"     TEXT,
    "available_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "sent_at"      TIMESTAMP(3),
    "last_error"   TEXT,
    "created_at"   TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at"   TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "legal_notice_delivery_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "legal_notice_delivery_unique" UNIQUE ("notice_id", "user_id"),
    CONSTRAINT "legal_notice_delivery_status_check" CHECK ("status" IN ('QUEUED', 'PROCESSING', 'SENT', 'FAILED', 'SKIPPED')),
    CONSTRAINT "legal_notice_delivery_notice_fkey" FOREIGN KEY ("notice_id")
        REFERENCES "legal_notice" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX "legal_notice_delivery_queue_idx"
    ON "legal_notice_delivery" ("status", "available_at");

-- CreateTable
CREATE TABLE "cookie_consent_record" (
    "id"             TEXT NOT NULL DEFAULT gen_random_uuid()::text,
    "seq"            BIGSERIAL NOT NULL,
    "consent_id"     TEXT,
    "user_id"        UUID,
    "session_id"     TEXT,
    "locale"         TEXT NOT NULL DEFAULT 'fr',
    "policy_version" TEXT NOT NULL,
    "categories"     JSONB NOT NULL DEFAULT '{}'::jsonb,
    "source"         TEXT NOT NULL DEFAULT 'banner',
    "country"        TEXT,
    "ip"             TEXT,
    "user_agent"     TEXT,
    "created_at"     TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "cookie_consent_record_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "cookie_consent_record_consent_idx"
    ON "cookie_consent_record" ("consent_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "cookie_consent_record_created_idx"
    ON "cookie_consent_record" ("created_at" DESC);

-- CreateIndex
CREATE INDEX "cookie_consent_record_user_idx"
    ON "cookie_consent_record" ("user_id", "created_at" DESC);

-- CreateTable
CREATE TABLE "legal_review" (
    "id"               TEXT NOT NULL DEFAULT gen_random_uuid()::text,
    "document_id"      TEXT NOT NULL,
    "rule_key"         TEXT NOT NULL,
    "due_at"           TIMESTAMP(3) NOT NULL,
    "status"           TEXT NOT NULL DEFAULT 'OPEN',
    "draft_version_id" TEXT,
    "notes"            TEXT,
    "opened_at"        TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completed_at"     TIMESTAMP(3),
    "created_at"       TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at"       TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "legal_review_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "legal_review_obligation_key" UNIQUE ("document_id", "rule_key", "due_at"),
    CONSTRAINT "legal_review_status_check" CHECK ("status" IN ('OPEN', 'DRAFTED', 'PUBLISHED', 'DISMISSED')),
    CONSTRAINT "legal_review_document_fkey" FOREIGN KEY ("document_id")
        REFERENCES "legal_document" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "legal_review_draft_fkey" FOREIGN KEY ("draft_version_id")
        REFERENCES "legal_document_version" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX "legal_review_status_due_idx"
    ON "legal_review" ("status", "due_at");

-- CreateTable
CREATE TABLE "legal_review_reminder" (
    "id"           TEXT NOT NULL DEFAULT gen_random_uuid()::text,
    "review_id"    TEXT NOT NULL,
    "user_id"      UUID NOT NULL,
    "email"        TEXT NOT NULL,
    "stage"        TEXT NOT NULL,
    "status"       TEXT NOT NULL DEFAULT 'QUEUED',
    "attempts"     INTEGER NOT NULL DEFAULT 0,
    "provider"     TEXT,
    "available_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "sent_at"      TIMESTAMP(3),
    "last_error"   TEXT,
    "created_at"   TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at"   TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "legal_review_reminder_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "legal_review_reminder_unique" UNIQUE ("review_id", "user_id", "stage"),
    CONSTRAINT "legal_review_reminder_status_check" CHECK ("status" IN ('QUEUED', 'PROCESSING', 'SENT', 'FAILED', 'SKIPPED')),
    CONSTRAINT "legal_review_reminder_stage_check" CHECK ("stage" IN ('SOON', 'OVERDUE', 'DRAFTED')),
    CONSTRAINT "legal_review_reminder_review_fkey" FOREIGN KEY ("review_id")
        REFERENCES "legal_review" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX "legal_review_reminder_queue_idx"
    ON "legal_review_reminder" ("status", "available_at");

-- CreateTable
CREATE TABLE "legal_consent_export" (
    "id"                   TEXT NOT NULL DEFAULT gen_random_uuid()::text,
    "seq"                  BIGSERIAL NOT NULL,
    "scope"                TEXT NOT NULL DEFAULT 'full',
    "subject"              TEXT,
    "reason"               TEXT,
    "filters"              JSONB NOT NULL DEFAULT '{}'::jsonb,
    "requested_by"         UUID,
    "requested_by_email"   TEXT,
    "documents_count"      INTEGER NOT NULL DEFAULT 0,
    "acceptances_count"    INTEGER NOT NULL DEFAULT 0,
    "cookie_records_count" INTEGER NOT NULL DEFAULT 0,
    "content_sha256"       TEXT NOT NULL,
    "previous_chain"       TEXT,
    "chain_sha256"         TEXT NOT NULL,
    "signature"            TEXT NOT NULL,
    "key_id"               TEXT NOT NULL,
    "algorithm"            TEXT NOT NULL DEFAULT 'HMAC-SHA256',
    "generated_at"         TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "legal_consent_export_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "legal_consent_export_scope_check" CHECK ("scope" IN ('full', 'document', 'user', 'window'))
);

-- CreateIndex
CREATE INDEX "legal_consent_export_created_idx"
    ON "legal_consent_export" ("generated_at" DESC);

-- CreateTable
CREATE TABLE "SubscriberImportBatch" (
    "id"              TEXT NOT NULL,
    "publisherId"   TEXT NOT NULL,
    "mediaId"         TEXT,
    "requesterId"     UUID NOT NULL,
    "status"          TEXT NOT NULL DEFAULT 'draft',
    "source"          TEXT NOT NULL DEFAULT 'other',
    "sourceDetail"    TEXT,
    "collectionPeriod" TEXT,
    "lastSendAt"      TIMESTAMP(3),
    "optInMethod"     TEXT,
    "declarations"    JSONB NOT NULL DEFAULT '{}'::jsonb,
    "proofRefs"       JSONB NOT NULL DEFAULT '[]'::jsonb,
    "fileFingerprint" TEXT NOT NULL,
    "fileVersion"     INTEGER NOT NULL DEFAULT 1,
    "rowCount"        INTEGER NOT NULL DEFAULT 0,
    "stats"           JSONB NOT NULL DEFAULT '{}'::jsonb,
    "reviewDueAt"     TIMESTAMP(3),
    "suspendedAt"     TIMESTAMP(3),
    "submittedAt"     TIMESTAMP(3),
    "createdAt"       TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt"       TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SubscriberImportBatch_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "SubscriberImportBatch_status_check" CHECK ("status" IN (
        'draft', 'submitted', 'reviewing', 'needs_info', 'rejected',
        'approved_reconfirm', 'approved_direct', 'running', 'completed',
        'suspended', 'cancelled'
    )),
    CONSTRAINT "SubscriberImportBatch_source_check" CHECK ("source" IN (
        'substack', 'ghost', 'beehiiv', 'mailchimp', 'cms_export', 'csv_manual', 'other'
    ))
);

-- CreateIndex
CREATE INDEX "SubscriberImportBatch_publisher_idx"
    ON "SubscriberImportBatch"("publisherId", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "SubscriberImportBatch_open_review_idx"
    ON "SubscriberImportBatch"("submittedAt" ASC)
    WHERE "status" IN ('submitted', 'reviewing', 'needs_info');

-- CreateIndex
CREATE INDEX "SubscriberImportBatch_requester_idx"
    ON "SubscriberImportBatch"("requesterId", "createdAt" DESC);

-- CreateTable
CREATE TABLE "SubscriberImportRow" (
    "id"           TEXT NOT NULL,
    "batchId"      TEXT NOT NULL,
    "email"        TEXT NOT NULL,
    "status"       TEXT NOT NULL,
    "reason"       TEXT,
    "subscriberId" TEXT,
    "excludedBy"   TEXT,
    "createdAt"    TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt"    TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SubscriberImportRow_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "SubscriberImportRow_status_check" CHECK ("status" IN (
        'invalid', 'duplicate', 'suppressed', 'already_subscribed',
        'pending_confirmation', 'eligible_direct', 'excluded', 'active'
    ))
);

-- CreateIndex
CREATE UNIQUE INDEX "SubscriberImportRow_batch_email_key"
    ON "SubscriberImportRow"("batchId", "email");

-- CreateIndex
CREATE INDEX "SubscriberImportRow_batch_status_idx"
    ON "SubscriberImportRow"("batchId", "status");

-- CreateIndex
CREATE INDEX "SubscriberImportRow_email_idx"
    ON "SubscriberImportRow"(email);

-- CreateTable
CREATE TABLE "SubscriberImportDecision" (
    "id"              TEXT NOT NULL,
    "batchId"         TEXT NOT NULL,
    "decision"        TEXT NOT NULL,
    "actorId"         UUID,
    "actorKind"       TEXT NOT NULL DEFAULT 'staff',
    "internalReason"  TEXT,
    "publicReason"    TEXT,
    "limits"          JSONB NOT NULL DEFAULT '{}'::jsonb,
    "fileVersion"     INTEGER NOT NULL,
    "fileFingerprint" TEXT NOT NULL,
    "expiresAt"       TIMESTAMP(3),
    "createdAt"       TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SubscriberImportDecision_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "SubscriberImportDecision_decision_check" CHECK ("decision" IN (
        'needs_info', 'rejected', 'approved_reconfirm', 'approved_direct',
        'suspended', 'resumed', 'cancelled'
    )),
    CONSTRAINT "SubscriberImportDecision_actor_kind_check" CHECK ("actorKind" IN ('staff', 'system'))
);

-- CreateIndex
CREATE INDEX "SubscriberImportDecision_batch_idx"
    ON "SubscriberImportDecision"("batchId", "createdAt" DESC);

-- CreateTable
CREATE TABLE "SubscriberImportEvent" (
    "id"        TEXT NOT NULL,
    "batchId"   TEXT NOT NULL,
    "type"      TEXT NOT NULL,
    "actorId"   UUID,
    "actorKind" TEXT NOT NULL DEFAULT 'requester',
    "detail"    JSONB NOT NULL DEFAULT '{}'::jsonb,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SubscriberImportEvent_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "SubscriberImportEvent_actor_kind_check" CHECK ("actorKind" IN ('requester', 'staff', 'system'))
);

-- CreateIndex
CREATE INDEX "SubscriberImportEvent_batch_idx"
    ON "SubscriberImportEvent"("batchId", "createdAt" ASC);

-- CreateTable
CREATE TABLE "EmailSuppression" (
    "id"            TEXT NOT NULL,
    "email"         TEXT NOT NULL,
    "scope"         TEXT NOT NULL,
    "publisherId" TEXT,
    "reason"        TEXT NOT NULL,
    "source"        TEXT,
    "createdAt"     TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EmailSuppression_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "EmailSuppression_scope_check" CHECK ("scope" IN ('global', 'publisher')),
    CONSTRAINT "EmailSuppression_reason_check" CHECK ("reason" IN (
        'unsubscribe', 'hard_bounce', 'soft_bounce', 'complaint', 'staff_exclusion',
        'import_exclusion', 'manual'
    )),
    CONSTRAINT "EmailSuppression_scope_publisher_check" CHECK (
        ("scope" = 'global' AND "publisherId" IS NULL) OR
        ("scope" = 'publisher' AND "publisherId" IS NOT NULL)
    )
);

-- CreateIndex
CREATE UNIQUE INDEX "EmailSuppression_global_key"
    ON "EmailSuppression"(email) WHERE "scope" = 'global';

-- CreateIndex
CREATE UNIQUE INDEX "EmailSuppression_publisher_key"
    ON "EmailSuppression"(email, "publisherId") WHERE "scope" = 'publisher';

-- CreateTable
CREATE TABLE "EmailDeliverabilityEvent" (
    "id"              TEXT NOT NULL,
    "email"           TEXT NOT NULL,
    "eventType"       TEXT NOT NULL,
    "provider"        TEXT NOT NULL DEFAULT '',
    "providerEventId" TEXT NOT NULL DEFAULT '',
    "diagnostic"      TEXT NOT NULL DEFAULT '',
    "publisherId"     TEXT,
    "occurredAt"      TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt"       TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EmailDeliverabilityEvent_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "EmailDeliverabilityEvent_eventType_check" CHECK ("eventType" IN (
        'soft_bounce', 'delivered', 'hard_bounce', 'complaint'
    ))
);

-- CreateIndex
CREATE INDEX "EmailDeliverabilityEvent_email_occurredAt_idx"
    ON "EmailDeliverabilityEvent"(LOWER(email), "occurredAt" DESC);

-- CreateIndex
CREATE INDEX "EmailDeliverabilityEvent_publisher_occurred_idx"
    ON "EmailDeliverabilityEvent"("publisherId", "occurredAt" DESC)
    WHERE "publisherId" IS NOT NULL;

-- CreateIndex
CREATE UNIQUE INDEX "EmailDeliverabilityEvent_provider_event_key"
    ON "EmailDeliverabilityEvent"("provider", "providerEventId")
    WHERE "providerEventId" <> '';

-- CreateTable
CREATE TABLE "SubscriberImportReconfirmWave" (
    "id"            TEXT NOT NULL,
    "batchId"       TEXT NOT NULL,
    "publisherId" TEXT NOT NULL,
    "decisionId"    TEXT NOT NULL,
    "status"        TEXT NOT NULL DEFAULT 'queued',
    "waveSize"      INTEGER NOT NULL,
    "cursor"        TEXT,
    "sentCount"     INTEGER NOT NULL DEFAULT 0,
    "confirmedCount" INTEGER NOT NULL DEFAULT 0,
    "expiredCount"  INTEGER NOT NULL DEFAULT 0,
    "skippedCount"  INTEGER NOT NULL DEFAULT 0,
    "expiresAt"     TIMESTAMP(3),
    "completedAt"   TIMESTAMP(3),
    "createdAt"     TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt"     TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SubscriberImportReconfirmWave_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "SubscriberImportReconfirmWave_status_check" CHECK ("status" IN (
        'queued', 'sending', 'paused', 'completed', 'cancelled'
    )),
    CONSTRAINT "SubscriberImportReconfirmWave_size_check" CHECK ("waveSize" > 0)
);

-- CreateIndex
CREATE INDEX "SubscriberImportReconfirmWave_batch_idx"
    ON "SubscriberImportReconfirmWave"("batchId", "createdAt" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "SubscriberImportReconfirmWave_active_key"
    ON "SubscriberImportReconfirmWave"("batchId")
    WHERE "status" IN ('queued', 'sending', 'paused');

-- CreateTable
CREATE TABLE "SubscriberImportReconfirmRequest" (
    "id"            TEXT NOT NULL,
    "waveId"        TEXT NOT NULL,
    "batchId"       TEXT NOT NULL,
    "publisherId" TEXT NOT NULL,
    "rowId"         TEXT,
    "email"         TEXT NOT NULL,
    "tokenHash"     TEXT NOT NULL,
    "status"        TEXT NOT NULL DEFAULT 'pending',
    "attempts"      INTEGER NOT NULL DEFAULT 0,
    "sentAt"        TIMESTAMP(3),
    "confirmedAt"   TIMESTAMP(3),
    "expiresAt"     TIMESTAMP(3),
    "createdAt"     TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt"     TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SubscriberImportReconfirmRequest_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "SubscriberImportReconfirmRequest_status_check" CHECK ("status" IN (
        'pending', 'sent', 'confirmed', 'expired', 'skipped'
    ))
);

-- CreateIndex
CREATE UNIQUE INDEX "SubscriberImportReconfirmRequest_token_key"
    ON "SubscriberImportReconfirmRequest"("tokenHash");

-- CreateIndex
CREATE UNIQUE INDEX "SubscriberImportReconfirmRequest_wave_email_key"
    ON "SubscriberImportReconfirmRequest"("waveId", "email");

-- CreateIndex
CREATE INDEX "SubscriberImportReconfirmRequest_wave_status_idx"
    ON "SubscriberImportReconfirmRequest"("waveId", "status", "email");

-- CreateIndex
CREATE INDEX "SubscriberImportReconfirmRequest_expiry_idx"
    ON "SubscriberImportReconfirmRequest"("expiresAt")
    WHERE "status" IN ('pending', 'sent');

-- CreateTable
CREATE TABLE "ImportSendBudget" (
    "id"            TEXT NOT NULL,
    "batchId"       TEXT NOT NULL,
    "publisherId" TEXT NOT NULL,
    "decisionId"    TEXT NOT NULL,
    "cap"           INTEGER NOT NULL,
    "consumed"      INTEGER NOT NULL DEFAULT 0,
    "version"       INTEGER NOT NULL DEFAULT 0,
    "createdAt"     TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt"     TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ImportSendBudget_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "ImportSendBudget_cap_check" CHECK ("cap" > 0),
    CONSTRAINT "ImportSendBudget_consumed_check" CHECK ("consumed" >= 0 AND "consumed" <= "cap")
);

-- CreateIndex
CREATE UNIQUE INDEX "ImportSendBudget_batch_key"
    ON "ImportSendBudget"("batchId");

-- CreateTable
CREATE TABLE "ImportSendWave" (
    "id"            TEXT NOT NULL,
    "batchId"       TEXT NOT NULL,
    "publisherId" TEXT NOT NULL,
    "decisionId"    TEXT NOT NULL,
    "budgetId"      TEXT NOT NULL,
    "status"        TEXT NOT NULL DEFAULT 'queued',
    "cursor"        TEXT,
    "sentCount"     INTEGER NOT NULL DEFAULT 0,
    "skippedCount"  INTEGER NOT NULL DEFAULT 0,
    "failedCount"   INTEGER NOT NULL DEFAULT 0,
    "hardBounceCount"   INTEGER NOT NULL DEFAULT 0,
    "complaintCount"    INTEGER NOT NULL DEFAULT 0,
    "unsubscribeCount"  INTEGER NOT NULL DEFAULT 0,
    "maxHardBounceRate" REAL NOT NULL DEFAULT 0.10,
    "maxComplaints"     INTEGER NOT NULL DEFAULT 5,
    "maxFailedRate"     REAL NOT NULL DEFAULT 0.20,
    "minSample"         INTEGER NOT NULL DEFAULT 50,
    "completedAt"   TIMESTAMP(3),
    "createdAt"     TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt"     TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ImportSendWave_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "ImportSendWave_status_check" CHECK ("status" IN (
        'queued', 'sending', 'paused', 'completed', 'cancelled'
    ))
);

-- CreateIndex
CREATE INDEX "ImportSendWave_batch_idx"
    ON "ImportSendWave"("batchId", "createdAt" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "ImportSendWave_active_key"
    ON "ImportSendWave"("batchId")
    WHERE "status" IN ('queued', 'sending', 'paused');

-- CreateTable
CREATE TABLE "ImportSendDelivery" (
    "id"            TEXT NOT NULL,
    "waveId"        TEXT NOT NULL,
    "batchId"       TEXT NOT NULL,
    "publisherId" TEXT NOT NULL,
    "email"         TEXT NOT NULL,
    "status"        TEXT NOT NULL DEFAULT 'queued',
    "error"         TEXT,
    "sentAt"        TIMESTAMP(3),
    "createdAt"     TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt"     TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ImportSendDelivery_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "ImportSendDelivery_status_check" CHECK ("status" IN (
        'queued', 'sent', 'failed', 'skipped', 'suppressed'
    ))
);

-- CreateIndex
CREATE UNIQUE INDEX "ImportSendDelivery_wave_email_key"
    ON "ImportSendDelivery"("waveId", "email");

-- CreateIndex
CREATE INDEX "ImportSendDelivery_wave_status_idx"
    ON "ImportSendDelivery"("waveId", "status", "email");

-- CreateTable
CREATE TABLE "MessageTypePolicy" (
    "key"             TEXT NOT NULL,
    "family"          TEXT NOT NULL,
    "owner"           TEXT NOT NULL,
    "baseRule"        TEXT NOT NULL,
    "priority"        INTEGER NOT NULL DEFAULT 100,
    "tracking"        TEXT NOT NULL DEFAULT 'none',
    "staffApproval"   BOOLEAN NOT NULL DEFAULT false,
    "description"     TEXT NOT NULL DEFAULT '',
    "createdAt"       TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt"       TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MessageTypePolicy_pkey" PRIMARY KEY ("key"),
    CONSTRAINT "MessageTypePolicy_family_check" CHECK ("family" IN (
        'security', 'service', 'legal', 'newsletter', 'product', 'event', 'staff'
    )),
    CONSTRAINT "MessageTypePolicy_base_rule_check" CHECK ("baseRule" IN (
        'always', 'opt_in', 'opt_out', 'approval'
    )),
    CONSTRAINT "MessageTypePolicy_tracking_check" CHECK ("tracking" IN (
        'none', 'deliverability', 'editorial'
    ))
);

-- CreateTable
CREATE TABLE "StaffCampaign" (
    "id"            TEXT NOT NULL,
    "type"          TEXT NOT NULL,
    "subject"       TEXT NOT NULL,
    "bodyHtml"      TEXT NOT NULL,
    "bodyText"      TEXT,
    "subjectEn"     TEXT,
    "bodyHtmlEn"    TEXT,
    "bodyTextEn"    TEXT,
    "audienceType"  TEXT NOT NULL,
    "audiencePublisherId" TEXT,
    "audienceSnapshot" JSONB NOT NULL DEFAULT '{}'::jsonb,
    "status"        TEXT NOT NULL DEFAULT 'draft',
    "draftedBy"     UUID,
    "approvedBy"    UUID,
    "approvedAt"    TIMESTAMP(3),
    "scheduledAt"   TIMESTAMP(3),
    "sentCount"     INTEGER NOT NULL DEFAULT 0,
    "failedCount"   INTEGER NOT NULL DEFAULT 0,
    "skippedCount"  INTEGER NOT NULL DEFAULT 0,
    "completedAt"   TIMESTAMP(3),
    "createdAt"     TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt"     TIMESTAMP(3) NOT NULL,

    CONSTRAINT "StaffCampaign_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "StaffCampaign_type_check" CHECK ("type" IN (
        'legal.version_notice', 'staff.direct', 'product.announcement'
    )),
    CONSTRAINT "StaffCampaign_audience_check" CHECK ("audienceType" IN (
        'all_active_users', 'publisher_subscribers'
    )),
    CONSTRAINT "StaffCampaign_status_check" CHECK ("status" IN (
        'draft', 'pending_review', 'approved', 'sending', 'paused',
        'completed', 'cancelled'
    )),
    CONSTRAINT "StaffCampaign_scope_publisher_check" CHECK (
        ("audienceType" = 'publisher_subscribers' AND "audiencePublisherId" IS NOT NULL) OR
        ("audienceType" = 'all_active_users' AND "audiencePublisherId" IS NULL)
    ),
    CONSTRAINT "StaffCampaign_approver_check" CHECK (
        "approvedBy" IS NULL OR "draftedBy" IS NULL OR "approvedBy" <> "draftedBy"
    )
);

-- CreateIndex
CREATE INDEX "StaffCampaign_status_idx"
    ON "StaffCampaign"("status", "createdAt" DESC);

-- CreateTable
CREATE TABLE "StaffCampaignDelivery" (
    "id"         TEXT NOT NULL,
    "campaignId" TEXT NOT NULL,
    "email"      TEXT NOT NULL,
    "status"     TEXT NOT NULL DEFAULT 'queued',
    "error"      TEXT,
    "sentAt"     TIMESTAMP(3),
    "createdAt"  TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt"  TIMESTAMP(3) NOT NULL,

    CONSTRAINT "StaffCampaignDelivery_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "StaffCampaignDelivery_status_check" CHECK ("status" IN (
        'queued', 'sent', 'failed', 'skipped', 'suppressed'
    ))
);

-- CreateIndex
CREATE UNIQUE INDEX "StaffCampaignDelivery_campaign_email_key"
    ON "StaffCampaignDelivery"("campaignId", "email");

-- CreateIndex
CREATE INDEX "StaffCampaignDelivery_campaign_status_idx"
    ON "StaffCampaignDelivery"("campaignId", "status", "email");

-- CreateTable
CREATE TABLE "legal_refusal" (
    "id"          TEXT NOT NULL,
    "user_id"     UUID NOT NULL,
    "document_id" TEXT NOT NULL,
    "version_id"  TEXT NOT NULL,
    "version"     TEXT NOT NULL,
    "locale"      TEXT NOT NULL DEFAULT 'fr',
    "source"      TEXT NOT NULL DEFAULT 'web',
    "created_at"  TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "legal_refusal_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "legal_refusal_unique" UNIQUE ("user_id", "version_id")
);

-- CreateIndex
CREATE INDEX "legal_refusal_user_idx" ON "legal_refusal" ("user_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "legal_refusal_document_idx" ON "legal_refusal" ("document_id", "created_at" DESC);

-- CreateTable
-- Signaux d'intérêt des fonctionnalités à venir / Pro (migration 00062).
CREATE TABLE "FeatureSignal" (
    "id"            TEXT NOT NULL,
    "featureKey"    TEXT NOT NULL,
    "kind"          TEXT NOT NULL,
    "source"        TEXT NOT NULL DEFAULT 'studio',
    "userId"        TEXT,
    "publisherId" TEXT,
    "createdAt"     TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FeatureSignal_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "FeatureSignal_kind_check" CHECK ("kind" IN ('view', 'notify')),
    CONSTRAINT "FeatureSignal_source_check" CHECK ("source" IN ('studio', 'site')),
    CONSTRAINT "FeatureSignal_feature_key_check" CHECK ("featureKey" ~ '^[a-z0-9]+(-[a-z0-9]+)*$')
);

-- CreateIndex
CREATE INDEX "FeatureSignal_publisher_kind_idx"
    ON "FeatureSignal" ("publisherId", "kind", "featureKey");

-- CreateIndex
CREATE INDEX "FeatureSignal_user_feature_created_idx"
    ON "FeatureSignal" ("userId", "featureKey", "createdAt" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "FeatureSignal_notify_unique_idx"
    ON "FeatureSignal" ("userId", "featureKey")
    WHERE "kind" = 'notify' AND "userId" IS NOT NULL;

-- CreateIndex
CREATE INDEX "FeatureSignal_created_idx"
    ON "FeatureSignal" ("createdAt");

-- CreateIndex
CREATE INDEX "FeatureSignal_publisher_created_idx"
    ON "FeatureSignal" ("publisherId", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "ArticleReviewLog_articleId_createdAt_idx" ON "ArticleReviewLog"("articleId", "createdAt" DESC);
CREATE INDEX "ArticleReviewLog_publisherId_createdAt_idx" ON "ArticleReviewLog"("publisherId", "createdAt" DESC);

-- AddForeignKey
ALTER TABLE "ArticleReviewLog" ADD CONSTRAINT "ArticleReviewLog_articleId_fkey" FOREIGN KEY ("articleId") REFERENCES "Article"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ArticleReviewLog" ADD CONSTRAINT "ArticleReviewLog_publisherId_fkey" FOREIGN KEY ("publisherId") REFERENCES "Publisher"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ArticleReviewLog" ADD CONSTRAINT "ArticleReviewLog_reviewerId_fkey" FOREIGN KEY ("reviewerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- CreateTable
CREATE TABLE "FollowRequest" (
    "id" TEXT NOT NULL DEFAULT gen_random_uuid()::text,
    "requesterId" UUID NOT NULL,
    "publisherId" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "decidedAt" TIMESTAMP(3),

    CONSTRAINT "FollowRequest_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "FollowRequest_status_check" CHECK ("status" IN ('PENDING', 'ACCEPTED', 'REJECTED', 'CANCELLED'))
);

-- CreateIndex
CREATE UNIQUE INDEX "FollowRequest_pending_key" ON "FollowRequest"("requesterId", "publisherId") WHERE "status" = 'PENDING';
CREATE INDEX "FollowRequest_publisher_pending_idx" ON "FollowRequest"("publisherId", "createdAt" DESC) WHERE "status" = 'PENDING';
CREATE INDEX "FollowRequest_requester_status_idx" ON "FollowRequest"("requesterId", "status");

-- AddForeignKey
ALTER TABLE "FollowRequest" ADD CONSTRAINT "FollowRequest_requesterId_fkey" FOREIGN KEY ("requesterId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "FollowRequest" ADD CONSTRAINT "FollowRequest_publisherId_fkey" FOREIGN KEY ("publisherId") REFERENCES "Publisher"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- CreateTable
CREATE TABLE "SubscriptionGrant" (
    "id"          TEXT NOT NULL,
    "subjectType" TEXT NOT NULL,
    "subjectId"   TEXT NOT NULL,
    "plan"        TEXT NOT NULL,
    "startsAt"    TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "endsAt"      TIMESTAMP(3),
    "grantedBy"   TEXT NOT NULL,
    "note"        TEXT NOT NULL DEFAULT '',
    "createdAt"   TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SubscriptionGrant_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "SubscriptionGrant_subject_check" CHECK ("subjectType" IN ('user', 'publisher')),
    CONSTRAINT "SubscriptionGrant_plan_check" CHECK ("plan" IN ('pro', 'plus')),
    CONSTRAINT "SubscriptionGrant_dates_check" CHECK ("endsAt" IS NULL OR "endsAt" > "startsAt")
);

-- CreateIndex
CREATE INDEX "SubscriptionGrant_effective_idx"
    ON "SubscriptionGrant"("subjectType", "subjectId", "plan", "startsAt", "endsAt");

-- CreateIndex
CREATE UNIQUE INDEX "SubscriptionGrant_stripe_subscription_key"
    ON "SubscriptionGrant" ("subjectType", "subjectId", "plan", "note")
    WHERE "grantedBy" = 'stripe';


-- Functions: visibility, mute and language predicates
CREATE OR REPLACE FUNCTION language_base(value TEXT)
RETURNS TEXT
LANGUAGE sql
IMMUTABLE
PARALLEL SAFE
AS $$
  SELECT lower(split_part(replace(btrim(coalesce(value, '')), '_', '-'), '-', 1));
$$;

CREATE OR REPLACE FUNCTION is_blocked_bidirectional(user_a UUID, user_b UUID)
RETURNS boolean
LANGUAGE sql
STABLE
AS $$
  SELECT CASE
    WHEN user_a IS NULL OR user_b IS NULL OR user_a = user_b THEN false
    ELSE EXISTS (
      SELECT 1 FROM "BlockedUser"
      WHERE ("creatorId" = user_a AND "readerId" = user_b)
         OR ("creatorId" = user_b AND "readerId" = user_a)
    )
  END;
$$;

CREATE OR REPLACE FUNCTION can_view_profile(viewer_id UUID, target_user_id UUID)
RETURNS boolean
LANGUAGE sql
STABLE
AS $$
  SELECT CASE
    WHEN target_user_id IS NULL THEN false
    WHEN NOT EXISTS (SELECT 1 FROM "User" WHERE id = target_user_id) THEN false
    WHEN viewer_id IS NOT NULL AND viewer_id = target_user_id THEN true
    WHEN viewer_id IS NOT NULL AND is_blocked_bidirectional(viewer_id, target_user_id) THEN false
    WHEN COALESCE((SELECT us."profileVisibility" FROM "UserSettings" us WHERE us."userId" = target_user_id), 'PUBLIC') = 'PUBLIC' THEN true
    WHEN viewer_id IS NULL THEN false
    ELSE EXISTS (
      SELECT 1 FROM "Follows" f
      JOIN "User" u ON u."publisherId" = f."publisherId"
      WHERE f."readerId" = viewer_id AND u.id = target_user_id
    )
  END;
$$;

CREATE OR REPLACE FUNCTION is_muted_by(viewer_id UUID, target_user_id UUID)
RETURNS boolean
LANGUAGE sql
STABLE
AS $$
  SELECT CASE
    WHEN viewer_id IS NULL OR target_user_id IS NULL THEN false
    ELSE EXISTS (
      SELECT 1 FROM "MutedUser"
      WHERE "muterId" = viewer_id AND "mutedId" = target_user_id
    )
  END;
$$;

CREATE OR REPLACE FUNCTION contains_muted_word(viewer_id UUID, text_content TEXT)
RETURNS boolean
LANGUAGE sql
STABLE
AS $$
  SELECT CASE
    WHEN viewer_id IS NULL OR text_content IS NULL OR text_content = '' THEN false
    ELSE EXISTS (
      SELECT 1 FROM "MutedWord"
      WHERE "userId" = viewer_id AND lower(text_content) LIKE '%' || lower(word) || '%'
    )
  END;
$$;

-- Sovereignty: guaranteed author copy
CREATE OR REPLACE FUNCTION article_public_url(article_id TEXT)
RETURNS TEXT AS $$
DECLARE
    v_article RECORD;
    v_category_path TEXT;
BEGIN
    SELECT a.slug,
           a."categoryId",
           p.type,
           p."customDomain",
           p.subdomain,
           p.slug AS publisher_slug
    INTO v_article
    FROM "Article" a
    JOIN "Publisher" p ON p.id = a."publisherId"
    WHERE a.id = article_id;

    IF NOT FOUND THEN
        RETURN NULL;
    END IF;

    IF v_article."categoryId" IS NOT NULL THEN
        WITH RECURSIVE chain AS (
            SELECT c.id, c.slug, c."parentId", 1 AS depth
            FROM "Category" c
            WHERE c.id = v_article."categoryId"
            UNION ALL
            SELECT parent.id, parent.slug, parent."parentId", child.depth + 1
            FROM "Category" parent
            JOIN chain child ON child."parentId" = parent.id
        )
        SELECT string_agg(slug, '/' ORDER BY depth DESC)
        INTO v_category_path
        FROM chain;
    END IF;

    IF v_article."customDomain" IS NOT NULL AND v_article."customDomain" <> '' THEN
        RETURN 'https://' || v_article."customDomain" || '/'
            || COALESCE(v_category_path || '/', '') || v_article.slug;
    ELSIF v_article.subdomain IS NOT NULL AND v_article.subdomain <> '' THEN
        RETURN 'https://' || v_article.subdomain || '.qoe.fi/'
            || COALESCE(v_category_path || '/', '') || v_article.slug;
    ELSIF v_article.type = 'PERSONAL' THEN
        RETURN 'https://qoe.fi/' || v_article.publisher_slug || '/a/' || v_article.slug;
    ELSE
        RETURN 'https://qoe.fi/' || COALESCE(v_category_path || '/', '') || v_article.slug;
    END IF;
END;
$$ LANGUAGE plpgsql STABLE;

-- 6. Espace personnel de l'auteur, créé à la demande s'il manque.
--    Parité avec users.GetOrCreatePersonalPublisher : nom et slug depuis
--    le compte, suffixe en cas de collision.
CREATE OR REPLACE FUNCTION sync_user_to_personal_publisher()
RETURNS TRIGGER AS $$
BEGIN
    IF current_setting('qoe.personal_publisher_provisioning', true) = 'on' THEN
        RETURN NEW;
    END IF;
    IF NEW."publisherId" IS NOT NULL THEN
        UPDATE "Publisher"
        SET slug = COALESCE(NEW.username, slug),
            name = COALESCE(NULLIF(NEW.name, ''), NEW.username, name),
            "logoUrl" = NEW."logoUrl",
            "updatedAt" = now()
        WHERE id = NEW."publisherId"
          AND type = 'PERSONAL'
          AND (
            slug IS DISTINCT FROM NEW.username
            OR name IS DISTINCT FROM COALESCE(NULLIF(NEW.name, ''), NEW.username, name)
            OR "logoUrl" IS DISTINCT FROM NEW."logoUrl"
          );
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE OR REPLACE FUNCTION ensure_personal_publisher(target_user_id UUID)
RETURNS TEXT AS $$
DECLARE
    v_publisher_id TEXT;
    v_publisher_type "PublisherType";
    v_username TEXT;
    v_name TEXT;
    v_logo_url TEXT;
    v_base_slug TEXT;
    v_slug TEXT;
    v_suffix INTEGER := 0;
BEGIN
    -- Sérialise les provisioning concurrents pour le même compte.
    PERFORM pg_advisory_xact_lock(hashtext(target_user_id::text)::bigint);

    SELECT u."publisherId", p.type, u.username, u.name, u."logoUrl"
    INTO v_publisher_id, v_publisher_type, v_username, v_name, v_logo_url
    FROM "User" u
    LEFT JOIN "Publisher" p ON p.id = u."publisherId"
    WHERE u.id = target_user_id;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'utilisateur introuvable: %', target_user_id;
    END IF;

    IF v_publisher_id IS NOT NULL AND v_publisher_type = 'PERSONAL' THEN
        RETURN v_publisher_id;
    END IF;

    IF v_publisher_id IS NOT NULL AND v_publisher_type IS DISTINCT FROM 'PERSONAL' THEN
        RAISE EXCEPTION 'publisher non personnel pour utilisateur %', target_user_id;
    END IF;

    v_base_slug := COALESCE(NULLIF(v_username, ''), 'auteur-' || left(target_user_id::text, 8));
    v_slug := v_base_slug;

    WHILE EXISTS (
        SELECT 1 FROM "Publisher" p
        WHERE lower(p.slug) = lower(v_slug)
    ) LOOP
        v_suffix := v_suffix + 1;
        v_slug := v_base_slug || '-' || v_suffix;
    END LOOP;

    PERFORM set_config('qoe.personal_publisher_provisioning', 'on', true);

    INSERT INTO "Publisher" (
        id, type, name, slug, "logoUrl", "layoutStyle", "updatedAt"
    ) VALUES (
        gen_random_uuid()::text,
        'PERSONAL',
        COALESCE(NULLIF(v_name, ''), NULLIF(v_username, ''), 'Auteur'),
        v_slug,
        NULLIF(v_logo_url, ''),
        'default',
        now()
    )
    RETURNING id INTO v_publisher_id;

    UPDATE "User"
    SET "publisherId" = v_publisher_id, "updatedAt" = now()
    WHERE id = target_user_id;

    PERFORM set_config('qoe.personal_publisher_provisioning', '', true);

    RETURN v_publisher_id;
END;
$$ LANGUAGE plpgsql;

-- 7. Création idempotente de la copie souveraine. Utilisée à la fois par
--    le trigger automatique et par le fork manuel (bouton Studio).
CREATE OR REPLACE FUNCTION ensure_author_sovereign_copy(
    media_article_id TEXT,
    target_author_id UUID DEFAULT NULL,
    claim_now BOOLEAN DEFAULT false,
    override_content TEXT DEFAULT NULL,
    override_title TEXT DEFAULT NULL
)
RETURNS TEXT AS $$
DECLARE
    v_article RECORD;
    v_target_author UUID;
    v_personal_publisher_id TEXT;
    v_existing_id TEXT;
    v_new_id TEXT;
    v_base_slug TEXT;
    v_slug TEXT;
    v_suffix INTEGER := 0;
    v_category_id TEXT;
    v_content TEXT;
    v_title TEXT;
    v_canonical_url TEXT;
    v_attempt INTEGER;
BEGIN
    SELECT a.*, p.type AS publisher_type
    INTO v_article
    FROM "Article" a
    JOIN "Publisher" p ON p.id = a."publisherId"
    WHERE a.id = media_article_id;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'article d''origine introuvable: %', media_article_id;
    END IF;

    v_target_author := COALESCE(target_author_id, v_article."authorId");

    -- L'auteur principal d'un article personnel possède déjà l'original :
    -- il ne peut pas forker vers son propre espace.
    IF v_article.publisher_type <> 'MEDIA' AND v_article."authorId" = v_target_author THEN
        RETURN NULL;
    END IF;

    -- L'article média devient MEDIA_ARCHIVE une seule fois
    IF v_article.publisher_type = 'MEDIA' THEN
        UPDATE "Article"
        SET "canonicalType" = 'MEDIA_ARCHIVE', "updatedAt" = now()
        WHERE id = media_article_id
          AND "canonicalType" = 'ORIGINAL';
    END IF;

    -- Vérifie si une copie existe déjà
    SELECT a.id INTO v_existing_id
    FROM "Article" a
    WHERE a."originArticleId" = media_article_id
      AND a."authorId" = v_target_author
      AND a."isAuthorSovereignCopy" = true
    LIMIT 1;

    IF v_existing_id IS NOT NULL THEN
        IF claim_now THEN
            UPDATE "Article"
            SET "isClaimed" = true,
                "title" = COALESCE(override_title, "title"),
                "content" = COALESCE(override_content, "content"),
                "updatedAt" = now()
            WHERE id = v_existing_id;
        END IF;
        RETURN v_existing_id;
    END IF;

    v_personal_publisher_id := ensure_personal_publisher(v_target_author);

    IF v_personal_publisher_id = v_article."publisherId" THEN
        RAISE EXCEPTION 'publisher personnel identique au publisher d''origine pour article %', media_article_id;
    END IF;

    v_base_slug := COALESCE(NULLIF(v_article.slug, ''), 'article-' || left(v_article.id, 8));
    v_slug := v_base_slug;

    WHILE EXISTS (
        SELECT 1 FROM "Article" a
        WHERE a."publisherId" = v_personal_publisher_id
          AND a.slug = v_slug
    ) LOOP
        v_suffix := v_suffix + 1;
        v_slug := v_base_slug || '-' || v_suffix;
    END LOOP;

    SELECT c.id INTO v_category_id
    FROM "Category" c
    WHERE c."publisherId" = v_personal_publisher_id
      AND c."isDefault" = true
    LIMIT 1;

    v_content := COALESCE(override_content, NULLIF(v_article."draftContent", ''), v_article.content, '');
    v_title := COALESCE(override_title, v_article.title);
    v_canonical_url := article_public_url(media_article_id);

    FOR v_attempt IN 1..10 LOOP
        BEGIN
            v_new_id := NULL;
            INSERT INTO "Article" (
                id, title, slug, content, published, "isPremium", visibility,
                "readingTime", "allowPublicAnnotations", "allowComments", "allowDownload",
                status, "publisherId", "authorId", "categoryId", "seoTitle", "seoDescription",
                "imageUrl", "showOnPersonalProfile", "originArticleId", "canonicalType",
                "isAuthorSovereignCopy", "isClaimed", "canonicalUrl", "updatedAt", "tierId"
            ) VALUES (
                gen_random_uuid()::text, v_title, v_slug, v_content, false,
                v_article."isPremium", v_article.visibility,
                v_article."readingTime", v_article."allowPublicAnnotations",
                v_article."allowComments", v_article."allowDownload",
                'DRAFT', v_personal_publisher_id, v_target_author, v_category_id,
                v_article."seoTitle", v_article."seoDescription",
                v_article."imageUrl", true, media_article_id, 'PERSONAL_FORK',
                true, claim_now, v_canonical_url, now(), v_article."tierId"
            )
            ON CONFLICT DO NOTHING
            RETURNING id INTO v_new_id;

            IF v_new_id IS NOT NULL THEN
                BEGIN
                    INSERT INTO "ArticleAttribution" (
                        id, "articleId", "userId", role, "order", "isVisible",
                        "consentStatus", "consentUpdatedAt", "updatedAt"
                    ) VALUES (
                        gen_random_uuid()::text, v_new_id, v_target_author,
                        'PRIMARY_AUTHOR', 0, true, 'ACCEPTED', now(), now()
                    )
                    ON CONFLICT ("articleId", "userId") DO UPDATE SET
                        role = 'PRIMARY_AUTHOR', "order" = 0, "isVisible" = true,
                        "consentStatus" = 'ACCEPTED', "updatedAt" = now();

                    INSERT INTO "ArticleEvent" ("articleId", "publisherId", "actorId", "type", "toStatus")
                    VALUES (v_new_id, v_personal_publisher_id, v_target_author, 'CREATED', 'DRAFT');
                EXCEPTION WHEN OTHERS THEN
                    RAISE WARNING 'effets de bord de la copie % ignorés: %', v_new_id, SQLERRM;
                END;

                RETURN v_new_id;
            END IF;

            SELECT a.id INTO v_existing_id
            FROM "Article" a
            WHERE a."originArticleId" = media_article_id
              AND a."authorId" = v_target_author
              AND a."isAuthorSovereignCopy" = true
            LIMIT 1;

            IF v_existing_id IS NOT NULL THEN
                IF claim_now THEN
                    UPDATE "Article" SET "isClaimed" = true WHERE id = v_existing_id;
                END IF;
                RETURN v_existing_id;
            END IF;

            v_suffix := v_suffix + 1;
            v_slug := v_base_slug || '-' || v_suffix;
        EXCEPTION WHEN unique_violation THEN
            SELECT a.id INTO v_existing_id
            FROM "Article" a
            WHERE a."originArticleId" = media_article_id
              AND a."authorId" = v_target_author
              AND a."isAuthorSovereignCopy" = true
            LIMIT 1;

            IF v_existing_id IS NOT NULL THEN
                IF claim_now THEN
                    UPDATE "Article" SET "isClaimed" = true WHERE id = v_existing_id;
                END IF;
                RETURN v_existing_id;
            END IF;

            v_suffix := v_suffix + 1;
            v_slug := v_base_slug || '-' || v_suffix;
        END;
    END LOOP;

    RAISE EXCEPTION 'impossible de provisionner la copie pour article % et utilisateur %', media_article_id, v_target_author;
END;
$$ LANGUAGE plpgsql;

-- 8. Trigger : toute entrée en média (soumission ou publication) provisionne
--    la copie dans la même transaction. Un échec annule l'écriture.
CREATE OR REPLACE FUNCTION provision_author_sovereign_copy()
RETURNS TRIGGER AS $$
DECLARE
    r RECORD;
    v_publisher_type "PublisherType";
BEGIN
    IF NEW."status" NOT IN ('SUBMITTED', 'PUBLISHED') THEN
        RETURN NEW;
    END IF;

    -- Création d'un snapshot à la soumission / publication
    INSERT INTO "ArticleSnapshot" ("articleId", "actorId", "title", "content", "reason", "createdAt")
    VALUES (
        NEW.id, NEW."authorId", NEW.title,
        COALESCE(NULLIF(NEW."draftContent", ''), NEW.content, ''),
        CASE WHEN NEW."status" = 'PUBLISHED' THEN 'PUBLISHED' ELSE 'SUBMITTED' END,
        now()
    );

    SELECT p.type INTO v_publisher_type
    FROM "Publisher" p
    WHERE p.id = NEW."publisherId";

    IF v_publisher_type = 'MEDIA' THEN
        PERFORM ensure_author_sovereign_copy(NEW.id, NEW."authorId", false);
    END IF;

    FOR r IN
        SELECT aa."userId"
        FROM "ArticleAttribution" aa
        JOIN "User" u ON u.id = aa."userId"
        LEFT JOIN "Publisher" up ON up.id = u."publisherId"
        WHERE aa."articleId" = NEW.id
          AND aa.role = 'CO_AUTHOR'
          AND aa."consentStatus" = 'ACCEPTED'
          AND aa."userId" <> NEW."authorId"
          AND (u."publisherId" IS NULL OR up.type = 'PERSONAL')
    LOOP
        PERFORM ensure_author_sovereign_copy(NEW.id, r."userId", false);
    END LOOP;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_provision_author_sovereign_copy ON "Article";
CREATE TRIGGER trg_provision_author_sovereign_copy
AFTER INSERT OR UPDATE OF status, published, "publisherId" ON "Article"
FOR EACH ROW
WHEN (NEW."status" IN ('SUBMITTED', 'PUBLISHED'))
EXECUTE FUNCTION provision_author_sovereign_copy();

-- 9. Accord d'un co-auteur : sa copie souveraine est provisionnée même si
--    l'article est déjà publié (00084).
CREATE OR REPLACE FUNCTION provision_coauthor_sovereign_copy()
RETURNS TRIGGER AS $$
DECLARE
    v_article RECORD;
BEGIN
    IF NEW."consentStatus" <> 'ACCEPTED' OR NEW.role <> 'CO_AUTHOR' THEN
        RETURN NEW;
    END IF;

    SELECT a.id, a."authorId", a.status, p.type
    INTO v_article
    FROM "Article" a
    JOIN "Publisher" p ON p.id = a."publisherId"
    WHERE a.id = NEW."articleId";

    IF NOT FOUND THEN
        RETURN NEW;
    END IF;

    IF NEW."userId" = v_article."authorId" THEN
        RETURN NEW;
    END IF;

    IF v_article.status IN ('SUBMITTED', 'PUBLISHED') THEN
        PERFORM ensure_author_sovereign_copy(NEW."articleId", NEW."userId", false);
    END IF;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_provision_coauthor_sovereign_copy ON "ArticleAttribution";
CREATE TRIGGER trg_provision_coauthor_sovereign_copy
AFTER INSERT OR UPDATE OF "consentStatus", role ON "ArticleAttribution"
FOR EACH ROW
WHEN (NEW."consentStatus" = 'ACCEPTED' AND NEW.role = 'CO_AUTHOR')
EXECUTE FUNCTION provision_coauthor_sovereign_copy();

-- 10. Garde de transfert : une archive média dont la copie souveraine vit déjà
--     dans un espace personnel ne peut pas y être déplacée (00084).
CREATE OR REPLACE FUNCTION guard_sovereign_transfer()
RETURNS TRIGGER AS $$
BEGIN
    IF NEW."publisherId" IS DISTINCT FROM OLD."publisherId"
       AND EXISTS (
           SELECT 1 FROM "Publisher" p
           WHERE p.id = NEW."publisherId" AND p.type = 'PERSONAL'
       )
       AND EXISTS (
           SELECT 1 FROM "Article" c
           WHERE c."originArticleId" = NEW.id
             AND c."authorId" = NEW."authorId"
             AND c."isAuthorSovereignCopy" = true
       ) THEN
        RAISE EXCEPTION 'transfert refusé: la copie souveraine de l''article % vit déjà dans un espace personnel', NEW.id
            USING ERRCODE = 'check_violation';
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_guard_sovereign_transfer ON "Article";
CREATE TRIGGER trg_guard_sovereign_transfer
BEFORE UPDATE OF "publisherId" ON "Article"
FOR EACH ROW
EXECUTE FUNCTION guard_sovereign_transfer();

-- ─────────────────────────────────────────────────────────────────────────────
-- Interaction (L45) — registre unique des réactions, sur la cible réelle.
-- Aucun rollup : un like de commentaire ne modifie ni le post racine ni
-- l'article. Voir sql/migrations/00099_interaction_ledger.sql.
-- ─────────────────────────────────────────────────────────────────────────────
CREATE TABLE "Interaction" (
    "id" TEXT NOT NULL,
    "userId" UUID NOT NULL,
    "kind" TEXT NOT NULL,
    "targetType" TEXT NOT NULL DEFAULT 'POST',
    "targetId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Interaction_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "Interaction_kind_check" CHECK ("kind" IN ('LIKE', 'REPOST')),
    CONSTRAINT "Interaction_target_type_check" CHECK ("targetType" IN ('POST', 'ARTICLE')),
    CONSTRAINT "Interaction_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE
);

CREATE UNIQUE INDEX "Interaction_user_kind_target_key"
    ON "Interaction" ("userId", "kind", "targetType", "targetId");
CREATE INDEX "Interaction_target_idx"
    ON "Interaction" ("targetType", "targetId", "kind", "createdAt" DESC);

-- seq : ordre total d'insertion des messages (L46), tie-breaker et curseur.
ALTER TABLE "Message" ADD COLUMN IF NOT EXISTS "seq" BIGSERIAL NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS "Message_seq_key" ON "Message" ("seq");
CREATE INDEX IF NOT EXISTS "Message_conversationId_seq_idx" ON "Message" ("conversationId", "seq" DESC);

-- seq : ordre total d'insertion des verdicts (L46).
ALTER TABLE "RiskDecision" ADD COLUMN IF NOT EXISTS "seq" BIGSERIAL NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS "RiskDecision_seq_key" ON "RiskDecision" ("seq");
CREATE INDEX IF NOT EXISTS "RiskDecision_subject_seq_idx" ON "RiskDecision" ("subjectType", "subjectId", "seq" DESC);

-- Autorité unique du « dernier verdict » (migration 00104).
CREATE VIEW "LatestRiskDecision" AS
SELECT DISTINCT ON ("subjectType", "subjectId") *
FROM "RiskDecision"
ORDER BY "subjectType", "subjectId", "seq" DESC;

CREATE VIEW "LatestNonAllowRiskDecision" AS
SELECT DISTINCT ON ("subjectType", "subjectId") *
FROM "RiskDecision"
WHERE "result" <> 'allow'
ORDER BY "subjectType", "subjectId", "seq" DESC;

-- Autorité unique du dernier article publié par auteur (migration 00105).
CREATE VIEW "LatestArticlePerAuthor" AS
SELECT DISTINCT ON ("authorId")
    "authorId", id, title, embedding, "publisherId"
FROM "Article"
WHERE published = true
ORDER BY "authorId", "createdAt" DESC, id DESC;

-- Langue du contenu (migration 00108).
ALTER TABLE "Post" ADD COLUMN IF NOT EXISTS "language" TEXT NOT NULL DEFAULT '';

-- ─────────────────────────────────────────────────────────────────────────────
-- Suivi des clics e-mail sans pixel (migration 00119).
-- EmailTrackedLink : un lien suivi par message × e-mail × URL (jeton opaque,
-- destination stockée côté serveur). EmailClick : un compteur par lien suivi
-- (donc par e-mail × lien), sans IP ni agent utilisateur.
-- ─────────────────────────────────────────────────────────────────────────────
CREATE TABLE "EmailTrackedLink" (
    "id"             TEXT NOT NULL,
    "token"          TEXT NOT NULL,
    "messageType"    TEXT NOT NULL,
    "messageId"      TEXT NOT NULL,
    "publisherId"    TEXT NOT NULL,
    "email"          TEXT NOT NULL,
    "urlHash"        TEXT NOT NULL,
    "destinationUrl" TEXT NOT NULL,
    "createdAt"      TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EmailTrackedLink_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "EmailTrackedLink_messageType_check" CHECK ("messageType" IN (
        'newsletter_issue', 'article_release'
    ))
);

CREATE UNIQUE INDEX "EmailTrackedLink_token_key"
    ON "EmailTrackedLink"("token");

CREATE UNIQUE INDEX "EmailTrackedLink_message_email_url_key"
    ON "EmailTrackedLink"("messageType", "messageId", "email", "urlHash");

CREATE INDEX "EmailTrackedLink_publisher_idx"
    ON "EmailTrackedLink"("publisherId", "createdAt" DESC);

CREATE TABLE "EmailClick" (
    "id"              TEXT NOT NULL,
    "linkId"          TEXT NOT NULL,
    "email"           TEXT NOT NULL,
    "messageType"     TEXT NOT NULL,
    "messageId"       TEXT NOT NULL,
    "publisherId"     TEXT NOT NULL,
    "destinationUrl"  TEXT NOT NULL,
    "clicks"          INTEGER NOT NULL DEFAULT 1,
    "firstClickedAt"  TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastClickedAt"   TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EmailClick_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "EmailClick_linkId_fkey" FOREIGN KEY ("linkId")
        REFERENCES "EmailTrackedLink"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "EmailClick_linkId_key" ON "EmailClick"("linkId");
CREATE INDEX "EmailClick_publisher_message_idx"
    ON "EmailClick"("publisherId", "messageType", "messageId");
CREATE INDEX "EmailClick_lastClickedAt_idx"
    ON "EmailClick"("lastClickedAt" DESC);

CREATE TABLE "PushToken" (
    "id"         TEXT NOT NULL DEFAULT gen_random_uuid()::text,
    "userId"     UUID NOT NULL,
    "token"      TEXT NOT NULL,
    "platform"   TEXT NOT NULL,
    "createdAt"  TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt"  TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PushToken_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "PushToken_userId_fkey" FOREIGN KEY ("userId")
        REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "PushToken_token_key" UNIQUE ("token"),
    CONSTRAINT "PushToken_platform_check" CHECK ("platform" IN ('ios', 'android', 'web')),
    CONSTRAINT "PushToken_token_length_check" CHECK (char_length("token") BETWEEN 8 AND 512)
);

CREATE INDEX "PushToken_userId_idx" ON "PushToken"("userId");

CREATE TABLE "EmailSenderIdentity" (
    "id" TEXT NOT NULL,
    "publisherId" TEXT,
    "localPart" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'active',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "retiredAt" TIMESTAMP(3),
    "retiredReason" TEXT,

    CONSTRAINT "EmailSenderIdentity_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "EmailSenderIdentity_localPart_key" UNIQUE ("localPart"),
    CONSTRAINT "EmailSenderIdentity_publisherId_key" UNIQUE ("publisherId"),
    CONSTRAINT "EmailSenderIdentity_publisherId_fkey" FOREIGN KEY ("publisherId")
        REFERENCES "Publisher"("id") ON UPDATE CASCADE ON DELETE SET NULL,
    CONSTRAINT "EmailSenderIdentity_status_check" CHECK ("status" IN ('active', 'retired'))
);

CREATE INDEX "EmailSenderIdentity_publisherId_idx" ON "EmailSenderIdentity"("publisherId");
CREATE INDEX "EmailSenderIdentity_status_idx" ON "EmailSenderIdentity"("status");
