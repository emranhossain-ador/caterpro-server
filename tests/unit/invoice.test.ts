import assert from "node:assert/strict";
import test from "node:test";
import { buildInvoicePdf } from "../../src/modules/payment/invoice.pdf.js";

const invoice = {
    invoiceNumber: "INV-BK-TEST-1",
    bookingNumber: "BK-TEST-1",
    packageName: "Royal Wedding Feast",
    customerName: "Test Customer",
    customerPhone: "01700000000",
    customerEmail: "customer@example.test",
    eventType: "Wedding",
    eventDate: new Date("2027-01-25T00:00:00.000Z"),
    eventTime: "17:00",
    eventEndTime: "22:00",
    venue: "Gulshan 1, Dhaka",
    guestCount: 80,
    pricePerPerson: 500,
    totalAmount: 40_000,
    transactionId: "pi_test_123",
    paidAt: new Date("2027-01-26T10:30:00.000Z"),
    currency: "bdt",
};

test("generates a real PDF invoice, not HTML", async () => {
    const buffer = await buildInvoicePdf(invoice);
    assert.equal(buffer.subarray(0, 5).toString("latin1"), "%PDF-");
    assert.match(buffer.subarray(-8).toString("latin1"), /%%EOF/);
    assert.ok(buffer.length > 1_000, `expected a non-trivial PDF, got ${buffer.length} bytes`);
    assert.equal(buffer.toString("latin1").includes("<html"), false);
});

test("renders invoice content into distinct PDF documents", async () => {
    const first = await buildInvoicePdf(invoice);
    const second = await buildInvoicePdf({ ...invoice, totalAmount: 12_345, transactionId: "pi_other" });
    const header = first.toString("latin1");
    assert.ok(header.includes("/Title"));
    assert.ok(header.includes("Helvetica"));
    assert.notDeepEqual(first, second);
});
