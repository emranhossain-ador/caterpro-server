import AppError from "../../errors/AppError.js";
import { taka } from "./assistant.format.js";
import { loadAssistantCatalog } from "./assistant.catalog.js";
import {
    hasOnlyVerifiedAmounts,
    hasUsefulPreferences,
    rankCandidates,
    readPreferences,
} from "./assistant.rules.js";
import { generateGeminiText, isGeminiConfigured } from "./gemini.client.js";
import type {
    AssistantHistoryItem,
    AssistantPreferences,
    AssistantRecommendation,
    AssistantRequest,
    AssistantResponse,
} from "./assistant.interface.js";

const MAX_MESSAGE_LENGTH = 2_000;
const MAX_HISTORY_ITEMS = 8;
const RATE_LIMIT_WINDOW_MS = 5 * 60_000;
const RATE_LIMIT_REQUESTS = 30;
const rateLimitHits = new Map<string, number[]>();

const PLATFORM_FACTS = [
    "CaterPro connects customers with admin-authorised catering managers who publish catering packages.",
    "Each package has a fixed price per person, minimum/maximum guest capacity, and a menu of items.",
    "Booking: choose a package, give event date, start/end time, venue and guest count, then submit. The manager accepts or rejects it.",
    "A booking then moves through Confirmed, Preparation, In Progress and Completed. Only the assigned manager advances these statuses.",
    "A package cannot be booked by two customers for overlapping date/time slots; preparation and cleanup buffers also block a slot. A Pending request holds its slot for 48 hours.",
    "Payment: full payment only, and only after the event is marked Completed. Stripe Checkout is used; there is no advance or partial payment. The Pay Now button appears on the booking page.",
    "Customers can cancel a Pending booking from My Bookings. Cancelled, rejected or completed bookings release the package slot.",
    "Customers pay online; CaterPro never stores card numbers or CVV. Support: hello@caterpro.example, +880 1700-000000.",
].join("\n");

const checkRateLimit = (clientKey: string): void => {
    const now = Date.now();
    const recent = (rateLimitHits.get(clientKey) ?? []).filter((time) => now - time < RATE_LIMIT_WINDOW_MS);
    if (recent.length >= RATE_LIMIT_REQUESTS) {
        throw new AppError(429, "Too many assistant messages. Please wait a few minutes and try again.");
    }
    recent.push(now);
    rateLimitHits.set(clientKey, recent);
    if (rateLimitHits.size > 5_000) {
        for (const [key, times] of rateLimitHits) {
            if (!times.some((time) => now - time < RATE_LIMIT_WINDOW_MS)) rateLimitHits.delete(key);
        }
    }
};

const cleanPreferences = (input: unknown): AssistantPreferences => {
    if (input === undefined) return {};
    if (!input || typeof input !== "object" || Array.isArray(input)) {
        throw new AppError(400, "preferences must be an object");
    }
    const raw = input as Record<string, unknown>;
    const allowed = ["eventType", "guests", "budget", "food"];
    const unexpected = Object.keys(raw).find((key) => !allowed.includes(key));
    if (unexpected) throw new AppError(400, `Unsupported preferences field: ${unexpected}`);

    const result: AssistantPreferences = {};
    if (raw.eventType !== undefined) {
        if (typeof raw.eventType !== "string" || raw.eventType.length > 40) throw new AppError(400, "Invalid eventType");
        if (raw.eventType.trim()) result.eventType = raw.eventType.trim().toLowerCase();
    }
    for (const key of ["guests", "budget"] as const) {
        if (raw[key] === undefined) continue;
        const value = Number(raw[key]);
        if (!Number.isFinite(value) || value <= 0 || value > 10_000_000) throw new AppError(400, `Invalid ${key}`);
        result[key] = Math.round(value);
    }
    if (raw.food !== undefined) {
        if (typeof raw.food !== "string" || raw.food.length > 40) throw new AppError(400, "Invalid food preference");
        if (raw.food.trim()) result.food = raw.food.trim().toLowerCase();
    }
    return result;
};

