import Groq from 'groq-sdk';
import { env } from '../config/env';
import { AppError } from '../utils/errors';

export type ChatMessage = {
  role: 'system' | 'user' | 'assistant';
  content: string;
};

function getClient() {
  if (!env.groqApiKey) {
    throw new AppError(
      503,
      'AI_NOT_CONFIGURED',
      'GROQ_API_KEY is not set. Add it to .env to enable AI features.'
    );
  }
  return new Groq({ apiKey: env.groqApiKey });
}

export async function groqChat(messages: ChatMessage[], maxTokens = 1024): Promise<string> {
  const client = getClient();
  try {
    const res = await client.chat.completions.create({
      model: env.groqModel,
      messages,
      max_tokens: maxTokens,
    });
    return res.choices[0]?.message?.content?.trim() || '';
  } catch (err: unknown) {
    const status = (err as { status?: number })?.status;
    const code = (err as { code?: string })?.code;
    if (status === 401 || code === 'invalid_api_key') {
      throw new AppError(
        503,
        'AI_AUTH_FAILED',
        'GROQ_API_KEY is invalid or expired. Create a new key in the Groq Console.'
      );
    }
    throw err;
  }
}
