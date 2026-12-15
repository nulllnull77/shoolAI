CREATE TABLE "ReviewAssignment" (
  "userId" TEXT NOT NULL REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "courseId" TEXT NOT NULL REFERENCES "Course"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  PRIMARY KEY ("userId", "courseId")
);
CREATE INDEX "ReviewAssignment_courseId_idx" ON "ReviewAssignment"("courseId");