const cleanHistory = (input: unknown): AssistantHistoryItem[] => {
    if (input === undefined) return [];
    if (!Array.isArray(input) || input.length > MAX_HISTORY_ITEMS) {
        throw new AppError(400, `history must be an array of at most ${MAX_HISTORY_ITEMS} messages`);
    }
    return input.map((entry) => {
        if (!entry || typeof entry !== "object" || Array.isArray(entry)) throw new AppError(400, "Invalid history entry");
        const { role, content } = entry as Record<string, unknown>;
        if (role !== "user" && role !== "assistant") throw new AppError(400, "Invalid history role");
        if (typeof content !== "string" || !content.trim() || content.length > MAX_MESSAGE_LENGTH) {
            throw new AppError(400, "Invalid history content");
        }
        return { role, content: content.trim() };
    });
};

const parseRequest = (payload: unknown): AssistantRequest => {
    if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
        throw new AppError(400, "A valid assistant request is required");
    }
    const raw = payload as Record<string, unknown>;
    const unexpected = Object.keys(raw).find((key) => !["message", "preferences", "history"].includes(key));
    if (unexpected) throw new AppError(400, `Unsupported assistant field: ${unexpected}`);
    if (typeof raw.message !== "string" || !raw.message.trim()) throw new AppError(400, "A message is required");
    const message = raw.message.trim();
    if (message.length > MAX_MESSAGE_LENGTH) {
        throw new AppError(400, `Message must be ${MAX_MESSAGE_LENGTH} characters or fewer`);
    }
    return {
        message,
        preferences: cleanPreferences(raw.preferences),
        history: cleanHistory(raw.history),
    };
};

const describePreferences = (preferences: AssistantPreferences): string => [
    preferences.eventType,
    preferences.guests ? `${preferences.guests} guests` : "",
    preferences.budget ? `budget ${taka(preferences.budget)}` : "",
    preferences.food,
].filter(Boolean).join(", ");

const buildFallbackReply = (
    message: string,
    preferences: AssistantPreferences,
    recommendations: AssistantRecommendation[],
): string => {
    const lower = message.toLowerCase();
    if (!hasUsefulPreferences(preferences)) {
        if (/pay|payment|checkout|stripe/.test(lower)) {
            return "Payment is full payment only, and only after the event is marked Completed. Your booking page then shows Pay Now, which opens secure Stripe Checkout. There is no advance or partial payment, and CaterPro never stores card numbers or CVV.";
        }
        if (/book|process|how|step/.test(lower)) {
            return "To book: choose a package, enter your event date, start/end time, venue and guest count, then submit. The manager accepts or rejects the request. After the event runs, it moves through Preparation and In Progress to Completed, and only then can you pay.";
        }
        if (/cancel|refund/.test(lower)) {
            return "You can cancel a Pending booking from My Bookings. Once a booking is cancelled or rejected, its date/time slot is released. For payment questions on a completed event, contact support at hello@caterpro.example.";
        }
        if (/available|availability|conflict|double/.test(lower)) {
            return "A package cannot be booked twice for overlapping date and time slots, including preparation and cleanup buffers. Choose a date and time on the booking form and it checks availability before you continue.";
        }
        return "Tell me your event type, guest count, total budget in BDT, or a favourite dish, and I will match it against the published catering packages. I can also explain booking and payment.";
    }

    if (!recommendations.length) {
        return `I could not find a published package for ${describePreferences(preferences)}. Try a higher budget or fewer requirements, or browse all packages at /packages.`;
    }

    const lines = recommendations.map((packageItem) => {
        const total = packageItem.estimatedTotal !== undefined ? `, estimated total ${taka(packageItem.estimatedTotal)}` : "";
        return `• ${packageItem.name}: ${taka(packageItem.pricePerPerson)} per person, minimum ${packageItem.minimumGuests} guests${total}`;
    });
    const overBudget = preferences.budget !== undefined
        && recommendations.every((item) => item.estimatedTotal !== undefined && item.estimatedTotal > preferences.budget!);
    return [
        `For ${describePreferences(preferences)}, these published packages fit best:`,
        ...lines,
        overBudget
            ? `None is fully within ${taka(preferences.budget!)} for that guest count; the closest options are shown above.`
            : "The final total is calculated from the package price and your guest count when you book.",
        "A caterer still has to accept your date and time.",
    ].join("\n");
};

