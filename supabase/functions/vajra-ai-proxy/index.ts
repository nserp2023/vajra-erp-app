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

const PHOTO_STUDIO_MODELS = [
  "gemini-2.5-flash-image",
  "gemini-3.1-flash-image-preview",
  "gemini-3-pro-image-preview",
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

    // 2.5) AI PRODUCT PHOTO STUDIO (Paid Tier 1 Gemini Image Editing — Zero Cold-Start!)
    if (action === "photo-studio") {
      const imageBase64 = String(body?.imageBase64 || "").trim();
      const mimeType = String(body?.mimeType || "image/jpeg");
      const itemCode = String(body?.itemCode || "PRODUCT").slice(0, 100);
      const userPrompt = String(
        body?.prompt || "Improve the lighting and background for a clean 1:1 commercial product catalog photo."
      ).slice(0, 2200);

      if (!imageBase64) {
        return jsonResponse({ error: "Missing product imageBase64" }, 400);
      }

      const editPrompt = [
        `Edit the supplied product photo for stock item ${itemCode}.`,
        userPrompt,
        "Keep the product itself 100% faithful to the supplied photo. Do not add readable text, logos, watermarks, extra products, or accessories. Return only the edited square 1:1 studio image.",
      ].join("\n\n");

      let lastStatus = 502;
      let lastMessage = "AI Studio image generation failed";

      for (const model of PHOTO_STUDIO_MODELS) {
        const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
        const upstream = await fetch(endpoint, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-goog-api-key": apiKey,
          },
          body: JSON.stringify({
            contents: [
              {
                parts: [
                  { text: editPrompt },
                  { inlineData: { mimeType, data: imageBase64 } },
                ],
              },
            ],
            generationConfig: {
              responseModalities: ["TEXT", "IMAGE"],
              imageConfig: { aspectRatio: "1:1" },
            },
          }),
        });

        const rawText = await upstream.text();
        let parsed: Record<string, unknown> = {};
        try {
          parsed = rawText ? JSON.parse(rawText) : {};
        } catch {
          parsed = {};
        }

        if (upstream.ok) {
          const candidates = (parsed?.candidates as Array<{ content?: { parts?: Array<Record<string, unknown>> } }>) || [];
          const parts = candidates[0]?.content?.parts || [];
          const imgPart = parts.find((p) => {
            const id = (p.inlineData || p.inline_data) as { data?: string; mimeType?: string; mime_type?: string } | undefined;
            const mt = String(id?.mimeType || id?.mime_type || "");
            return Boolean(id?.data && mt.startsWith("image/"));
          });
          if (imgPart) {
            const id = (imgPart.inlineData || imgPart.inline_data) as { data: string; mimeType?: string; mime_type?: string };
            const usageMetadata = (parsed?.usageMetadata || null) as {
              promptTokenCount?: number;
              candidatesTokenCount?: number;
              totalTokenCount?: number;
            } | null;
            return jsonResponse({
              imageBase64: id.data,
              mimeType: id.mimeType || id.mime_type || "image/png",
              model,
              usageMetadata,
            });
          }
          lastStatus = 502;
          lastMessage = `${model} returned no edited image`;
          continue;
        }

        lastStatus = upstream.status;
        const errObj = parsed?.error as { message?: string } | undefined;
        lastMessage = errObj?.message || `Gemini ${upstream.status} on ${model}`;
        if (![400, 404, 429, 500, 502, 503, 504].includes(upstream.status)) {
          break;
        }
      }

      return jsonResponse({ error: `Gemini ${lastStatus}: ${lastMessage}` }, lastStatus);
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
