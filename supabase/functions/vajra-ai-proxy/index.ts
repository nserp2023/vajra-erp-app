// VAJRA AI — Secure Server-Side Supabase Edge Function Proxy for Gemini + Streaming TTS
// Keeps GEMINI_API_KEY 100% hidden in Supabase Secrets (never exposed in GitHub or browser)

const CORS_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const TTS_MODELS = [
  "gemini-3.8-flash-lite-tts",
  "gemini-3.8-flash-tts",
  "gemini-3.1-flash-tts-preview",
];

function jsonResponse(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      ...CORS_HEADERS,
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { status: 200, headers: CORS_HEADERS });
  }
  if (req.method !== "POST") {
    return jsonResponse({ error: { message: "Method not allowed" } }, 405);
  }

  const apiKey = Deno.env.get("GEMINI_API_KEY");
  if (!apiKey) {
    return jsonResponse(
      { error: { message: "GEMINI_API_KEY secret is not configured in Supabase." } },
      500
    );
  }

  try {
    const body = await req.json();
    const action = String(body?.action || "gemini");

    // 1) STREAMING PCM SSE TTS (~550ms first-audio Kerala Malayalam Sulafat voice)
    if (action === "tts-stream") {
      const text = String(body?.text || "").trim().slice(0, 800);
      if (!text) return jsonResponse({ error: { message: "Missing text" } }, 400);

      let lastStatus = 502;
      for (const model of TTS_MODELS) {
        const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:streamGenerateContent?alt=sse`;
        const upstream = await fetch(endpoint, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-goog-api-key": apiKey,
          },
          body: JSON.stringify({
            contents: [{ parts: [{ text }] }],
            generationConfig: {
              responseModalities: ["AUDIO"],
              speechConfig: {
                voiceConfig: {
                  prebuiltVoiceConfig: { voiceName: "Sulafat" },
                },
              },
            },
          }),
        });

        if (upstream.ok && upstream.body) {
          return new Response(upstream.body, {
            status: 200,
            headers: {
              ...CORS_HEADERS,
              "Content-Type": "text/event-stream; charset=utf-8",
              "Cache-Control": "no-store",
            },
          });
        }
        lastStatus = upstream.status;
      }
      return jsonResponse({ error: { message: `TTS stream failed (${lastStatus})` } }, lastStatus);
    }

    // 2) NON-STREAM FALLBACK TTS (returns raw JSON candidate with inlineData audio)
    if (action === "tts") {
      const text = String(body?.text || "").trim().slice(0, 800);
      if (!text) return jsonResponse({ error: { message: "Missing text" } }, 400);

      let lastStatus = 502;
      for (const model of TTS_MODELS) {
        const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
        const upstream = await fetch(endpoint, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-goog-api-key": apiKey,
          },
          body: JSON.stringify({
            contents: [{ parts: [{ text }] }],
            generationConfig: {
              responseModalities: ["AUDIO"],
              speechConfig: {
                voiceConfig: {
                  prebuiltVoiceConfig: { voiceName: "Sulafat" },
                },
              },
            },
          }),
        });

        if (upstream.ok) {
          const textBody = await upstream.text();
          return new Response(textBody, {
            status: 200,
            headers: {
              ...CORS_HEADERS,
              "Content-Type": "application/json; charset=utf-8",
              "Cache-Control": "no-store",
            },
          });
        }
        lastStatus = upstream.status;
      }
      return jsonResponse({ error: { message: `TTS failed (${lastStatus})` } }, lastStatus);
    }

    // 3) GEMINI CHAT / VOICE AUDIO / CAMERA VISION / MAYFLOWERI TAG SCANNER
    const model = String(body?.model || "gemini-3.5-flash-lite").replace(/[^a-zA-Z0-9._-]/g, "");
    const payload = body?.payload;
    if (!payload || typeof payload !== "object") {
      return jsonResponse({ error: { message: "Missing Gemini request payload" } }, 400);
    }

    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
    const upstream = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": apiKey,
      },
      body: JSON.stringify(payload),
    });

    const respText = await upstream.text();
    return new Response(respText, {
      status: upstream.status,
      headers: {
        ...CORS_HEADERS,
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Proxy error";
    return jsonResponse({ error: { message } }, 502);
  }
});
