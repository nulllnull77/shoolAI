CREATE TABLE "PracticeDraft" ("userId" TEXT NOT NULL, "courseId" TEXT NOT NULL, "lessonId" TEXT NOT NULL, "version" TEXT NOT NULL, "text" TEXT NOT NULL, PRIMARY KEY ("userId", "courseId", "lessonId", "version"));
CREATE TABLE "PracticeSubmission" ("id" TEXT NOT NULL PRIMARY KEY, "userId" TEXT NOT NULL, "courseId" TEXT NOT NULL, "lessonId" TEXT NOT NULL, "requestId" TEXT NOT NULL, "version" TEXT NOT NULL, "rubric" JSONB NOT NULL, "text" TEXT NOT NULL, "scores" JSONB, "comment" TEXT, "passed" BOOLEAN, "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP);
CREATE UNIQUE INDEX "PracticeSubmission_userId_courseId_lessonId_requestId_key" ON "PracticeSubmission"("userId", "courseId", "lessonId", "requestId");
CREATE INDEX "PracticeSubmission_userId_courseId_lessonId_version_idx" ON "PracticeSubmission"("userId", "courseId", "lessonId", "version");
CREATE INDEX "PracticeSubmission_courseId_passed_createdAt_idx" ON "PracticeSubmission"("courseId", "passed", "createdAt");
