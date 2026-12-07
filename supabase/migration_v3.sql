-- Migration v3: Source of Property (Owner / Dealer / Developer) + Source Name & Source Location + Furniture category
-- Run this in Supabase SQL Editor without dropping existing data.

-- 1. Add source, source_name, and source_location columns to properties table
ALTER TABLE public.properties
ADD COLUMN IF NOT EXISTS source TEXT DEFAULT 'Owner';

ALTER TABLE public.properties
ADD COLUMN IF NOT EXISTS source_name TEXT;

ALTER TABLE public.properties
ADD COLUMN IF NOT EXISTS source_location TEXT;

-- 2. Update category CHECK constraint to allow 'furniture'
ALTER TABLE public.properties
DROP CONSTRAINT IF EXISTS properties_category_check;

ALTER TABLE public.properties
ADD CONSTRAINT properties_category_check
CHECK (category IN ('rent', 'buy', 'commercial', 'furniture'));
