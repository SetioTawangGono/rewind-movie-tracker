import { handleAvailabilityRequest } from '../_shared/availability.js';
import { clientIpFromHeaders } from '../_shared/resilience.js';

const corsHeaders = {
  'Content-Type': 'application/json',
  'Access-Control-Allow-Origin': '*',
};

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, {
      status: 204,
      headers: {
        ...corsHeaders,
        'Access-Control-Allow-Headers': '*',
        'Access-Control-Allow-Methods': 'POST, OPTIONS',
      },
    });
  }

  let body;
  try {
    body = await req.json();
  } catch {
    return new Response(JSON.stringify({ error: 'bad_request' }), { status: 400, headers: corsHeaders });
  }
  const { status, json } = await handleAvailabilityRequest(
    body,
    fetch,
    Deno.env.get('RAPIDAPI_KEY') ?? '',
    { clientIp: clientIpFromHeaders(req.headers) },
  );
  const headers = { ...corsHeaders };
  if (json?.retry_after_seconds) headers['Retry-After'] = String(json.retry_after_seconds);
  return new Response(JSON.stringify(json), { status, headers });
});
