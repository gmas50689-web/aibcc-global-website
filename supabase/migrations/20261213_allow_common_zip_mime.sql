-- Allow ZIP files uploaded by browsers that use the common x-zip-compressed MIME type.
update storage.buckets
set allowed_mime_types = array_append(allowed_mime_types, 'application/x-zip-compressed')
where id = 'aibcc-digital-products'
  and not ('application/x-zip-compressed' = any(allowed_mime_types));
