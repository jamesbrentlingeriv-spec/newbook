import { getFreeModels } from '../src/ai/openrouter.js';

export async function GET() {
  const models = await getFreeModels();
  return Response.json({ models });
}
