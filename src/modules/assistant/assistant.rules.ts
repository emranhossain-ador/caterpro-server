import type {
    AssistantPackageCandidate,
    AssistantPreferences,
    AssistantRecommendation,
} from "./assistant.interface.js";

const EVENT_WORDS: Record<string, RegExp> = {
    wedding: /wedding|reception|holud|walima|engagement|nikah/i,
    corporate: /corporate|office|conference|meeting|seminar|launch/i,
    birthday: /birthday|anniversary|party|celebration/i,
    outdoor: /outdoor|garden|picnic|bbq|barbecue|grill|rooftop/i,
    family: /family|reunion|eid|dinner|gathering/i,
};

const FOOD_WORDS = /kacchi|biryani|kebab|chicken|beef|mutton|fish|pasta|rice|dessert|firni|salad|soup|vegetarian|vegan|seafood|prawn/i;

/** Reads the event details a customer mentions, keeping earlier values for anything omitted. */
export const readPreferences = (message: string, previous: AssistantPreferences = {}): AssistantPreferences => {
    const text = message.toLowerCase().replace(/,/g, "");
    const next: AssistantPreferences = { ...previous };

    for (const [eventType, pattern] of Object.entries(EVENT_WORDS)) {
        if (pattern.test(text)) next.eventType = eventType;
    }

    const guests = text.match(/(\d+)\s*(?:guests?|people|persons?|pax|attendees?)/);
    if (guests) {
        const value = Number(guests[1]);
        if (Number.isInteger(value) && value > 0 && value <= 100_000) next.guests = value;
    }

    const budget = text.match(/(?:budget(?: of| is)?|under|below|within|max(?:imum)?)\s*(?:৳|tk\.?|bdt)?\s*(\d+(?:\.\d+)?)\s*(k|lakh|lac)?/)
        ?? text.match(/(?:৳|tk\.?|bdt)\s*(\d+(?:\.\d+)?)\s*(k|lakh|lac)?/)
        ?? text.match(/(\d+(?:\.\d+)?)\s*(k|lakh|lac)?\s*(?:bdt|taka|tk)/);
    if (budget) {
        const multiplier = budget[2] === "k" ? 1_000 : budget[2] ? 100_000 : 1;
        const value = Number(budget[1]) * multiplier;
        if (Number.isFinite(value) && value > 0) next.budget = Math.round(value);
    }

    const food = message.match(FOOD_WORDS);
    if (food) next.food = food[0].toLowerCase();

    if (/start over|reset|forget/.test(text)) return {};
    return next;
};

const eventMatchesCategory = (eventType: string | undefined, categoryName: string) => {
    if (!eventType) return false;
    const category = categoryName.toLowerCase();
    const synonyms: Record<string, RegExp> = {
        wedding: /wedding|marriage|reception/,
        corporate: /corporate|business|conference/,
        birthday: /birthday|party/,
        outdoor: /outdoor|garden|grill|bbq/,
        family: /family|home|gathering/,
    };
    return (synonyms[eventType] ?? new RegExp(eventType, "i")).test(category);
};

/**
 * Ranks real catalog candidates against the stated needs. Prices and guest limits
 * always come from the database candidate, never from generated text.
 */
export const rankCandidates = (
    candidates: AssistantPackageCandidate[],
    preferences: AssistantPreferences,
    limit = 3,
): AssistantRecommendation[] => {
    const guests = preferences.guests;
    const budget = preferences.budget;
    const food = preferences.food?.toLowerCase();

    const scored = candidates.map((pkg) => {
        const billableGuests = guests ? Math.max(guests, pkg.minimumGuests) : undefined;
        const estimatedTotal = billableGuests ? pkg.pricePerPerson * billableGuests : undefined;
        const capacityOk = !guests || (guests >= pkg.minimumGuests && guests <= pkg.maximumGuests);
        const withinBudget = !budget || estimatedTotal === undefined || estimatedTotal <= budget;
        const menuMatch = food
            ? pkg.menuItems.filter((item) => `${item.name} ${item.category} ${item.description}`.toLowerCase().includes(food))
            : [];
        const categoryMatch = eventMatchesCategory(preferences.eventType, pkg.categoryName);

        let score = 0;
        if (capacityOk) score += 40;
        else if (guests && guests < pkg.minimumGuests) score += 15;
        else if (guests) score += 5;
        if (withinBudget) score += 30;
        else if (budget && estimatedTotal) {
            // Closer to the budget is a better alternative when nothing fits.
            score += Math.max(0, 20 - Math.round(((estimatedTotal - budget) / budget) * 20));
        }
        if (categoryMatch) score += 20;
        if (menuMatch.length) score += 10 + Math.min(menuMatch.length, 5);
        if (pkg.isFeatured) score += 3;

        const suggestedMenuItems = food && menuMatch.length
            ? menuMatch.slice(0, 4).map((item) => item.name)
            : Array.from(new Set(pkg.menuItems.map((item) => item.category)))
                .map((category) => pkg.menuItems.find((item) => item.category === category)?.name)
                .filter((name): name is string => Boolean(name))
                .slice(0, 4);

        return {
            pkg,
            score,
            capacityOk,
            withinBudget,
            recommendation: {
                id: pkg.id,
                slug: pkg.slug,
                name: pkg.name,
                categoryName: pkg.categoryName,
                description: pkg.description,
                pricePerPerson: pkg.pricePerPerson,
                minimumGuests: pkg.minimumGuests,
                maximumGuests: pkg.maximumGuests,
                estimatedTotal,
                menuItems: pkg.menuItems.map((item) => item.name),
                suggestedMenuItems,
            } satisfies AssistantRecommendation,
        };
    });

    return scored
        .sort((a, b) => b.score - a.score
            || Number(b.capacityOk) - Number(a.capacityOk)
            || Number(b.withinBudget) - Number(a.withinBudget)
            || a.pkg.pricePerPerson - b.pkg.pricePerPerson)
        .slice(0, limit)
        .map((entry) => entry.recommendation);
};

export const hasUsefulPreferences = (preferences: AssistantPreferences): boolean =>
    Boolean(preferences.eventType || preferences.guests || preferences.budget || preferences.food);

const AMOUNT_PATTERN = /(?:৳|bdt|tk\.?|taka)\s*([\d,]+(?:\.\d+)?)|([\d,]+(?:\.\d+)?)\s*(?:৳|bdt|tk\.?|taka)/gi;

/**
 * Rejects generated prose that mentions a money amount the database did not
 * produce, so a hallucinated price can never reach the customer.
 */
export const hasOnlyVerifiedAmounts = (text: string, allowed: number[]): boolean => {
    const allowedValues = new Set(allowed.filter((value) => Number.isFinite(value)).map((value) => Math.round(value)));
    for (const match of text.matchAll(AMOUNT_PATTERN)) {
        const raw = (match[1] ?? match[2]).replace(/,/g, "");
        const value = Number(raw);
        if (!Number.isFinite(value) || !allowedValues.has(Math.round(value))) return false;
    }
    return true;
};
