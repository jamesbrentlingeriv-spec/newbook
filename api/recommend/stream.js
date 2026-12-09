import { runRecommendationPipeline } from '../../src/pipeline.js';

export async function POST(request) {
  let body = {};
  try {
    body = await request.json();
  } catch {
    body = {};
  }

  const encoder = new TextEncoder();

  const stream = new ReadableStream({
    async start(controller) {
      const sendSse = (event, data) => {
        try {
          controller.enqueue(encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
        } catch {
          // Stream already closed by client
        }
      };

      try {
        const result = await runRecommendationPipeline(body, sendSse);
        sendSse('result', result);
      } catch (err) {
        sendSse('error', { message: err?.message || 'Recommendation failed' });
      } finally {
        try {
          controller.close();
        } catch {
          // Stream already closed
        }
      }
    }
  });

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive'
    }
  });
}
