import { getMetaPayload } from '../src/pipeline.js';

export async function GET() {
  return Response.json(getMetaPayload());
}
