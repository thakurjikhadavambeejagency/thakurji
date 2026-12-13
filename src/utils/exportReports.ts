import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import * as XLSX from 'xlsx';
import type {
  Customer,
  CustomerTransaction,
  Invoice,
  InvoicePaperSize,
  InvoiceTheme,
  OrderDocument,
  Product,
  PurchaseBill,
  Supplier,
  SupplierTransaction,
  WorkspaceSettings,
} from '../types';
import { BILKOT_APP_NAME, BILKOT_FOOTER_BRAND } from '../types';
import { formatDateTime, formatShortDate, getTodayIsoDate } from './format';
import {
  buildUpiPaymentUri,
  DEFAULT_RATING_QR_LABEL,
  DEFAULT_RATING_QR_URL,
  DEFAULT_UPI_QR_LABEL,
  generateQrDataUrl,
  getSafeReceiptLogoUrl,
  sanitizeHttpQrUrl,
} from './qrCode';
import { loadThermalConfig } from './thermalPrint';
import { formatDualStock, getProductDualUnits } from './units';

function moneyPlain(val: number): string {
  return `Rs. ${(Number.isFinite(val) ? val : 0).toFixed(2)}`;
}

export interface InvoicePdfOptions {
  paperSize?: InvoicePaperSize;
  theme?: InvoiceTheme;
}

