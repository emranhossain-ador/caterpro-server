import AppError from "../../errors/AppError.js";

const DEFAULT_MODEL = "gemini-2.5-flash";
const REQUEST_TIMEOUT_MS = 20_000;

export const isGeminiConfigured = (): boolean => Boolean(process.env.GEMINI_API_KEY?.trim());

const geminiModel = (): string => (process.env.GEMINI_MODEL?.trim() || DEFAULT_MODEL);

type GeminiResponse = {
    candidates?: Array<{
        content?: { parts?: Array<{ text?: string }> };
        finishReason?: string;
    }>;
    error?: { message?: string };
};

/**
 * Sends one grounded prompt to Gemini. The API key is read from the server
 * environment only and is never sent to the browser.
 */
export const generateGeminiText = async (systemInstruction: string, userPrompt: string): Promise<string> => {
    const apiKey = process.env.GEMINI_API_KEY?.trim();
    if (!apiKey) throw new AppError(503, "The AI assistant is not configured");

    let response: Response;
    try {
        response = await fetch(
            `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(geminiModel())}:generateContent`,
            {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                    "x-goog-api-key": apiKey,
                },
                body: JSON.stringify({
                    systemInstruction: { parts: [{ text: systemInstruction }] },
                    contents: [{ role: "user", parts: [{ text: userPrompt }] }],
                    generationConfig: {
                        temperature: 0.4,
                        maxOutputTokens: 700,
                    },
                }),
                signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
            },
        );
    } catch {
        throw new AppError(504, "The AI assistant took too long to respond. Please try again.");
    }

    const body = await response.json().catch(() => null) as GeminiResponse | null;
    if (!response.ok) {
        throw new AppError(response.status === 429 ? 429 : 502, "The AI assistant is temporarily unavailable. Please try again.");
    }
    const text = body?.candidates?.[0]?.content?.parts?.map((part) => part.text ?? "").join("").trim();
    if (!text) throw new AppError(502, "The AI assistant returned an empty response. Please try again.");
    return text;
};
