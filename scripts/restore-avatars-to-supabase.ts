import fs from 'node:fs';
import path from 'node:path';
import { ENV } from '../src/config/env';
import { getDbPool, closeDbPool } from '../src/db/db';

async function main() {
  if (!ENV.SUPABASE_URL || !ENV.SUPABASE_SERVICE_ROLE_KEY) {
    console.error(
      'Falta SUPABASE_SERVICE_ROLE_KEY en backend/.env. Agrégalo desde Supabase -> Project Settings -> API -> service_role y vuelve a ejecutar.'
    );
    process.exit(1);
  }

  const pool = getDbPool();
  if (!pool) {
    console.error('No se pudo inicializar el pool de PostgreSQL.');
    process.exit(1);
  }

  const uploadsDir = path.join(process.cwd(), 'uploads');
  const bucket = ENV.SUPABASE_STORAGE_BUCKET || 'profile-images';

  const { rows } = await pool.query<{ id: string; role: string; avatar_url: string }>(
    `SELECT id, role, avatar_url FROM users
     WHERE avatar_url IS NOT NULL AND avatar_url <> ''
       AND avatar_url NOT LIKE '%supabase.co/storage%'`
  );

  console.log(`Encontrados ${rows.length} usuarios con avatar fuera de Supabase Storage.`);
  let restored = 0;
  let missing = 0;

  for (const user of rows) {
    const filename = user.avatar_url.split('/').pop()?.split('?')[0];
    if (!filename) continue;

    const localPath = path.join(uploadsDir, filename);
    if (!fs.existsSync(localPath)) {
      missing += 1;
      continue;
    }

    const buffer = await fs.promises.readFile(localPath);
    const ext = path.extname(filename).toLowerCase();
    const contentType =
      ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : 'image/jpeg';

    const uploadUrl = `${ENV.SUPABASE_URL}/storage/v1/object/${bucket}/${filename}`;
    const res = await fetch(uploadUrl, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${ENV.SUPABASE_SERVICE_ROLE_KEY}`,
        apikey: ENV.SUPABASE_SERVICE_ROLE_KEY,
        'Content-Type': contentType,
        'x-upsert': 'true',
      },
      body: new Uint8Array(buffer),
    });

    if (!res.ok) {
      const txt = await res.text().catch(() => '');
      console.error(`Error subiendo ${filename} (${res.status}): ${txt}`);
      continue;
    }

    const publicUrl = `${ENV.SUPABASE_URL}/storage/v1/object/public/${bucket}/${filename}`;
    await pool.query('UPDATE users SET avatar_url = $1, updated_at = NOW() WHERE id = $2', [
      publicUrl,
      user.id,
    ]);
    restored += 1;
    console.log(`Restaurado ${user.role} ${user.id} -> ${publicUrl}`);
  }

  console.log(`Resumen: ${restored} restaurados en Supabase Storage, ${missing} sin archivo local.`);
  await closeDbPool();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
