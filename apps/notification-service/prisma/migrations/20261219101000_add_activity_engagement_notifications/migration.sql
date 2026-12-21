-- Additive M3: activity like / comment notification types.
-- Do NOT apply until the project owner has reviewed this SQL.
-- Existing notification rows are unchanged.

ALTER TYPE "notification_type" ADD VALUE 'ACTIVITY_LIKED';
ALTER TYPE "notification_type" ADD VALUE 'ACTIVITY_COMMENTED';
ALTER TYPE "notification_resource_type" ADD VALUE 'ACTIVITY';