export async function exportInvoicePdf(
  invoice: Invoice,
  settings: WorkspaceSettings,
  options?: InvoicePdfOptions
): Promise<void> {
  const paperSize: InvoicePaperSize = options?.paperSize || 'a4';
  const theme: InvoiceTheme = options?.theme || invoice.invoiceTheme || settings.invoiceTheme || 'classic';
  const isA5 = paperSize === 'a5';
  const doc = new jsPDF({ unit: 'pt', format: isA5 ? 'a5' : 'a4' });
  const pageWidth = isA5 ? 420 : 595;
  const pageHeight = isA5 ? 595 : 842;
  const marginX = isA5 ? 24 : 40;
  const rightX = pageWidth - marginX;

  const isNonGst = invoice.docType === 'non_gst_invoice' || invoice.docType === 'delivery_challan';
  const isInterstate = invoice.taxSupplyType === 'interstate';

  const docTitle =
    invoice.docType === 'delivery_challan'
      ? 'DELIVERY CHALLAN'
      : invoice.docType === 'non_gst_invoice'
      ? 'BILL OF SUPPLY'
      : invoice.docType === 'pos_receipt'
      ? 'POS RECEIPT'
      : 'TAX INVOICE';

  const businessLogo = getSafeReceiptLogoUrl(settings);
  const hasLogo = Boolean(businessLogo);
  // 80mm x 30mm in PDF points (1mm = 2.83465pt): 226.77pt x 85.04pt on A4; scaled proportionally on A5
  const logoFrameW = isA5 ? 160 : 226.8;
  const logoFrameH = isA5 ? 60 : 85;
  const headerHeight = hasLogo ? (isA5 ? 116 : 150) : isA5 ? 72 : 88;
  const accentColor: [number, number, number] =
    theme === 'modern' ? [29, 78, 216] : theme === 'minimal' ? [248, 250, 252] : [15, 23, 42];
  const headerTextColor: [number, number, number] =
    theme === 'minimal' ? [15, 23, 42] : [255, 255, 255];

  doc.setFillColor(accentColor[0], accentColor[1], accentColor[2]);
  doc.rect(0, 0, pageWidth, headerHeight, 'F');
  if (theme === 'minimal') {
    doc.setDrawColor(203, 213, 225);
    doc.line(0, headerHeight, pageWidth, headerHeight);
  }

  let textStartY = isA5 ? 32 : 38;
  if (businessLogo) {
    try {
      const logoFormat = businessLogo.startsWith('data:image/jpeg')
        ? 'JPEG'
        : businessLogo.startsWith('data:image/webp')
        ? 'WEBP'
        : 'PNG';
      const logoX = marginX;
      const logoY = isA5 ? 12 : 14;
      doc.setFillColor(255, 255, 255);
      doc.roundedRect(logoX, logoY, logoFrameW, logoFrameH, 4, 4, 'F');

      // Preserve original aspect ratio centered inside the 80mm x 30mm logo frame
      let drawW = logoFrameW - 6;
      let drawH = logoFrameH - 6;
      try {
        const dims = await new Promise<{ w: number; h: number }>((resolve, reject) => {
          const img = new Image();
          img.onload = () => resolve({ w: img.naturalWidth || 1, h: img.naturalHeight || 1 });
          img.onerror = () => reject(new Error('logo load failed'));
          img.src = businessLogo;
        });
        const fitScale = Math.min((logoFrameW - 6) / dims.w, (logoFrameH - 6) / dims.h);
        drawW = Math.max(8, dims.w * fitScale);
        drawH = Math.max(8, dims.h * fitScale);
      } catch {
        // fallback to full inner frame
      }
      const imgX = logoX + (logoFrameW - drawW) / 2;
      const imgY = logoY + (logoFrameH - drawH) / 2;
      doc.addImage(businessLogo, logoFormat, imgX, imgY, drawW, drawH);
      textStartY = logoY + logoFrameH + (isA5 ? 14 : 18);
    } catch {
      textStartY = isA5 ? 32 : 38;
    }
  }

  doc.setTextColor(headerTextColor[0], headerTextColor[1], headerTextColor[2]);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(isA5 ? 12 : 15.5);
  doc.text(settings.businessName || BILKOT_APP_NAME, marginX, textStartY);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(isA5 ? 7.5 : 8.8);
  const subParts = [
    settings.gstin ? `GSTIN: ${settings.gstin}` : '',
    settings.phone ? `Ph: ${settings.phone}` : '',
    settings.stateName ? `State: ${settings.stateName}` : '',
  ].filter(Boolean);
  if (subParts.length > 0) {
    doc.text(subParts.join(' | ').slice(0, isA5 ? 58 : 88), marginX, textStartY + (isA5 ? 12 : 14));
  }
  if (settings.address) {
    doc.text(settings.address.slice(0, isA5 ? 58 : 88), marginX, textStartY + (isA5 ? 23 : 27));
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(isA5 ? 10.5 : 13);
  doc.text(docTitle, rightX, isA5 ? 32 : 38, { align: 'right' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(isA5 ? 8 : 9.5);
  doc.text(`No: ${invoice.invoiceNumber}`, rightX, isA5 ? 46 : 54, { align: 'right' });
  doc.text(`Date: ${formatDateTime(invoice.createdAt)}`, rightX, isA5 ? 58 : 69, { align: 'right' });

  const infoTop = headerHeight + (isA5 ? 18 : 26);
  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(isA5 ? 8.5 : 10);
  doc.text('Billed To:', marginX, infoTop);
  doc.setFont('helvetica', 'normal');
  doc.text(invoice.customerName, marginX, infoTop + 13);
  let leftCursor = infoTop + 25;
  if (invoice.customerPhone) {
    doc.text(`Phone: ${invoice.customerPhone}`, marginX, leftCursor);
    leftCursor += 12;
  }
  if (invoice.customerGstin) {
    doc.text(`GSTIN: ${invoice.customerGstin}`, marginX, leftCursor);
    leftCursor += 12;
  }

  const rightInfoX = isA5 ? pageWidth - 155 : 355;
  doc.setFont('helvetica', 'bold');
  doc.text('Invoice Details:', rightInfoX, infoTop);
  doc.setFont('helvetica', 'normal');
  doc.text(`Mode: ${invoice.paymentMode} (${invoice.status.toUpperCase()})`, rightInfoX, infoTop + 13);
  doc.text(`Supply: ${isNonGst ? 'Non-GST' : isInterstate ? 'Interstate (IGST)' : 'Intrastate (CGST+SGST)'}`, rightInfoX, infoTop + 25);
  doc.text(`Billed By: ${invoice.cashierName}`, rightInfoX, infoTop + 37);
  if (invoice.ewayBillNo || invoice.vehicleNo) {
    doc.text(
      [invoice.ewayBillNo ? `E-Way: ${invoice.ewayBillNo}` : '', invoice.vehicleNo ? `Veh: ${invoice.vehicleNo}` : '']
        .filter(Boolean)
        .join(' | '),
      rightInfoX,
      infoTop + 49
    );
  }

  const tableHead = isNonGst
    ? [['#', 'Item', 'HSN', 'Qty', 'MRP', 'Rate', 'Amount']]
    : [['#', 'Item', 'HSN', 'Qty', 'Rate', 'GST %', 'Tax', 'Amount']];

  const tableBody = invoice.items.map((item, idx) =>
    isNonGst
      ? [
          String(idx + 1),
          item.name,
          item.hsnCode || '—',
          `${item.qty} ${item.unit}`,
          item.mrp ? moneyPlain(item.mrp) : '—',
          moneyPlain(item.unitPrice),
          moneyPlain(item.lineTotal),
        ]
      : [
          String(idx + 1),
          item.name,
          item.hsnCode || '—',
          `${item.qty} ${item.unit}`,
          moneyPlain(item.unitPrice),
          `${item.gstRate}%`,
          moneyPlain(item.lineTax),
          moneyPlain(item.lineTotal),
        ]
  );

  const headFill: [number, number, number] =
    theme === 'modern' ? [29, 78, 216] : theme === 'minimal' ? [51, 65, 85] : [15, 23, 42];

  autoTable(doc, {
    startY: Math.max(leftCursor + 10, infoTop + 56),
    head: tableHead,
    body: tableBody,
    headStyles: { fillColor: headFill, textColor: 255, fontSize: isA5 ? 7.5 : 8.5 },
    bodyStyles: { fontSize: isA5 ? 7.5 : 8.5, textColor: [30, 41, 59] },
    columnStyles: isNonGst
      ? {
          0: { cellWidth: 20 },
          3: { halign: 'right' },
          4: { halign: 'right' },
          5: { halign: 'right' },
          6: { halign: 'right' },
        }
      : {
          0: { cellWidth: 20 },
          3: { halign: 'right' },
          4: { halign: 'right' },
          5: { halign: 'right' },
          6: { halign: 'right' },
          7: { halign: 'right' },
        },
    margin: { left: marginX, right: marginX },
  });

  const finalY =
    ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 300) + 18;

  const summaryX = isA5 ? pageWidth - 175 : 385;
  let yCur = finalY;
  doc.setFontSize(isA5 ? 8.5 : 9.5);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(15, 23, 42);
  doc.text('Subtotal:', summaryX, yCur);
  doc.text(moneyPlain(invoice.subtotal), rightX, yCur, { align: 'right' });
  yCur += 14;

  if (!isNonGst && invoice.taxTotal > 0) {
    if (isInterstate) {
      doc.text('IGST:', summaryX, yCur);
      doc.text(moneyPlain(invoice.igstTotal ?? invoice.taxTotal), rightX, yCur, { align: 'right' });
      yCur += 14;
    } else {
      const halfTax = invoice.taxTotal / 2;
      doc.text('CGST:', summaryX, yCur);
      doc.text(moneyPlain(invoice.cgstTotal ?? halfTax), rightX, yCur, { align: 'right' });
      yCur += 14;
      doc.text('SGST:', summaryX, yCur);
      doc.text(moneyPlain(invoice.sgstTotal ?? halfTax), rightX, yCur, { align: 'right' });
      yCur += 14;
    }
  }

  if (invoice.discount > 0) {
    doc.text('Discount:', summaryX, yCur);
    doc.text(`- ${moneyPlain(invoice.discount)}`, rightX, yCur, { align: 'right' });
    yCur += 14;
  }

  doc.setDrawColor(203, 213, 225);
  doc.line(summaryX, yCur - 4, rightX, yCur - 4);
  yCur += 10;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(isA5 ? 10.5 : 12);
  doc.text('Grand Total:', summaryX, yCur);
  doc.text(moneyPlain(invoice.grandTotal), rightX, yCur, { align: 'right' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(isA5 ? 8 : 9.5);
  yCur += 15;
  doc.text(`Amount Paid: ${moneyPlain(invoice.amountPaid)}`, summaryX, yCur);
  const due = Math.max(0, invoice.grandTotal - invoice.amountPaid);
  if (due > 0.01) {
    yCur += 13;
    doc.setTextColor(185, 28, 28);
    doc.text(`Balance Due: ${moneyPlain(due)}`, summaryX, yCur);
  }

  if (invoice.notes || invoice.irn) {
    doc.setTextColor(71, 85, 105);
    doc.setFontSize(isA5 ? 7.5 : 8.5);
    let noteY = finalY;
    if (invoice.notes) {
      doc.text(`Notes: ${invoice.notes.slice(0, 60)}`, marginX, noteY);
      noteY += 12;
    }
    if (invoice.irn) {
      doc.text(`IRN: ${invoice.irn.slice(0, 44)}`, marginX, noteY);
    }
  }

  // Embed Left Link QR & Right UPI Payment QR side-by-side in ONE horizontal row
  const thermalCfg = loadThermalConfig();
  const linkQrUrl =
    settings.ratingQrUrl !== undefined
      ? sanitizeHttpQrUrl(settings.ratingQrUrl)
      : sanitizeHttpQrUrl(thermalCfg.ratingQrUrl) || DEFAULT_RATING_QR_URL;
  const linkQrLabel =
    (settings.ratingQrLabel ?? thermalCfg.ratingQrLabel ?? DEFAULT_RATING_QR_LABEL).trim() ||
    DEFAULT_RATING_QR_LABEL;

  const cleanUpiId = (settings.upiId || '').trim();
  const upiPayeeName = (settings.upiPayeeName || settings.businessName || BILKOT_APP_NAME).trim();
  const upiQrLabel = (settings.upiQrLabel || DEFAULT_UPI_QR_LABEL).trim() || DEFAULT_UPI_QR_LABEL;
  const payableAmount = due > 0.01 ? due : invoice.grandTotal;
  const upiUri = cleanUpiId
    ? buildUpiPaymentUri(cleanUpiId, upiPayeeName, payableAmount, invoice.invoiceNumber)
    : '';

  if (thermalCfg.showRatingQr && (linkQrUrl || upiUri)) {
    try {
      const [linkQrDataUrl, upiQrDataUrl] = await Promise.all([
        linkQrUrl ? generateQrDataUrl(linkQrUrl, 220).catch(() => '') : Promise.resolve(''),
        upiUri ? generateQrDataUrl(upiUri, 220).catch(() => '') : Promise.resolve(''),
      ]);

      if (linkQrDataUrl || upiQrDataUrl) {
        const qrSize = isA5 ? 64 : 82;
        let qrY = yCur + 18;
        if (qrY + qrSize + 44 > pageHeight - 36) {
          doc.addPage();
          qrY = 48;
        }

        const drawQrCard = (x: number, dataUrl: string, caption: string) => {
          doc.setDrawColor(226, 232, 240);
          doc.setFillColor(255, 255, 255);
          doc.roundedRect(x - 5, qrY - 5, qrSize + 10, qrSize + 26, 5, 5, 'FD');
          doc.addImage(dataUrl, 'PNG', x, qrY, qrSize, qrSize);
          doc.setTextColor(15, 23, 42);
          doc.setFont('helvetica', 'bold');
          doc.setFontSize(isA5 ? 7.5 : 9);
          doc.text(caption.slice(0, 22), x + qrSize / 2, qrY + qrSize + 14, { align: 'center' });
        };

        if (linkQrDataUrl && upiQrDataUrl) {
          drawQrCard(marginX + 6, linkQrDataUrl, linkQrLabel);
          drawQrCard(rightX - qrSize - 6, upiQrDataUrl, upiQrLabel);
        } else if (linkQrDataUrl) {
          drawQrCard(marginX + 6, linkQrDataUrl, linkQrLabel);
        } else if (upiQrDataUrl) {
          drawQrCard(rightX - qrSize - 6, upiQrDataUrl, upiQrLabel);
        }
      }
    } catch {
      // Safe fallback
    }
  }

  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(isA5 ? 8 : 9.5);
  doc.text(BILKOT_FOOTER_BRAND, pageWidth / 2, pageHeight - 30, { align: 'center' });
  doc.setTextColor(100, 116, 139);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(isA5 ? 7 : 8.5);
  doc.text('Thank you for your business.', pageWidth / 2, pageHeight - 16, { align: 'center' });

  doc.save(`${invoice.invoiceNumber}-${paperSize.toUpperCase()}.pdf`);
}

export function exportOrderPdf(order: OrderDocument, settings: WorkspaceSettings): void {
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const title =
    order.docType === 'estimate'
      ? 'ESTIMATE / QUOTATION'
      : order.docType === 'sale_order'
      ? 'SALE ORDER'
      : 'PURCHASE ORDER';

  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, 595, 82, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(17);
  doc.text(settings.businessName || BILKOT_APP_NAME, 40, 36);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.text(
    [settings.gstin ? `GSTIN: ${settings.gstin}` : '', settings.phone ? `Ph: ${settings.phone}` : '']
      .filter(Boolean)
      .join(' | '),
    40,
    54
  );
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.text(title, 555, 36, { align: 'right' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.text(`No: ${order.orderNumber}`, 555, 53, { align: 'right' });
  doc.text(`Valid Until: ${order.validUntil || '—'}`, 555, 68, { align: 'right' });

  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.text(order.docType === 'purchase_order' ? 'Supplier:' : 'Customer:', 40, 108);
  doc.setFont('helvetica', 'normal');
  doc.text(order.partyName, 40, 123);
  if (order.partyPhone) doc.text(`Phone: ${order.partyPhone}`, 40, 137);
  if (order.partyGstin) doc.text(`GSTIN: ${order.partyGstin}`, 40, 151);

  doc.setFont('helvetica', 'bold');
  doc.text('Status:', 380, 108);
  doc.setFont('helvetica', 'normal');
  doc.text(order.status.toUpperCase(), 380, 123);
  doc.text(`Date: ${formatDateTime(order.createdAt)}`, 380, 137);

  autoTable(doc, {
    startY: 168,
    head: [['#', 'Item', 'HSN', 'Qty', 'Rate', 'GST %', 'Tax', 'Amount']],
    body: order.items.map((item, idx) => [
      String(idx + 1),
      item.name,
      item.hsnCode || '—',
      `${item.qty} ${item.unit}`,
      moneyPlain(item.unitPrice),
      `${item.gstRate}%`,
      moneyPlain(item.lineTax),
      moneyPlain(item.lineTotal),
    ]),
    headStyles: { fillColor: [29, 78, 216], textColor: 255, fontSize: 8.5 },
    bodyStyles: { fontSize: 8.5 },
    margin: { left: 40, right: 40 },
  });

  const finalY =
    ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 340) + 22;

  doc.setFontSize(10);
  doc.text('Subtotal:', 410, finalY);
  doc.text(moneyPlain(order.subtotal), 555, finalY, { align: 'right' });
  doc.text('Tax Total:', 410, finalY + 16);
  doc.text(moneyPlain(order.taxTotal), 555, finalY + 16, { align: 'right' });
  if (order.discount > 0) {
    doc.text('Discount:', 410, finalY + 32);
    doc.text(`- ${moneyPlain(order.discount)}`, 555, finalY + 32, { align: 'right' });
  }
  const gY = order.discount > 0 ? finalY + 52 : finalY + 36;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.text('Estimated Total:', 385, gY);
  doc.text(moneyPlain(order.grandTotal), 555, gY, { align: 'right' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(100, 116, 139);
  doc.text('Note: Estimates & Orders do not impact inventory stock or party ledgers until converted.', 40, 795);
  doc.text(BILKOT_FOOTER_BRAND, 297, 814, { align: 'center' });
  doc.save(`${order.orderNumber}.pdf`);
}

export function exportPurchaseBillPdf(bill: PurchaseBill, settings: WorkspaceSettings): void {
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const title = bill.docType === 'purchase_return' ? 'PURCHASE RETURN / DEBIT NOTE' : 'PURCHASE BILL';

  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, 595, 82, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.text(settings.businessName || BILKOT_APP_NAME, 40, 36);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.text(title, 555, 36, { align: 'right' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.text(`Ref: ${bill.billNumber}`, 555, 53, { align: 'right' });
  doc.text(`Supplier Inv: ${bill.supplierInvoiceNo || '—'}`, 555, 68, { align: 'right' });

  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.text('Supplier:', 40, 108);
  doc.setFont('helvetica', 'normal');
  doc.text(bill.supplierName, 40, 123);
  if (bill.supplierGstin) doc.text(`GSTIN: ${bill.supplierGstin}`, 40, 137);

  doc.setFont('helvetica', 'bold');
  doc.text('Payment Details:', 370, 108);
  doc.setFont('helvetica', 'normal');
  doc.text(`Mode: ${bill.paymentMode} (${bill.status.toUpperCase()})`, 370, 123);
  doc.text(`Date: ${formatDateTime(bill.createdAt)}`, 370, 137);

  autoTable(doc, {
    startY: 162,
    head: [['#', 'Item', 'HSN', 'Qty', 'Purchase Rate', 'GST %', 'ITC Tax', 'Amount']],
    body: bill.items.map((item, idx) => [
      String(idx + 1),
      item.name,
      item.hsnCode || '—',
      `${item.qty} ${item.unit}`,
      moneyPlain(item.unitPrice),
      `${item.gstRate}%`,
      moneyPlain(item.lineTax),
      moneyPlain(item.lineTotal),
    ]),
    headStyles: { fillColor: [15, 23, 42], textColor: 255, fontSize: 8.5 },
    bodyStyles: { fontSize: 8.5 },
    margin: { left: 40, right: 40 },
  });

  const finalY =
    ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 340) + 22;

  doc.setFontSize(10);
  doc.text('Taxable Value:', 400, finalY);
  doc.text(moneyPlain(bill.subtotal), 555, finalY, { align: 'right' });
  if (bill.taxSupplyType === 'interstate') {
    doc.text('IGST (ITC):', 400, finalY + 16);
    doc.text(moneyPlain(bill.igstTotal), 555, finalY + 16, { align: 'right' });
  } else {
    doc.text('CGST + SGST (ITC):', 400, finalY + 16);
    doc.text(moneyPlain(bill.cgstTotal + bill.sgstTotal), 555, finalY + 16, { align: 'right' });
  }
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.text('Net Total:', 400, finalY + 38);
  doc.text(moneyPlain(bill.grandTotal), 555, finalY + 38, { align: 'right' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.text(`Paid: ${moneyPlain(bill.amountPaid)}`, 400, finalY + 54);
  doc.text(BILKOT_FOOTER_BRAND, 297, 814, { align: 'center' });
  doc.save(`${bill.billNumber}.pdf`);
}

export function exportEwayBillPdf(
  invoice: Invoice,
  settings: WorkspaceSettings,
  meta: { ewayBillNo: string; transporterName: string; vehicleNo: string; distanceKm: string }
): void {
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, 595, 76, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.text('E-WAY BILL / DISPATCH SLIP', 40, 38);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.text(`E-Way Bill No: ${meta.ewayBillNo || 'DRAFT'}`, 555, 34, { align: 'right' });
  doc.text(`Invoice #: ${invoice.invoiceNumber}`, 555, 52, { align: 'right' });

  doc.setTextColor(15, 23, 42);
  autoTable(doc, {
    startY: 96,
    head: [['Section', 'Details']],
    body: [
      ['Consignor (From)', `${settings.businessName} | GSTIN: ${settings.gstin || 'URP'} | ${settings.address || '—'}`],
      ['Consignee (To)', `${invoice.customerName} | Phone: ${invoice.customerPhone || '—'} | GSTIN: ${invoice.customerGstin || 'URP'}`],
      ['Document Date & Value', `${formatDateTime(invoice.createdAt)} | Taxable: ${moneyPlain(invoice.subtotal)} | Tax: ${moneyPlain(invoice.taxTotal)} | Total: ${moneyPlain(invoice.grandTotal)}`],
      ['Transporter', meta.transporterName || 'Self / Direct'],
      ['Vehicle Number', meta.vehicleNo || '—'],
      ['Approx Distance', meta.distanceKm ? `${meta.distanceKm} km` : '—'],
      ['IRN Reference', invoice.irn || 'Not Applicable / Pending'],
    ],
    headStyles: { fillColor: [29, 78, 216], textColor: 255 },
    columnStyles: { 0: { cellWidth: 150, fontStyle: 'bold' } },
    margin: { left: 40, right: 40 },
  });

  const nextY =
    ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 300) + 20;

  autoTable(doc, {
    startY: nextY,
    head: [['HSN/SAC', 'Product Description', 'Quantity', 'Taxable Value', 'GST %', 'Total']],
    body: invoice.items.map((item) => [
      item.hsnCode || '—',
      item.name,
      `${item.qty} ${item.unit}`,
      moneyPlain(item.lineTotal - item.lineTax),
      `${item.gstRate}%`,
      moneyPlain(item.lineTotal),
    ]),
    headStyles: { fillColor: [15, 23, 42], textColor: 255, fontSize: 8.5 },
    bodyStyles: { fontSize: 8.5 },
    margin: { left: 40, right: 40 },
  });

  doc.setFontSize(8.5);
  doc.setTextColor(100, 116, 139);
  doc.text(BILKOT_FOOTER_BRAND, 297, 814, { align: 'center' });
  doc.save(`eway-bill-${invoice.invoiceNumber}.pdf`);
}

export function exportReportTablePdf(params: {
  title: string;
  subtitle: string;
  columns: string[];
  rows: (string | number)[][];
  filename: string;
  settings: WorkspaceSettings;
}): void {
  const doc = new jsPDF({
    unit: 'pt',
    format: 'a4',
    orientation: params.columns.length > 6 ? 'landscape' : 'portrait',
  });
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.setTextColor(15, 23, 42);
  doc.text(`${params.settings.businessName || BILKOT_APP_NAME} — ${params.title}`, 36, 40);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(71, 85, 105);
  doc.text(`${params.subtitle}  |  Generated: ${formatDateTime(new Date())}`, 36, 56);

  autoTable(doc, {
    startY: 72,
    head: [params.columns],
    body: params.rows.map((r) => r.map((cell) => String(cell ?? ''))),
    headStyles: { fillColor: [15, 23, 42], textColor: 255, fontSize: 8 },
    bodyStyles: { fontSize: 8, textColor: [30, 41, 59] },
    margin: { left: 36, right: 36 },
  });

  doc.save(`${params.filename}-${getTodayIsoDate()}.pdf`);
}

export function exportReportTableExcel(params: {
  sheetName: string;
  columns: string[];
  rows: (string | number)[][];
  filename: string;
}): void {
  const objects = params.rows.map((r) => {
    const obj: Record<string, string | number> = {};
    params.columns.forEach((col, i) => {
      obj[col] = r[i] ?? '';
    });
    return obj;
  });
  const ws = XLSX.utils.json_to_sheet(objects);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, params.sheetName.slice(0, 30) || 'Report');
  XLSX.writeFile(wb, `${params.filename}-${getTodayIsoDate()}.xlsx`);
}

export function exportSalesReportPdf(
  invoices: Invoice[],
  settings: WorkspaceSettings,
  rangeLabel: string
): void {
  const doc = new jsPDF({ unit: 'pt', format: 'a4', orientation: 'landscape' });
  const active = invoices.filter((i) => i.status !== 'cancelled');
  const totalSales = active.reduce((sum, i) => sum + i.grandTotal, 0);
  const totalTax = active.reduce((sum, i) => sum + i.taxTotal, 0);
  const totalPaid = active.reduce((sum, i) => sum + i.amountPaid, 0);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.text(`${settings.businessName || BILKOT_APP_NAME} — Sales Report`, 40, 42);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(71, 85, 105);
  doc.text(
    `Range: ${rangeLabel}  |  Generated: ${formatDateTime(new Date())}  |  Invoices: ${invoices.length}`,
    40,
    60
  );
  doc.text(
    `Net Sales: ${moneyPlain(totalSales)}  |  GST Collected: ${moneyPlain(totalTax)}  |  Collected: ${moneyPlain(totalPaid)}`,
    40,
    76
  );

  autoTable(doc, {
    startY: 94,
    head: [
      ['Invoice #', 'Date', 'Customer', 'Mode', 'Status', 'Subtotal', 'GST', 'Discount', 'Grand Total', 'Paid'],
    ],
    body: invoices.map((inv) => [
      inv.invoiceNumber,
      formatShortDate(inv.createdAt),
      inv.customerName,
      inv.paymentMode,
      inv.status.toUpperCase(),
      moneyPlain(inv.subtotal),
      moneyPlain(inv.taxTotal),
      moneyPlain(inv.discount),
      moneyPlain(inv.grandTotal),
      moneyPlain(inv.amountPaid),
    ]),
    headStyles: { fillColor: [15, 23, 42], textColor: 255, fontSize: 8.5 },
    bodyStyles: { fontSize: 8.5 },
    margin: { left: 40, right: 40 },
  });

  doc.save(`bilkot-sales-report-${getTodayIsoDate()}.pdf`);
}

export function exportStockReportPdf(products: Product[], settings: WorkspaceSettings): void {
  const doc = new jsPDF({ unit: 'pt', format: 'a4', orientation: 'landscape' });
  const totalValue = products.reduce((sum, p) => sum + p.costPrice * p.stockQty, 0);
  const lowStockCount = products.filter((p) => p.stockQty <= p.minStockLevel).length;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.text(`${settings.businessName || BILKOT_APP_NAME} — Inventory & Stock Report`, 40, 42);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(71, 85, 105);
  doc.text(
    `Generated: ${formatDateTime(new Date())}  |  SKUs: ${products.length}  |  Low Stock: ${lowStockCount}  |  Valuation (Cost): ${moneyPlain(totalValue)}`,
    40,
    60
  );

  autoTable(doc, {
    startY: 78,
    head: [
      ['SKU', 'HSN', 'Product', 'Category', 'Stock', 'Min', 'Status', 'Cost', 'Rate', 'GST', 'Value (Cost)', 'Expiry'],
    ],
    body: products.map((p) => {
      const stockFmt = formatDualStock(p);
      return [
        p.sku,
        p.hsnCode || '—',
        p.name,
        p.category,
        stockFmt.secondaryText
          ? `${stockFmt.primaryText} (${stockFmt.secondaryText})`
          : stockFmt.primaryText,
        String(p.minStockLevel),
        p.stockQty <= 0 ? 'OUT' : p.stockQty <= p.minStockLevel ? 'LOW' : 'OK',
        moneyPlain(p.costPrice),
        moneyPlain(p.sellingPrice),
        `${p.gstRate}%`,
        moneyPlain(p.costPrice * p.stockQty),
        p.expiryDate || '—',
      ];
    }),
    headStyles: { fillColor: [15, 23, 42], textColor: 255, fontSize: 8 },
    bodyStyles: { fontSize: 8 },
    margin: { left: 32, right: 32 },
  });

  doc.save(`bilkot-stock-report-${getTodayIsoDate()}.pdf`);
}

export function exportSuppliersReportPdf(
  suppliers: Supplier[],
  transactions: SupplierTransaction[],
  settings: WorkspaceSettings
): void {
  const doc = new jsPDF({ unit: 'pt', format: 'a4', orientation: 'landscape' });
  const totalPayables = suppliers.reduce((sum, s) => sum + s.balancePayable, 0);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.text(`${settings.businessName || BILKOT_APP_NAME} — Supplier Accounting Statement`, 40, 42);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(71, 85, 105);
  doc.text(
    `Generated: ${formatDateTime(new Date())}  |  Suppliers: ${suppliers.length}  |  Total Payables: ${moneyPlain(totalPayables)}`,
    40,
    60
  );

  autoTable(doc, {
    startY: 78,
    head: [['Supplier', 'Contact', 'Phone', 'GSTIN', 'Total Purchased', 'Total Paid', 'Balance Payable']],
    body: suppliers.map((s) => [
      s.name,
      s.contactPerson || '—',
      s.phone || '—',
      s.gstin || '—',
      moneyPlain(s.totalPurchased),
      moneyPlain(s.totalPaid),
      moneyPlain(s.balancePayable),
    ]),
    headStyles: { fillColor: [15, 23, 42], textColor: 255, fontSize: 8.5 },
    bodyStyles: { fontSize: 8.5 },
    margin: { left: 40, right: 40 },
  });

  if (transactions.length > 0) {
    const startY =
      ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 220) + 26;
    doc.setTextColor(15, 23, 42);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.text('Recent Supplier Ledger Transactions', 40, startY);

    autoTable(doc, {
      startY: startY + 12,
      head: [['Date', 'Supplier', 'Type', 'Mode', 'Reference', 'Amount', 'Notes']],
      body: transactions.slice(0, 60).map((tx) => [
        formatShortDate(tx.createdAt),
        tx.supplierName,
        tx.type.toUpperCase().replace('_', ' '),
        tx.paymentMode,
        tx.referenceNo || '—',
        moneyPlain(tx.amount),
        tx.notes || '—',
      ]),
      headStyles: { fillColor: [29, 78, 216], textColor: 255, fontSize: 8.5 },
      bodyStyles: { fontSize: 8.5 },
      margin: { left: 40, right: 40 },
    });
  }

  doc.save(`bilkot-suppliers-ledger-${getTodayIsoDate()}.pdf`);
}

export function exportSalesExcel(invoices: Invoice[]): void {
  const rows = invoices.map((inv) => ({
    'Invoice Number': inv.invoiceNumber,
    'Doc Type': inv.docType || 'gst_invoice',
    Date: formatDateTime(inv.createdAt),
    Customer: inv.customerName,
    Phone: inv.customerPhone,
    GSTIN: inv.customerGstin || '',
    'Payment Mode': inv.paymentMode,
    Status: inv.status,
    'Item Count': inv.items.length,
    Subtotal: inv.subtotal,
    CGST: inv.cgstTotal ?? (inv.taxSupplyType === 'interstate' ? 0 : inv.taxTotal / 2),
    SGST: inv.sgstTotal ?? (inv.taxSupplyType === 'interstate' ? 0 : inv.taxTotal / 2),
    IGST: inv.igstTotal ?? (inv.taxSupplyType === 'interstate' ? inv.taxTotal : 0),
    'GST Total': inv.taxTotal,
    Discount: inv.discount,
    'Grand Total': inv.grandTotal,
    'Amount Paid': inv.amountPaid,
    'Balance Due': Math.max(0, inv.grandTotal - inv.amountPaid),
    Cashier: inv.cashierName,
    Notes: inv.notes,
  }));
  const ws = XLSX.utils.json_to_sheet(rows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Sales Invoices');
  XLSX.writeFile(wb, `bilkot-sales-${getTodayIsoDate()}.xlsx`);
}

export function exportStockExcel(products: Product[]): void {
  const rows = products.map((p) => {
    const dual = getProductDualUnits(p);
    return {
      SKU: p.sku,
      'HSN/SAC': p.hsnCode || '',
      Barcode: p.barcode || '',
      'Product Name': p.name,
      Category: p.category,
      'Primary Unit': p.unit,
      'Secondary Unit': dual.hasDualUnit ? dual.secondaryUnit : '',
      'Pack Conversion': dual.hasDualUnit ? dual.conversionLabel : '',
      MRP: p.mrp ?? p.sellingPrice,
      'Cost Price': p.costPrice,
      'Selling Price': p.sellingPrice,
      'Secondary Rate': dual.hasDualUnit ? dual.secondaryRate : '',
      'GST %': p.gstRate,
      'Stock Qty': p.stockQty,
      'Secondary Stock Qty': dual.hasDualUnit
        ? Number((p.stockQty * dual.conversionRate).toFixed(3))
        : '',
      'Min Level': p.minStockLevel,
      Status: p.stockQty <= 0 ? 'Out of Stock' : p.stockQty <= p.minStockLevel ? 'Low Stock' : 'In Stock',
      'Stock Value (Cost)': Number((p.costPrice * p.stockQty).toFixed(2)),
      Supplier: p.supplierName,
      'Batch No': p.batchNo,
      'Expiry Date': p.expiryDate,
      'Serial Numbers': p.serialNumbers || '',
    };
  });
  const ws = XLSX.utils.json_to_sheet(rows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Stock Inventory');
  XLSX.writeFile(wb, `bilkot-stock-${getTodayIsoDate()}.xlsx`);
}

export function exportSuppliersExcel(
  suppliers: Supplier[],
  transactions: SupplierTransaction[]
): void {
  const wb = XLSX.utils.book_new();
  const supRows = suppliers.map((s) => ({
    Supplier: s.name,
    'Contact Person': s.contactPerson,
    Phone: s.phone,
    Email: s.email,
    GSTIN: s.gstin,
    Address: s.address,
    'Total Purchased': s.totalPurchased,
    'Total Paid': s.totalPaid,
    'Balance Payable': s.balancePayable,
  }));
  const txRows = transactions.map((t) => ({
    Date: formatDateTime(t.createdAt),
    Supplier: t.supplierName,
    Type: t.type,
    Amount: t.amount,
    'Payment Mode': t.paymentMode,
    Reference: t.referenceNo,
    Notes: t.notes,
    'Recorded By': t.recordedByName,
  }));
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(supRows), 'Suppliers');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(txRows), 'Supplier Ledger');
  XLSX.writeFile(wb, `bilkot-suppliers-${getTodayIsoDate()}.xlsx`);
}

export function exportFullWorkbookExcel(
  products: Product[],
  invoices: Invoice[],
  suppliers: Supplier[],
  transactions: SupplierTransaction[]
): void {
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.json_to_sheet(
      invoices.map((inv) => ({
        'Invoice #': inv.invoiceNumber,
        Date: formatDateTime(inv.createdAt),
        Customer: inv.customerName,
        Mode: inv.paymentMode,
        Status: inv.status,
        Subtotal: inv.subtotal,
        Tax: inv.taxTotal,
        Discount: inv.discount,
        Total: inv.grandTotal,
        Paid: inv.amountPaid,
      }))
    ),
    'Sales'
  );
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.json_to_sheet(
      products.map((p) => ({
        SKU: p.sku,
        HSN: p.hsnCode || '',
        Product: p.name,
        Category: p.category,
        Stock: p.stockQty,
        Unit: p.unit,
        MinLevel: p.minStockLevel,
        Cost: p.costPrice,
        MRP: p.mrp ?? p.sellingPrice,
        SellingPrice: p.sellingPrice,
        GST: p.gstRate,
        Supplier: p.supplierName,
        Expiry: p.expiryDate,
      }))
    ),
    'Inventory'
  );
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.json_to_sheet(
      suppliers.map((s) => ({
        Supplier: s.name,
        Contact: s.contactPerson,
        Phone: s.phone,
        GSTIN: s.gstin,
        Purchased: s.totalPurchased,
        Paid: s.totalPaid,
        BalancePayable: s.balancePayable,
      }))
    ),
    'Suppliers'
  );
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.json_to_sheet(
      transactions.map((t) => ({
        Date: formatDateTime(t.createdAt),
        Supplier: t.supplierName,
        Type: t.type,
        Amount: t.amount,
        Mode: t.paymentMode,
        Reference: t.referenceNo,
        Notes: t.notes,
      }))
    ),
    'Supplier Ledger'
  );
  XLSX.writeFile(wb, `bilkot-full-backup-${getTodayIsoDate()}.xlsx`);
}

export function downloadJsonBackup(payload: Record<string, unknown>): void {
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `bilkot-backup-${getTodayIsoDate()}.json`;
  a.click();
  URL.revokeObjectURL(url);
}

export function exportCustomersPdf(
  customers: Customer[],
  transactions: CustomerTransaction[],
  settings: WorkspaceSettings
): void {
  const doc = new jsPDF({ unit: 'pt', format: 'a4', orientation: 'landscape' });
  const totalDue = customers.reduce((sum, c) => sum + Math.max(0, c.balanceDue), 0);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.text(`${settings.businessName || BILKOT_APP_NAME} — Customer Udhari Ledger`, 40, 42);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(71, 85, 105);
  doc.text(
    `Generated: ${formatDateTime(new Date())}  |  Customers: ${customers.length}  |  Total Udhari Due: ${moneyPlain(totalDue)}`,
    40,
    60
  );

  autoTable(doc, {
    startY: 78,
    head: [['Customer', 'Phone', 'Village / Address', 'Total Billed', 'Total Jama', 'Balance Due']],
    body: customers.map((c) => [
      c.name,
      c.phone || '—',
      c.address || '—',
      moneyPlain(c.totalBilled),
      moneyPlain(c.totalPaid),
      moneyPlain(c.balanceDue),
    ]),
    headStyles: { fillColor: [15, 23, 42], textColor: 255, fontSize: 8.5 },
    bodyStyles: { fontSize: 8.5 },
    margin: { left: 40, right: 40 },
  });

  if (transactions.length > 0) {
    const startY =
      ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 220) + 26;
    doc.setTextColor(15, 23, 42);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.text('Recent Customer Udhari / Jama Transactions', 40, startY);

    autoTable(doc, {
      startY: startY + 12,
      head: [['Date', 'Customer', 'Type', 'Mode', 'Bill #', 'Amount', 'Notes']],
      body: transactions.slice(0, 60).map((tx) => [
        formatShortDate(tx.createdAt),
        tx.customerName,
        tx.type === 'udhari' ? 'UDHARI' : tx.type === 'credit_note' ? 'CREDIT NOTE' : 'JAMA',
        tx.paymentMode,
        tx.invoiceNumber || '—',
        moneyPlain(tx.amount),
        tx.notes || '—',
      ]),
      headStyles: { fillColor: [29, 78, 216], textColor: 255, fontSize: 8.5 },
      bodyStyles: { fontSize: 8.5 },
      margin: { left: 40, right: 40 },
    });
  }

  doc.save(`bilkot-customer-udhari-${getTodayIsoDate()}.pdf`);
}

export function exportCustomersExcel(
  customers: Customer[],
  transactions: CustomerTransaction[]
): void {
  const wb = XLSX.utils.book_new();
  const custRows = customers.map((c) => ({
    Customer: c.name,
    Phone: c.phone,
    Address: c.address,
    'Total Billed': c.totalBilled,
    'Total Paid (Jama)': c.totalPaid,
    'Balance Due (Udhari)': c.balanceDue,
    Notes: c.notes,
  }));
  const txRows = transactions.map((t) => ({
    Date: formatDateTime(t.createdAt),
    Customer: t.customerName,
    Type: t.type === 'udhari' ? 'Udhari' : t.type === 'credit_note' ? 'Credit Note' : 'Payment (Jama)',
    Amount: t.amount,
    Mode: t.paymentMode,
    'Invoice #': t.invoiceNumber,
    Notes: t.notes,
    'Recorded By': t.recordedByName,
  }));
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(custRows), 'Customers Udhari');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(txRows), 'Udhari Ledger');
  XLSX.writeFile(wb, `bilkot-customer-udhari-${getTodayIsoDate()}.xlsx`);
}
