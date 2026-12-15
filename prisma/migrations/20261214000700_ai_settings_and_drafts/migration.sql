CREATE TABLE "AiSettings" (
    "id" INTEGER NOT NULL PRIMARY KEY CHECK ("id" = 1),
    "chatEnabled" BOOLEAN NOT NULL DEFAULT true,
    "chatModel" TEXT NOT NULL,
    "chatInstructions" TEXT NOT NULL,
    "gradingEnabled" BOOLEAN NOT NULL DEFAULT false,
    "gradingModel" TEXT NOT NULL,
    "gradingInstructions" TEXT NOT NULL,
    "updatedAt" DATETIME NOT NULL
);

ALTER TABLE "PracticeSubmission" ADD COLUMN "aiDraft" JSONB;
