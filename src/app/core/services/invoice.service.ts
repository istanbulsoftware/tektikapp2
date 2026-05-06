import { Injectable } from '@angular/core';
import { jsPDF } from 'jspdf';

export interface InvoiceLine {
  label: string;
  value: string;
}

export interface InvoicePayload {
  title: string;
  invoiceNo: string;
  operationNo: string;
  operationType: string;
  createdAt: string;
  status: string;
  totalAmount: string;
  routeSummary: string;
  details: InvoiceLine[];
}

@Injectable({
  providedIn: 'root'
})
export class InvoiceService {
  downloadPdf(payload: InvoicePayload): void {
    const pdf = new jsPDF({
      orientation: 'p',
      unit: 'mm',
      format: 'a4'
    });

    let y = 18;
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(20);
    pdf.text(payload.title, 14, y);

    y += 8;
    pdf.setFontSize(11);
    pdf.setFont('helvetica', 'normal');
    pdf.text(`Fatura No: ${payload.invoiceNo}`, 14, y);
    pdf.text(`Operasyon No: ${payload.operationNo}`, 110, y);

    y += 7;
    pdf.text(`Hizmet Turu: ${payload.operationType}`, 14, y);
    pdf.text(`Durum: ${payload.status}`, 110, y);

    y += 7;
    pdf.text(`Olusturma: ${payload.createdAt}`, 14, y);

    y += 10;
    pdf.setDrawColor(224, 232, 245);
    pdf.line(14, y, 196, y);

    y += 8;
    pdf.setFont('helvetica', 'bold');
    pdf.text('Rota Ozeti', 14, y);
    y += 6;
    pdf.setFont('helvetica', 'normal');
    const routeLines = pdf.splitTextToSize(payload.routeSummary, 182);
    pdf.text(routeLines, 14, y);
    y += routeLines.length * 6 + 4;

    pdf.setFont('helvetica', 'bold');
    pdf.text('Fatura Detaylari', 14, y);
    y += 8;

    payload.details.forEach((detail) => {
      if (y > 270) {
        pdf.addPage();
        y = 18;
      }
      pdf.setFont('helvetica', 'bold');
      pdf.text(detail.label, 14, y);
      pdf.setFont('helvetica', 'normal');
      const valueLines = pdf.splitTextToSize(detail.value || '-', 110);
      pdf.text(valueLines, 72, y);
      y += Math.max(valueLines.length * 6, 8);
    });

    y += 4;
    pdf.setDrawColor(224, 232, 245);
    pdf.line(14, y, 196, y);
    y += 10;
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(14);
    pdf.text(`Toplam: ${payload.totalAmount}`, 14, y);

    pdf.save(`${payload.invoiceNo}.pdf`);
  }
}
