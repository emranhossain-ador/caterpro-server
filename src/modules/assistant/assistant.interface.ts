export interface AssistantPreferences {
    eventType?: string;
    guests?: number;
    budget?: number;
    food?: string;
}

export interface AssistantHistoryItem {
    role: "user" | "assistant";
    content: string;
}

export interface AssistantRequest {
    message: string;
    preferences?: AssistantPreferences;
    history?: AssistantHistoryItem[];
}

export interface AssistantPackageCandidate {
    id: string;
    slug: string;
    name: string;
    categoryName: string;
    description: string;
    pricePerPerson: number;
    minimumGuests: number;
    maximumGuests: number;
    isFeatured: boolean;
    menuItems: Array<{ name: string; category: string; description: string }>;
}

export interface AssistantRecommendation {
    id: string;
    slug: string;
    name: string;
    categoryName: string;
    description: string;
    pricePerPerson: number;
    minimumGuests: number;
    maximumGuests: number;
    estimatedTotal?: number;
    menuItems: string[];
    suggestedMenuItems: string[];
}

export interface AssistantResponse {
    message: string;
    preferences: AssistantPreferences;
    recommendations: AssistantRecommendation[];
    source: "gemini" | "catalog-fallback" | "faq";
}
