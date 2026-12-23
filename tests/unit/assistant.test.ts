import assert from "node:assert/strict";
import test from "node:test";
import {
    hasOnlyVerifiedAmounts,
    hasUsefulPreferences,
    rankCandidates,
    readPreferences,
} from "../../src/modules/assistant/assistant.rules.js";
import type { AssistantPackageCandidate } from "../../src/modules/assistant/assistant.interface.js";

const candidate = (overrides: Partial<AssistantPackageCandidate>): AssistantPackageCandidate => ({
    id: "p1",
    slug: "package-1",
    name: "Royal Feast",
    categoryName: "Wedding Catering",
    description: "A full wedding spread.",
    pricePerPerson: 500,
    minimumGuests: 20,
    maximumGuests: 200,
    isFeatured: false,
    menuItems: [
        { name: "Chicken Kacchi", category: "Main Course", description: "" },
        { name: "Firni", category: "Dessert", description: "" },
    ],
    ...overrides,
});

test("reads event type, guests, budget and food from a message", () => {
    const preferences = readPreferences("I am organizing a birthday party for 80 guests. My budget is 40,000 BDT. I love biryani.");
    assert.equal(preferences.eventType, "birthday");
    assert.equal(preferences.guests, 80);
    assert.equal(preferences.budget, 40_000);
    assert.equal(preferences.food, "biryani");
});

test("understands shorthand budgets and keeps earlier values", () => {
    const preferences = readPreferences("under 30k for 50 people", { eventType: "corporate" });
    assert.equal(preferences.budget, 30_000);
    assert.equal(preferences.guests, 50);
    assert.equal(preferences.eventType, "corporate");
});

test("start over clears collected preferences", () => {
    assert.deepEqual(readPreferences("start over", { guests: 80, budget: 40000 }), {});
});

test("ranks real packages by capacity, budget, event type and menu match", () => {
    const candidates = [
        candidate({ id: "over", name: "Over Budget", pricePerPerson: 900 }),
        candidate({ id: "fit", name: "Budget Fit", pricePerPerson: 400, categoryName: "Birthday Catering" }),
        candidate({ id: "small", name: "Too Small", minimumGuests: 100, maximumGuests: 120, pricePerPerson: 300 }),
    ];
    const recommendations = rankCandidates(candidates, { eventType: "birthday", guests: 80, budget: 40_000 });
    assert.equal(recommendations[0].id, "fit");
    assert.equal(recommendations[0].pricePerPerson, 400);
    assert.equal(recommendations[0].estimatedTotal, 32_000);
    assert.ok(recommendations.length <= 3);

    // Prices and totals always come from the candidate, never from a lower input.
    assert.equal(recommendations[0].pricePerPerson, candidates[1].pricePerPerson);
});

test("suggests menu items matching the food preference", () => {
    const [recommendation] = rankCandidates([candidate({})], { guests: 30, food: "kacchi" });
    assert.deepEqual(recommendation.suggestedMenuItems, ["Chicken Kacchi"]);
});

test("returns no recommendations when the catalog is empty", () => {
    assert.deepEqual(rankCandidates([], { guests: 80 }), []);
});

test("hasUsefulPreferences detects any collected detail", () => {
    assert.equal(hasUsefulPreferences({}), false);
    assert.equal(hasUsefulPreferences({ budget: 1000 }), true);
});

test("rejects generated text that invents a price", () => {
    assert.equal(hasOnlyVerifiedAmounts("Royal Feast costs ৳500 per person, total ৳15,000.", [500, 15_000]), true);
    assert.equal(hasOnlyVerifiedAmounts("Royal Feast costs ৳450 per person.", [500, 15_000]), false);
    assert.equal(hasOnlyVerifiedAmounts("Your budget of BDT 40,000 is enough.", [40_000]), true);
    assert.equal(hasOnlyVerifiedAmounts("I can offer a 20% discount: ৳400.", [500]), false);
});
