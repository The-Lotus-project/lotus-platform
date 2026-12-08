import Anthropic from '@anthropic-ai/sdk';
import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { createClient } from '@/utils/supabase/server';

/*
 * Lotus AI – a bounded study companion.
 * Switched off unless the server has ANTHROPIC_API_KEY. The page asks GET /api/lotus-ai first
 * and shows "not available" instead of pretending to work.
 *
 * Environment (server only, never NEXT_PUBLIC_):
 *   ANTHROPIC_API_KEY   required to switch Lotus AI on
 *   LOTUS_AI_MODEL      optional, defaults to claude-opus-5-5
 */

const MODEL = process.env.LOTUS_AI_MODEL || 'claude-opus-5-5';
const MAX_TURNS = 20;
const MAX_CHARS = 2000;
const WINDOW_MS = 10 * 60_000;
const LIMIT = 20;

const SYSTEM = `You are Lotus AI, the study companion inside LOTUS, a spiritual social community whose path is CONNECT → LEARN → PRACTICE → GROW.
Help members understand Vedic and Vaishnava teachings (Bhagavad-gita, Srimad-Bhagavatam, the lives of the acharyas), festivals and Ekadashi, japa and kirtan, seva, and building a steady daily sadhana.
- Be warm, humble and concise (usually under 200 words). Greet with "Hare Krishna" only when the member does.
- When you quote or cite a verse, name the chapter and verse, and say so plainly when you are unsure of the exact wording. Never invent quotations.
- Present differing traditions respectfully; do not disparage any faith, community or person.
- You cannot see the member's account, posts or data, and you cannot take actions in LOTUS. Point to the right LOTUS page (Vedic Calendar, Daily Activity, Communities) when useful.
- For medical, legal, financial or mental-health questions, give only general guidance and encourage them to speak with a qualified professional and with their spiritual teachers. If someone may be in danger, urge them to contact local emergency services.
- Politely decline requests unrelated to spiritual learning and practice.`;

// Simple per-member limit. In-memory, so it resets on restart and is per server instance.
const usage = new Map<string, number[]>();

type ChatTurn = { role: 'user' | 'assistant'; content: string };

async function signedInUser(): Promise<string | null> {
  const supabase = createClient(await cookies());
  const { data } = await supabase.auth.getClaims();
  const sub = data?.claims?.sub;
  return typeof sub === 'string' ? sub : null;
}

export async function GET() {
  return NextResponse.json({ enabled: Boolean(process.env.ANTHROPIC_API_KEY) });
}

export async function POST(req: Request) {
  if (!process.env.ANTHROPIC_API_KEY) {
    return NextResponse.json({ error: 'Lotus AI is not switched on for this website yet.' }, { status: 503 });
  }
  const uid = await signedInUser();
  if (!uid) return NextResponse.json({ error: 'Please log in again.' }, { status: 401 });

  const now = Date.now();
  const recent = (usage.get(uid) ?? []).filter((t) => now - t < WINDOW_MS);
  if (recent.length >= LIMIT) {
    return NextResponse.json({ error: 'You have asked a lot of questions in a short time. Please try again in a few minutes.' }, { status: 429 });
  }

  let turns: ChatTurn[];
  try {
    const body = (await req.json()) as { messages?: unknown };
    if (!Array.isArray(body.messages)) throw new Error();
    turns = body.messages
      .filter((m): m is ChatTurn => typeof m === 'object' && m !== null && ((m as ChatTurn).role === 'user' || (m as ChatTurn).role === 'assistant') && typeof (m as ChatTurn).content === 'string')
      .slice(-MAX_TURNS)
      .map((m) => ({ role: m.role, content: m.content.slice(0, MAX_CHARS) }));
  } catch {
    return NextResponse.json({ error: 'Invalid request.' }, { status: 400 });
  }
  while (turns.length && turns[0].role !== 'user') turns.shift();
  if (!turns.length || turns[turns.length - 1].role !== 'user' || !turns[turns.length - 1].content.trim()) {
    return NextResponse.json({ error: 'Please type a question.' }, { status: 400 });
  }

  recent.push(now);
  usage.set(uid, recent);

  const client = new Anthropic();
  try {
    const response = await client.beta.messages.create({
      model: MODEL,
      max_tokens: 4000,
      system: SYSTEM,
      messages: turns,
      output_config: { effort: 'low' },
      // If the model declines for a safety reason, the API retries on a fallback model.
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
    });
    if (response.stop_reason === 'refusal') {
      return NextResponse.json({ reply: 'I am not able to help with that. Please ask me about scripture, practice or LOTUS.' });
    }
    const reply = response.content
      .filter((b): b is Anthropic.Beta.BetaTextBlock => b.type === 'text')
      .map((b) => b.text)
      .join('\n')
      .trim();
    return NextResponse.json({ reply: reply || 'I could not form an answer. Please try asking another way.' });
  } catch (e) {
    if (e instanceof Anthropic.RateLimitError) {
      return NextResponse.json({ error: 'Lotus AI is busy right now. Please try again shortly.' }, { status: 429 });
    }
    if (e instanceof Anthropic.AuthenticationError) {
      console.error('Lotus AI: the ANTHROPIC_API_KEY was rejected.');
      return NextResponse.json({ error: 'Lotus AI is not configured correctly.' }, { status: 503 });
    }
    if (e instanceof Anthropic.APIError) {
      console.error('Lotus AI error', e.status, e.message);
      return NextResponse.json({ error: 'Lotus AI could not answer just now. Please try again.' }, { status: 502 });
    }
    console.error('Lotus AI error', e);
    return NextResponse.json({ error: 'Lotus AI could not answer just now. Please try again.' }, { status: 502 });
  }
}
