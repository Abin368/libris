-- Stage 2: enforce NOT NULL on libris_id.
--
-- DEPLOYMENT ORDER (mandatory):
--   1. Apply Stage 1 migration `20261211123000_add_libris_id_and_registration_events`
--   2. Deploy User Service code that assigns libris_id on create / lazy fill
--   3. Enable Auth outbox publisher + User registration consumer
--   4. Run Auth user-registration backfill (emits UserRegistered.v1)
--   5. Run User Service libris-id backfill for any profiles still missing an ID
--   6. Verify: SELECT COUNT(*) FROM user_profiles WHERE libris_id IS NULL;  → 0
--   7. Only then apply THIS migration
--
-- Do NOT apply this migration before step 6. Rolling back Stage 2:
--   ALTER TABLE "user_profiles" ALTER COLUMN "libris_id" DROP NOT NULL;

ALTER TABLE "user_profiles" ALTER COLUMN "libris_id" SET NOT NULL;
