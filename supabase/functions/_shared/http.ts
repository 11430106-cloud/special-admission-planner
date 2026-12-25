import { createClient } from 'npm:@supabase/supabase-js@2';
import { UserError } from './error.ts';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers':
    'authorization, x-client-info, apikey, content-type',
};

export const admin = createClient(
  Deno.env.get('SUPABASE_URL')!,
  Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
  { auth: { persistSession: false } },
);

async function userId(req: Request): Promise<string> {
  const token = req.headers.get('authorization')?.replace(/^Bearer /, '') ?? '';
  const { data } = await admin.auth.getUser(token);
  if (!data.user) throw new UserError('請重新登入', 401);
  return data.user.id;
}

/** 登入的人才能呼叫 */
export function handle(
  name: string,
  handler: (req: Request, user: string) => Promise<object>,
) {
  Deno.serve(async (req) => {
    if (req.method === 'OPTIONS') return new Response(null, { headers: cors });
    try {
      return Response.json(await handler(req, await userId(req)), { headers: cors });
    } catch (e) {
      if (!(e instanceof UserError)) console.error(name, e);
      const { message, status } =
        e instanceof UserError ? e : new UserError('現在連不上，請再試一次', 500);
      return Response.json({ error: message }, { status, headers: cors });
    }
  });
}
