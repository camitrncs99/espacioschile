import { readFileSync } from 'fs';

// Keep local Docker connections unchanged; require verified TLS for Supabase.
export function databaseSsl(): false | { ca: string; rejectUnauthorized: true } {
  const host = process.env.DB_HOST || '127.0.0.1';
  const supabase = /(?:[.]supabase[.]co|[.]pooler[.]supabase[.]com)$/i.test(host);

  if (process.env.DB_SSL !== 'true') {
    if (supabase) {
      throw new Error('Supabase requiere DB_SSL=true y un certificado CA');
    }
    return false;
  }

  const caPath = process.env.DB_SSL_CA_PATH;
  if (!caPath) {
    throw new Error('DB_SSL_CA_PATH debe apuntar al certificado CA de la base de datos');
  }

  return { ca: readFileSync(caPath, 'utf8'), rejectUnauthorized: true };
}
