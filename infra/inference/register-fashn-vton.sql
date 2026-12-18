-- Adds the generative try-on model to the registry, switched off. Run once, then turn both on in
-- Admin -> Flags & models when the server is up. The newest active model names the render cache, so looks made
-- by the old compositor are not shown again. cost_rwf: replace with your own GPU cost per render.
INSERT INTO "ModelVersion" (id, provider, name, version, tier, status, "costRwf") VALUES
  ('fashn-vton@1.5-preview', 'self-hosted', 'FASHN VTON', '1.5', 'PREVIEW', 'INACTIVE', 14),
  ('fashn-vton@1.5-hd', 'self-hosted', 'FASHN VTON HD', '1.5', 'HD', 'INACTIVE', 20)
ON CONFLICT (id) DO NOTHING;
