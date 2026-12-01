// ai-select / ai-plan / ai-explain 공통 HTTP 껍데기 (Deno 전용). 로직은 handler.ts · pipeline.ts 에 있다.
// 시크릿: OPENAI_API_KEY (필수), OPENAI_MODEL (기본 gpt-6.1-terra), OPENAI_REASONING_EFFORT (기본 medium), AI_TIMEOUT_MS (기본 110000)
import { createClient } from 'npm:@supabase/supabase-js@2.45.4';
import { createProvider } from './ai/index.mjs';
import { handleStage } from './handler.ts';
import type { Deps } from './pipeline.ts';
import { SupabaseStore } from './supabase-store.ts';

export const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const err = (status: number, code: string, message: string) => Response.json({ error: { code, message, retryable: false } }, { status, headers: CORS });

export function serveStage(stage: 'select' | 'plan' | 'activities' | 'explain') {
  return async (req: Request): Promise<Response> => {
    if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
    if (req.method !== 'POST') return new Response('Method Not Allowed', { status: 405, headers: CORS });

    const apiKey = Deno.env.get('OPENAI_API_KEY') ?? Deno.env.get('LLM_API_KEY');
    if (!apiKey) return err(500, 'LLM_NOT_CONFIGURED', 'OPENAI_API_KEY 시크릿이 없어요');
    const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
    const token = (req.headers.get('Authorization') ?? '').replace('Bearer ', '');
    const { data } = await admin.auth.getUser(token);
    if (!data?.user) return err(401, 'UNAUTHORIZED', '로그인이 필요해요');

    let body: unknown;
    try {
      body = await req.json();
    } catch {
      return err(400, 'BAD_REQUEST', 'JSON이 아니에요');
    }
    const model = Deno.env.get('OPENAI_MODEL') ?? 'gpt-6.1-terra';
    const effort = Deno.env.get('OPENAI_REASONING_EFFORT') ?? 'medium';
    const timeoutMs = Number(Deno.env.get('AI_TIMEOUT_MS') ?? 110000);
    const deps: Deps = {
      store: new SupabaseStore(admin),
      makeProvider: (onUsage) => createProvider({ apiKey, model, effort, timeoutMs, onUsage }),
      now: () => Date.now(),
      newId: () => crypto.randomUUID(),
      config: { model, effort },
    };
    const out = await handleStage(deps, data.user.id, stage, body);
    return Response.json(out.json, { status: out.status, headers: CORS });
  };
}
