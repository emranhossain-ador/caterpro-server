import PDFDocument from "pdfkit";

export interface InvoiceData {
    invoiceNumber: string;
    bookingNumber: string;
    packageName: string;
    customerName: string;
    customerPhone: string;
    customerEmail?: string;
    eventType: string;
    eventDate: Date;
    eventTime: string;
    eventEndTime: string;
    venue: string;
    guestCount: number;
    pricePerPerson: number;
    totalAmount: number;
    transactionId: string;
    paidAt: Date;
    currency: string;
}

const money = (amount: number, currency: string): string =>
    `${currency.toUpperCase()} ${Math.round(amount).toLocaleString("en-IN")}`;

const formatDate = (value: Date, withTime = false): string =>
    new Intl.DateTimeFormat("en-GB", {
        day: "2-digit",
        month: "short",
        year: "numeric",
        ...(withTime ? { hour: "2-digit", minute: "2-digit" } : {}),
        timeZone: "Asia/Dhaka",
    }).format(value);

const PRIMARY = "#145c45";
const GOLD = "#b7893f";
const INK = "#18372d";
const MUTED = "#5f6f69";
const BORDER = "#dfe5e1";

/**
 * Builds a real PDF invoice (A4, standard fonts, no card data) in memory.
 * Text is ASCII/Latin so it renders with PDFKit's built-in Helvetica fonts.
 */
