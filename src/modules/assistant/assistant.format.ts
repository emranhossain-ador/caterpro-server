/** Formats BDT amounts with the ৳ symbol for assistant replies. */
export const taka = (amount: number): string =>
    `৳${Math.round(amount).toLocaleString("en-IN")}`;