const buildPrompt = (
    message: string,
    preferences: AssistantPreferences,
    recommendations: AssistantRecommendation[],
    catalogSummary: string,
    history: AssistantHistoryItem[],
): string => {
    const transcript = history.map((entry) => `${entry.role === "user" ? "Customer" : "Assistant"}: ${entry.content}`).join("\n");
    const verified = recommendations.map((item) => [
        `- ${item.name} (${item.categoryName}): ${item.pricePerPerson} BDT per person`,
        `minimum ${item.minimumGuests}, maximum ${item.maximumGuests} guests`,
        item.estimatedTotal !== undefined ? `estimated total ${item.estimatedTotal} BDT` : "",
        item.menuItems.length ? `menu: ${item.menuItems.join(", ")}` : "",
    ].filter(Boolean).join("; ")).join("\n");

    return [
        transcript ? `Earlier conversation:\n${transcript}` : "",
        `Detected needs: ${describePreferences(preferences) || "none yet"}.`,
        `Customer message: ${message}`,
        "",
        "PUBLISHED PACKAGE CATALOG (the only packages that exist):",
        catalogSummary || "(No published packages are available right now.)",
        "",
        "SERVER-COMPUTED MATCHES (already filtered and priced from the catalog):",
        verified || "(No package matches these needs.)",
    ].filter(Boolean).join("\n");
};

const SYSTEM_INSTRUCTION = [
    "You are CaterPro Assistant, a concise catering helper for the CaterPro platform.",
    "Recommend only packages listed in the provided catalog or server-computed matches.",
    "Never invent a package, price, guest limit, discount, or availability. Quote prices exactly as given, in BDT.",
    "Package prices are per person; an estimated total is price per person times guest count (at least the minimum guests).",
    "If nothing matches, say so plainly and suggest changing budget or requirements.",
    "You may explain booking and payment from the platform facts below.",
    "Payment is allowed only after the event is Completed, full payment only, through Stripe Checkout.",
    "Answer in at most 5 short sentences, in plain text without markdown tables.",
    `Platform facts:\n${PLATFORM_FACTS}`,
].join("\n");

const catalogueSummary = (candidates: Awaited<ReturnType<typeof loadAssistantCatalog>>): string =>
    candidates.slice(0, 40).map((pkg) => [
        `- ${pkg.name} (${pkg.categoryName})`,
        `${pkg.pricePerPerson} BDT/person`,
        `${pkg.minimumGuests}-${pkg.maximumGuests} guests`,
        pkg.menuItems.length ? `menu: ${pkg.menuItems.map((item) => item.name).join(", ")}` : "",
    ].filter(Boolean).join("; ")).join("\n");

const chat = async (payload: unknown, clientKey = "unknown"): Promise<AssistantResponse> => {
    checkRateLimit(clientKey);
    const request = parseRequest(payload);
    const preferences = readPreferences(request.message, request.preferences);
    const catalog = await loadAssistantCatalog();
    const recommendations = hasUsefulPreferences(preferences)
        ? rankCandidates(catalog, preferences)
        : [];

    const fallback = buildFallbackReply(request.message, preferences, recommendations);
    if (!isGeminiConfigured()) {
        return {
            message: fallback,
            preferences,
            recommendations,
            source: hasUsefulPreferences(preferences) ? "catalog-fallback" : "faq",
        };
    }

    try {
        const generated = await generateGeminiText(
            SYSTEM_INSTRUCTION,
            buildPrompt(
                request.message,
                preferences,
                recommendations,
                catalogueSummary(catalog),
                request.history ?? [],
            ),
        );
        const allowedAmounts = [
            ...recommendations.flatMap((item) => [item.pricePerPerson, item.estimatedTotal ?? Number.NaN]),
            preferences.budget ?? Number.NaN,
        ];
        if (!hasOnlyVerifiedAmounts(generated, allowedAmounts)) {
            return { message: fallback, preferences, recommendations, source: "catalog-fallback" };
        }
        return { message: generated, preferences, recommendations, source: "gemini" };
    } catch {
        // AI outages, quota limits and timeouts degrade to the grounded catalog answer.
        return {
            message: fallback,
            preferences,
            recommendations,
            source: hasUsefulPreferences(preferences) ? "catalog-fallback" : "faq",
        };
    }
};

export const AssistantService = { chat };
