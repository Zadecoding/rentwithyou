-- Migration v2: Add property source column & furniture category support
-- Run this in Supabase SQL Editor without dropping existing data.

-- 1. Add 'source' column to properties table
ALTER TABLE public.properties
ADD COLUMN IF NOT EXISTS source TEXT DEFAULT 'Website';

-- 2. Update category CHECK constraint to allow 'furniture'
ALTER TABLE public.properties
DROP CONSTRAINT IF EXISTS properties_category_check;

ALTER TABLE public.properties
ADD CONSTRAINT properties_category_check
CHECK (category IN ('rent', 'buy', 'commercial', 'furniture'));
