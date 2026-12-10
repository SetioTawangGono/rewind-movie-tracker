import { handleScoresRequest } from '../_shared/scores.js';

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
  const { status, json } = await handleScoresRequest(body, fetch, {
    mdblistKey: Deno.env.get('MDBLIST_KEY') ?? '',
    zapiKey: Deno.env.get('ZAPI_KEY') ?? '',
  });
  return new Response(JSON.stringify(json), { status, headers: corsHeaders });
});
