-- Removes a leftover template upload rule that names a bucket which does not
-- exist ("YOUR_BUCKET_NAME"). No files, buckets or other rules are touched.
DROP POLICY IF EXISTS "Allow authenticated image uploads" ON storage.objects;
