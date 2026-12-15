CREATE TABLE "ModuleUnlock" (
  "userId" TEXT NOT NULL,
  "courseId" TEXT NOT NULL,
  "moduleId" TEXT NOT NULL,
  "source" TEXT NOT NULL,
  PRIMARY KEY ("userId", "courseId", "moduleId", "source")
);
