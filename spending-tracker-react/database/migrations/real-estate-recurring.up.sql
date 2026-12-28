BEGIN;

-- The API handles transaction deletion and cleans up private receipt files.
REVOKE DELETE ON public."RealEstateTransactions" FROM PUBLIC, authenticated;

ALTER TABLE public."RealEstateTransactions"
  ADD COLUMN "RepeatFrequency" text
    CHECK ("RepeatFrequency" IN ('DAILY', 'WEEKLY', 'MONTHLY', 'YEARLY')),
  ADD COLUMN "RepeatPostedThrough" date;

-- Changes to an existing schedule take effect going forward. Its original
-- transaction and any generated entries remain ordinary ledger entries.
CREATE FUNCTION public.advance_real_estate_repeat_cursor()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF NEW."RepeatFrequency" IS NOT NULL
     AND (NEW."RepeatFrequency" IS DISTINCT FROM OLD."RepeatFrequency"
          OR NEW."Date" IS DISTINCT FROM OLD."Date") THEN
    NEW."RepeatPostedThrough" := GREATEST(OLD."RepeatPostedThrough", CURRENT_DATE - 1);
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "trg_RealEstateTransactions_advance_repeat_cursor"
  BEFORE UPDATE OF "RepeatFrequency", "Date" ON public."RealEstateTransactions"
  FOR EACH ROW EXECUTE FUNCTION public.advance_real_estate_repeat_cursor();

CREATE INDEX "IX_RealEstateTransactions_ActiveRepeats"
  ON public."RealEstateTransactions" ("AccountId", "RealEstateTransactionId")
  WHERE "RepeatFrequency" IS NOT NULL;

CREATE FUNCTION public.post_due_real_estate_transactions(p_account_id integer)
RETURNS void
LANGUAGE plpgsql
SECURITY INVOKER
-- The account policies and existing triggers resolve their helpers in public.
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  schedule public."RealEstateTransactions"%ROWTYPE;
  posted_through date;
  step_interval interval;
  next_date date;
  occurrence integer;
  elapsed interval;
BEGIN
  -- RLS scopes the locked schedules and the inserted rows to account members.
  -- A saved cursor and row lock prevent repeats on refresh or concurrent loads.
  FOR schedule IN
    SELECT *
    FROM public."RealEstateTransactions"
    WHERE "AccountId" = p_account_id
      AND "RepeatFrequency" IS NOT NULL
      AND "Date" < CURRENT_DATE
      AND ("RepeatPostedThrough" IS NULL OR "RepeatPostedThrough" < CURRENT_DATE)
    ORDER BY "RealEstateTransactionId"
    FOR UPDATE
  LOOP
    posted_through := GREATEST(schedule."Date", schedule."RepeatPostedThrough");
    elapsed := pg_catalog.age(posted_through, schedule."Date");

    CASE schedule."RepeatFrequency"
      WHEN 'DAILY' THEN
        step_interval := interval '1 day';
        occurrence := posted_through - schedule."Date" + 1;
      WHEN 'WEEKLY' THEN
        step_interval := interval '1 week';
        occurrence := (posted_through - schedule."Date") / 7 + 1;
      WHEN 'MONTHLY' THEN
        step_interval := interval '1 month';
        occurrence := GREATEST(1, EXTRACT(YEAR FROM elapsed)::integer * 12 + EXTRACT(MONTH FROM elapsed)::integer);
      WHEN 'YEARLY' THEN
        step_interval := interval '1 year';
        occurrence := GREATEST(1, EXTRACT(YEAR FROM elapsed)::integer);
    END CASE;

    LOOP
      -- Always measure from the first date so Jan 31 → Feb 28 → Mar 31.
      next_date := (schedule."Date" + step_interval * occurrence)::date;
      EXIT WHEN next_date > CURRENT_DATE;
      IF next_date > posted_through THEN
        INSERT INTO public."RealEstateTransactions"
          ("AccountId", "RealEstatePropertyId", "RealEstateUnitId", "RealEstateCategoryId",
           "Date", "Amount", "Vendor", "Description", "Notes")
        VALUES
          (schedule."AccountId", schedule."RealEstatePropertyId", schedule."RealEstateUnitId",
           schedule."RealEstateCategoryId", next_date, schedule."Amount", schedule."Vendor",
           schedule."Description", schedule."Notes");
      END IF;
      occurrence := occurrence + 1;
    END LOOP;

    UPDATE public."RealEstateTransactions"
    SET "RepeatPostedThrough" = CURRENT_DATE
    WHERE "RealEstateTransactionId" = schedule."RealEstateTransactionId";
  END LOOP;
END;
$$;

REVOKE ALL ON FUNCTION public.post_due_real_estate_transactions(integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.post_due_real_estate_transactions(integer) TO authenticated;

NOTIFY pgrst, 'reload schema';
COMMIT;
