-- Additive M2: friend-request notification types.
-- Do NOT apply until the project owner has reviewed this SQL.
-- Existing notification rows are unchanged. Resource type USER is reused.

ALTER TYPE "notification_type" ADD VALUE 'FRIEND_REQUEST_SENT';
ALTER TYPE "notification_type" ADD VALUE 'FRIEND_REQUEST_ACCEPTED';
