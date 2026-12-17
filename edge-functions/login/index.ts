import { createClient } from 'npm:@supabase/supabase-js@2';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const SERVICE_KEY  = Deno.env.get('APP_SERVICE_KEY')!;

const db = createClient(SUPABASE_URL, SERVICE_KEY);

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS'
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...CORS_HEADERS }
  });
}

async function sha256Hex(input: string): Promise<string> {
  const data = new TextEncoder().encode(input);
  const hashBuffer = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(hashBuffer)).map((b) => b.toString(16).padStart(2, '0')).join('');
}

function randomToken(): string {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return Array.from(bytes).map((b) => b.toString(16).padStart(2, '0')).join('');
}

// Lockout (security scan 17 Dec 2026, finding 7): counted per name AND address,
// so a stranger can no longer lock someone out by typing wrong PINs on their name.
// A looser per-name ceiling still stops a guesser who keeps changing address.
const ADDR_MAX = 5;            // wrong PINs from one address on one name ...
const ADDR_LOCK_MS = 15 * 60 * 1000;
const NAME_MAX = 50;           // ... and from all addresses together
const NAME_LOCK_MS = 60 * 60 * 1000;
const WRONG = 'Wrong name or PIN.';

async function failKeys(req: Request, name: string): Promise<[string, string]> {
  const ip = (req.headers.get('x-forwarded-for') || '').split(',')[0].trim() || 'unknown';
  return [`${name}|ip:${(await sha256Hex(ip)).slice(0, 16)}`, `${name}|all`];
}

async function lockedFor(key: string): Promise<number> {
  const { data } = await db.from('login_failures').select('locked_until').eq('player_name', key).maybeSingle();
  const until = data?.locked_until ? new Date(data.locked_until as string).getTime() : 0;
  return until > Date.now() ? until - Date.now() : 0;
}

async function bump(key: string, max: number, lockMs: number): Promise<void> {
  const { data: existing } = await db.from('login_failures').select('attempt_count').eq('player_name', key).maybeSingle();
  const count = (existing?.attempt_count || 0) + 1;
  const full = count >= max;
  await db.from('login_failures').upsert({
    player_name: key,
    attempt_count: full ? 0 : count,
    locked_until: full ? new Date(Date.now() + lockMs).toISOString() : null,
    updated_at: new Date().toISOString()
  });
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: CORS_HEADERS });
  if (req.method !== 'POST') return json({ error: 'Method not allowed.' }, 405);

  let body: any;
  try { body = await req.json(); } catch { return json({ error: 'Invalid request.' }, 400); }

  const name = String(body?.name || '').trim();
  const pin = String(body?.pin || '');
  if (!name || !pin) return json({ error: 'Name and PIN required.' }, 400);

  const [addrKey, nameKey] = await failKeys(req, name);
  const wait = Math.max(await lockedFor(addrKey), await lockedFor(nameKey));
  if (wait > 0) {
    const mins = Math.ceil(wait / 60000);
    return json({ error: `Too many attempts. Try again in ${mins} minute${mins === 1 ? '' : 's'}.` }, 429);
  }

  // PINs are stored as bcrypt of their SHA-256; the database does the comparison.
  // An unknown name and a wrong PIN get the same answer.
  const { data: ok, error: chkErr } = await db.rpc('check_pin', { p_name: name, p_hash: await sha256Hex(pin) });
  if (chkErr) return json({ error: 'Server error.' }, 500);

  if (!ok) {
    await bump(addrKey, ADDR_MAX, ADDR_LOCK_MS);
    await bump(nameKey, NAME_MAX, NAME_LOCK_MS);
    return json({ error: WRONG }, 401);
  }

  await db.from('login_failures').delete().in('player_name', [addrKey, nameKey, name]);

  const token = randomToken();
  const { error: insErr } = await db.from('sessions').insert({
    token,
    player_name: name,
    expires_at: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString()
  });
  if (insErr) return json({ error: 'Server error.' }, 500);

  return json({ token, name });
});
