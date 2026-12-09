import { runRecommendationPipeline } from '../src/pipeline.js';

export async function POST(request) {
  try {
    const body = await request.json().catch(() => ({}));
    const result = await runRecommendationPipeline(body);
    return Response.json(result);
  } catch (err) {
    return Response.json({ error: err?.message || 'Recommendation failed' }, { status: 400 });
  }
}
