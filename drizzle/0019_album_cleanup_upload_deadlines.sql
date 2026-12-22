ALTER TABLE "gallery_photos" ADD COLUMN "upload_expires_at" timestamp with time zone;
ALTER TABLE "gallery_media_cleanup" ADD COLUMN "not_before" timestamp with time zone;
