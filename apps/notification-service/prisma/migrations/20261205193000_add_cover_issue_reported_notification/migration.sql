-- AlterEnum: cover-report admin notifications (additive).
ALTER TYPE "notification_type" ADD VALUE 'COVER_ISSUE_REPORTED';

-- AlterEnum: deep-link target for cover issue reports.
ALTER TYPE "notification_resource_type" ADD VALUE 'COVER_REPORT';