export const buildInvoicePdf = (invoice: InvoiceData): Promise<Buffer> => new Promise((resolve, reject) => {
    const doc = new PDFDocument({
        size: "A4",
        margin: 50,
        compress: false,
        info: {
            Title: `CaterPro invoice ${invoice.invoiceNumber}`,
            Author: "CaterPro",
            Subject: "Catering booking payment invoice",
        },
    });
    const chunks: Buffer[] = [];
    doc.on("data", (chunk: Buffer) => chunks.push(chunk));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);

    const pageWidth = doc.page.width;
    const contentWidth = pageWidth - 100;
    const right = 50 + contentWidth;

    // Header band
    doc.rect(0, 0, pageWidth, 116).fill(PRIMARY);
    doc.fillColor("#ffffff").font("Helvetica-Bold").fontSize(26).text("CaterPro", 50, 36);
    doc.font("Helvetica").fontSize(10).text("Catering & event management", 50, 68);
    doc.font("Helvetica-Bold").fontSize(18).text("PAYMENT INVOICE", 50, 36, { align: "right", width: contentWidth });
    doc.font("Helvetica").fontSize(9).text(`Invoice ${invoice.invoiceNumber}`, 50, 62, { align: "right", width: contentWidth });
    doc.text(`Issued ${formatDate(new Date())}`, 50, 76, { align: "right", width: contentWidth });
    doc.rect(0, 116, pageWidth, 4).fill(GOLD);

    let y = 148;
    const columnWidth = (contentWidth - 30) / 2;

    doc.fillColor(MUTED).font("Helvetica-Bold").fontSize(8).text("BILLED TO", 50, y);
    doc.fillColor(INK).font("Helvetica-Bold").fontSize(11).text(invoice.customerName, 50, y + 15, { width: columnWidth });
    doc.font("Helvetica").fontSize(9).fillColor(MUTED);
    doc.text(invoice.customerPhone, 50, y + 32, { width: columnWidth });
    if (invoice.customerEmail) doc.text(invoice.customerEmail, 50, y + 45, { width: columnWidth });
    doc.text(invoice.venue, 50, y + (invoice.customerEmail ? 58 : 45), { width: columnWidth });

    const rightColumnX = 50 + columnWidth + 30;
    doc.fillColor(MUTED).font("Helvetica-Bold").fontSize(8).text("PAYMENT DETAILS", rightColumnX, y);
    const paymentRows: Array<[string, string]> = [
        ["Booking", invoice.bookingNumber],
        ["Transaction ID", invoice.transactionId],
        ["Paid on", formatDate(invoice.paidAt, true)],
        ["Provider", "Stripe Checkout"],
        ["Status", "PAID IN FULL"],
    ];
    let paymentY = y + 15;
    for (const [label, value] of paymentRows) {
        doc.font("Helvetica").fontSize(9).fillColor(MUTED).text(label, rightColumnX, paymentY, { width: 90 });
        doc.fillColor(INK).text(value, rightColumnX + 92, paymentY, { width: columnWidth - 92 });
        paymentY += Math.max(14, doc.heightOfString(value, { width: columnWidth - 92 }) + 4);
    }

    y = Math.max(paymentY, y + 82) + 18;

    // Event summary
    doc.roundedRect(50, y, contentWidth, 58, 6).fillAndStroke("#f4f7f5", BORDER);
    doc.fillColor(MUTED).font("Helvetica-Bold").fontSize(8).text("EVENT", 64, y + 12);
    doc.fillColor(INK).font("Helvetica").fontSize(9.5)
        .text(`${invoice.eventType} | ${formatDate(invoice.eventDate)} | ${invoice.eventTime} - ${invoice.eventEndTime}`, 64, y + 26, { width: contentWidth - 28 })
        .text(`${invoice.guestCount} guests`, 64, y + 40, { width: contentWidth - 28 });
    y += 82;

    // Line item table
    const columns = [50, 50 + contentWidth * 0.44, 50 + contentWidth * 0.62, 50 + contentWidth * 0.78];
    doc.rect(50, y, contentWidth, 24).fill("#eef2ef");
    doc.fillColor(MUTED).font("Helvetica-Bold").fontSize(8);
    doc.text("DESCRIPTION", columns[0] + 8, y + 8, { width: contentWidth * 0.44 - 12 });
    doc.text("GUESTS", columns[1], y + 8, { width: contentWidth * 0.18 - 6, align: "right" });
    doc.text("PER PERSON", columns[2], y + 8, { width: contentWidth * 0.16 - 6, align: "right" });
    doc.text("AMOUNT", columns[3], y + 8, { width: right - columns[3] - 8, align: "right" });

    y += 24;
    doc.fillColor(INK).font("Helvetica-Bold").fontSize(10)
        .text(invoice.packageName, columns[0] + 8, y + 10, { width: contentWidth * 0.44 - 12 });
    doc.font("Helvetica").fontSize(9)
        .text(`${invoice.guestCount}`, columns[1], y + 10, { width: contentWidth * 0.18 - 8, align: "right" })
        .text(money(invoice.pricePerPerson, invoice.currency), columns[2], y + 10, { width: contentWidth * 0.16 - 8, align: "right" })
        .text(money(invoice.totalAmount, invoice.currency), columns[3], y + 10, { width: right - columns[3] - 8, align: "right" });
    const descriptionHeight = doc.heightOfString(invoice.packageName, { width: contentWidth * 0.44 - 12 });
    y += Math.max(descriptionHeight + 20, 38);
    doc.moveTo(50, y).lineTo(right, y).strokeColor(BORDER).stroke();

    // Total
    y += 12;
    doc.fillColor(MUTED).font("Helvetica").fontSize(9).text("Full payment received", 50, y + 8, { width: contentWidth * 0.55 });
    doc.fillColor(INK).font("Helvetica-Bold").fontSize(10).text("TOTAL PAID", columns[2] - 10, y + 8, { width: contentWidth * 0.16 + 10, align: "right" });
    doc.fontSize(15).text(money(invoice.totalAmount, invoice.currency), columns[3], y, { width: right - columns[3] - 8, align: "right" });

    // Footer
    const footerY = doc.page.height - 92;
    doc.moveTo(50, footerY).lineTo(right, footerY).strokeColor(BORDER).stroke();
    doc.fillColor(MUTED).font("Helvetica").fontSize(8)
        .text("This invoice records a full payment for a completed CaterPro catering booking. No card number or security code is stored by CaterPro.", 50, footerY + 12, { width: contentWidth })
        .text("Questions? hello@caterpro.example  |  +880 1700-000000  |  Gulshan 1, Dhaka 1212", 50, footerY + 38, { width: contentWidth });

    doc.end();
});
