-- Migración 008: Clasificador de tipo de publicación en job_offers (DT-24)
-- Permite separar Convocatorias de Pruebas ('prueba') de Ofertas Directas de Clubes ('oferta_club').

ALTER TABLE job_offers
  ADD COLUMN IF NOT EXISTS offer_type VARCHAR(30);

UPDATE job_offers j
SET offer_type = CASE
  WHEN EXISTS (
    SELECT 1 FROM scouts s
    LEFT JOIN users u ON s.user_id = u.id
    WHERE s.id = j.scout_id
      AND (s.organization_name = 'Jugador Libre Oficial' OR u.email = 'soportejugadorlibre@gmail.com')
  )
  OR j.position_sought ILIKE '%prueba abierta%'
  THEN 'prueba'
  ELSE 'oferta_club'
END
WHERE j.offer_type IS NULL;

CREATE INDEX IF NOT EXISTS idx_jobs_offer_type
  ON job_offers (offer_type);
