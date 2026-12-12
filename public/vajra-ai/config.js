// VAJRA AI — Configuration (Strictly Read-Only Supabase + Secure Edge Gemini Proxy)
export const DEFAULT_CONFIG = {
  shopName: "VAJRA LIGHTS",
  appTitle: "VAJRA AI",
  supabaseUrl: "https://kzxwjujjvnehhthazicc.supabase.co",
  supabaseKey: "sb_publishable_Iu3sQGl9gq_VsVYxR3j_7g_SLvgqp_9",
  geminiProxyUrl: "https://kzxwjujjvnehhthazicc.supabase.co/functions/v1/vajra-ai-proxy",
  primaryModel: "gemini-3.5-flash-lite",
  audioModel: "gemini-3-flash-preview",
  fallbackModels: ["gemini-3-flash-preview", "gemini-3.1-flash-lite", "gemini-2.5-flash"],
  ttsModel: "gemini-3.8-flash-lite-tts",
  defaultLanguage: "ml-en", // "ml-en" | "ml" | "en"
  voiceMode: "ai-audio",    // "ai-audio" (Gemini direct audio) | "live-stt" (SpeechRecognizer)
  autoSpeak: true
};

const SETTINGS_KEY = "vajra_ai_settings_v3";

export function loadSettings() {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_CONFIG };
    const parsed = JSON.parse(raw);
    return {
      ...DEFAULT_CONFIG,
      ...parsed,
      supabaseUrl: (parsed.supabaseUrl || DEFAULT_CONFIG.supabaseUrl).trim(),
      supabaseKey: (parsed.supabaseKey || DEFAULT_CONFIG.supabaseKey).trim(),
      geminiProxyUrl: DEFAULT_CONFIG.geminiProxyUrl
    };
  } catch {
    return { ...DEFAULT_CONFIG };
  }
}

export function saveSettings(partial) {
  const current = loadSettings();
  const next = { ...current, ...partial };
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(next));
  } catch (e) {
    console.warn("Could not save settings:", e);
  }
  return next;
}
