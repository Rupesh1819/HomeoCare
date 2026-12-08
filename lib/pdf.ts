"use client";

import { sanitizeClinicDocumentMeta } from "@/lib/pdf-metadata";

let cachedPdfMake: any = null;

async function getPdfMake() {
  if (cachedPdfMake) return cachedPdfMake;
  const [{ default: pdfMake }, { default: pdfFonts }] = await Promise.all([
    import("pdfmake/build/pdfmake"),
    import("pdfmake/build/vfs_fonts"),
  ]);
  (pdfMake as any).vfs = (pdfFonts as any).pdfMake?.vfs || pdfFonts;
  cachedPdfMake = pdfMake;
  return cachedPdfMake;
}

async function loadImageAsDataUrl(url: string): Promise<string | null> {
  if (typeof window === "undefined") return null;
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    const blob = await res.blob();
    return await new Promise((resolve) => {
      const reader = new FileReader();
      reader.onloadend = () =>
        resolve(typeof reader.result === "string" ? reader.result : null);
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}

export async function downloadElementAsPDF(
  element: HTMLElement,
  filename: string
) {
  const images = Array.from(element.querySelectorAll("img"));
  await Promise.all(
    images.map(
      (img) =>
        new Promise<void>((resolve) => {
          if (img.complete) {
            resolve();
            return;
          }
          const done = () => resolve();
          img.addEventListener("load", done, { once: true });
          img.addEventListener("error", done, { once: true });
        })
    )
  );

  const [{ default: html2canvas }, pdfMake] = await Promise.all([
    import("html2canvas"),
    getPdfMake(),
  ]);

  const canvas = await html2canvas(element, {
    scale: 2,
    useCORS: true,
    backgroundColor: "#ffffff",
    logging: false,
  });

  const dataUrl = canvas.toDataURL("image/png");
  const docDefinition: any = {
    pageSize: "A4",
    pageMargins: [24, 24, 24, 24],
    content: [
      {
        image: dataUrl,
        fit: [547, 794],
        alignment: "center",
      },
    ],
  };

  const cleanName = filename.endsWith(".pdf") ? filename : `${filename}.pdf`;
  pdfMake.createPdf(docDefinition).download(cleanName);
}

type PrescriptionData = {
  clinicName: string;
  branchName: string;
  logoUrl?: string;
  doctorName: string;
  doctorReg: string;
  clinicPhone: string;
  clinicAddress?: string;
  timings?: string;
  patientName: string;
  patientAge: number;
  patientGender: string;
  patientId: string;
  date: string;
  diagnosis: string;
  items: { medicine: string; potency: string; dosage: string }[];
  labTests?: { name: string; category?: string; notes?: string }[];
  instructions: string;
  followUpDate: string;
  doctorDegrees?: string[];
};

type InvoiceData = {
  invoiceNumber: string;
  clinicName: string;
  branchName: string;
  logoUrl?: string;
  patientName: string;
  date: string;
  consultationFee?: number;
  medicineCharges?: number;
  labCharges?: number;
  additionalCharges?: number;
  discount?: number;
  tax?: number;
  paidAmount?: number;
  balanceDue?: number;
  amount: string;
  method: string;
  status: string;
  gstin?: string;
};

export async function downloadPrescriptionPDF(data: PrescriptionData) {
  const logoDataUrl = await loadImageAsDataUrl(data.logoUrl || "/logo.png");
  const meta = sanitizeClinicDocumentMeta({
    clinicName: data.clinicName,
    branchName: data.branchName,
    clinicPhone: data.clinicPhone,
    clinicAddress: data.clinicAddress,
    timings: data.timings,
    doctorName: data.doctorName,
    doctorReg: data.doctorReg,
    doctorDegrees: data.doctorDegrees,
  });

  const headerLeftStack: any = logoDataUrl
    ? {
        columns: [
          { image: logoDataUrl, width: 40, margin: [0, 0, 10, 0] },
          {
            stack: [
              { text: meta.clinicName, style: "clinicName" },
              { text: meta.branchName, style: "branchInfo" },
            ],
          },
        ],
      }
    : {
        stack: [
          { text: meta.clinicName, style: "clinicName" },
          { text: meta.branchName, style: "branchInfo" },
        ],
      };

  const docDefinition: any = {
    pageSize: "A4",
    pageMargins: [40, 36, 40, 50],
    content: [
      {
        columns: [
          headerLeftStack,
          {
            stack: [
              {
                text: meta.doctorName,
                style: "doctorName",
                alignment: "right",
                margin: [0, 0, 0, 2],
              },
              ...meta.doctorDegrees.map((degree) => ({
                text: degree,
                style: "doctorInfo",
                alignment: "right",
              })),
              {
                text: `Reg No. ${meta.doctorReg} · ${meta.clinicPhone}`,
                style: "doctorReg",
                alignment: "right",
                margin: [0, 2, 0, 0],
              },
            ],
          },
        ],
        margin: [0, 0, 0, 14],
      },
      {
        canvas: [
          {
            type: "line",
            x1: 0,
            y1: 0,
            x2: 515,
            y2: 0,
            lineWidth: 1,
            lineColor: "#e2e8f0",
          },
        ],
      },

      {
        columns: [
          {
            stack: [
              { text: "PATIENT", style: "label" },
              { text: data.patientName, style: "value" },
              {
                text: `${data.patientAge} years · ${data.patientGender} · ${data.patientId}`,
                style: "subValue",
              },
            ],
          },
          {
            stack: [
              { text: "DATE", style: "label" },
              { text: data.date, style: "value" },
              { text: `Diagnosis: ${data.diagnosis}`, style: "subValue" },
            ],
            alignment: "right",
          },
        ],
        margin: [0, 14, 0, 14],
      },

      { text: "Rx", style: "rxSymbol", margin: [0, 4, 0, 8] },

      {
        table: {
          headerRows: 1,
          widths: ["*", 85, "*"],
          body: [
            [
              { text: "Medicine", style: "tableHeader" },
              { text: "Potency", style: "tableHeader" },
              { text: "Dosage & Duration", style: "tableHeader" },
            ],
            ...data.items.map((item) => [
              { text: item.medicine, style: "tableCellBold" },
              { text: item.potency, style: "tableCell" },
              { text: item.dosage, style: "tableCell" },
            ]),
          ],
        },
        layout: {
          hLineWidth: () => 0.5,
          vLineWidth: () => 0,
          hLineColor: () => "#e2e8f0",
          paddingLeft: () => 8,
          paddingRight: () => 8,
          paddingTop: () => 8,
          paddingBottom: () => 8,
        },
        margin: [0, 0, 0, 16],
      },

      data.labTests && data.labTests.length > 0
        ? {
            stack: [
              {
                text: "PRESCRIBED DIAGNOSTIC TESTS (LAB ORDERS)",
                style: "sectionTitle",
                margin: [0, 0, 0, 6],
              },
              {
                ul: data.labTests.map((t) =>
                  `${t.name}${t.category ? ` (${t.category})` : ""}${t.notes ? ` — ${t.notes}` : ""}`
                ),
                style: "instructionText",
              },
            ],
            margin: [0, 0, 0, 16],
          }
        : {},

      data.instructions
        ? {
            stack: [
              { text: "INSTRUCTIONS", style: "label" },
              { text: data.instructions, style: "instructionText" },
            ],
            margin: [0, 0, 0, 14],
          }
        : {},

      data.followUpDate
        ? {
            stack: [
              { text: "NEXT FOLLOW-UP", style: "label" },
              { text: data.followUpDate, style: "value" },
            ],
            margin: [0, 0, 0, 24],
          }
        : { text: "", margin: [0, 0, 0, 24] },

      {
        canvas: [
          {
            type: "line",
            x1: 0,
            y1: 0,
            x2: 515,
            y2: 0,
            lineWidth: 0.5,
            lineColor: "#e2e8f0",
          },
        ],
      },
      {
        columns: [
          {
            stack: [
              {
                text: meta.timings,
                style: "footerMeta",
              },
              {
                text: meta.clinicAddress,
                style: "footerMeta",
              },
            ],
            margin: [0, 10, 0, 0],
          },
          {
            stack: [
              { text: " ", margin: [0, 18, 0, 0] },
              {
                canvas: [
                  {
                    type: "line",
                    x1: 0,
                    y1: 0,
                    x2: 140,
                    y2: 0,
                    lineWidth: 0.75,
                    lineColor: "#64748b",
                  },
                ],
                alignment: "right",
              },
              {
                text: "Doctor's Signature",
                style: "signatureLabel",
                alignment: "right",
                margin: [0, 4, 0, 0],
              },
            ],
            width: 160,
          },
        ],
      },
    ],
    styles: {
      clinicName: { fontSize: 16, bold: true, color: "#0f172a" },
      branchInfo: { fontSize: 8.5, color: "#64748b", margin: [0, 1.5, 0, 0] },
      doctorName: { fontSize: 12, bold: true, color: "#0f172a" },
      doctorInfo: { fontSize: 8.5, color: "#475569" },
      doctorReg: { fontSize: 8.5, bold: true, color: "#0284c7" },
      label: { fontSize: 8, color: "#94a3b8", bold: true },
      sectionTitle: { fontSize: 9, color: "#0284c7", bold: true },
      value: { fontSize: 11, bold: true, color: "#0f172a", margin: [0, 2, 0, 0] },
      subValue: { fontSize: 9, color: "#64748b", margin: [0, 1, 0, 0] },
      rxSymbol: { fontSize: 20, bold: true, color: "#0284c7" },
      tableHeader: {
        fontSize: 9,
        bold: true,
        color: "#64748b",
        fillColor: "#f8fafc",
      },
      tableCell: { fontSize: 10, color: "#334155" },
      tableCellBold: { fontSize: 10, bold: true, color: "#0f172a" },
      instructionText: { fontSize: 9.5, color: "#334155", margin: [0, 4, 0, 0] },
      footerMeta: { fontSize: 8, color: "#64748b", margin: [0, 1, 0, 0] },
      signatureLabel: { fontSize: 8.5, bold: true, color: "#334155" },
    },
  };

  const pdfMake = await getPdfMake();
  pdfMake
    .createPdf(docDefinition)
    .download(`Prescription_${data.patientName.replace(/\s+/g, "_")}.pdf`);
}

function buildInvoiceDocDefinition(
  data: InvoiceData,
  logoDataUrl?: string | null
): any {
  const itemsList: any[] = [];
  if (data.consultationFee && data.consultationFee > 0) {
    itemsList.push([
      { text: "Doctor Consultation & Clinical Service", style: "tableCell" },
      {
        text: `₹${data.consultationFee}`,
        style: "tableCell",
        alignment: "right",
      },
    ]);
  }
  if (data.medicineCharges && data.medicineCharges > 0) {
    itemsList.push([
      { text: "Pharmacy & Medicine Supply", style: "tableCell" },
      {
        text: `₹${data.medicineCharges}`,
        style: "tableCell",
        alignment: "right",
      },
    ]);
  }
  if (data.labCharges && data.labCharges > 0) {
    itemsList.push([
      { text: "Diagnostic & Laboratory Tests", style: "tableCell" },
      { text: `₹${data.labCharges}`, style: "tableCell", alignment: "right" },
    ]);
  }
  if (data.additionalCharges && data.additionalCharges > 0) {
    itemsList.push([
      { text: "Procedures & Additional Services", style: "tableCell" },
      {
        text: `₹${data.additionalCharges}`,
        style: "tableCell",
        alignment: "right",
      },
    ]);
  }
  if (itemsList.length === 0) {
    itemsList.push([
      { text: "Medical Consultation & Healthcare Services", style: "tableCell" },
      { text: data.amount, style: "tableCell", alignment: "right" },
    ]);
  }
  if (data.discount && data.discount > 0) {
    itemsList.push([
      { text: "Discount Applied", style: "tableCell" },
      { text: `-₹${data.discount}`, style: "tableCell", alignment: "right" },
    ]);
  }
  if (data.tax && data.tax > 0) {
    itemsList.push([
      { text: "GST / Tax", style: "tableCell" },
      { text: `+₹${data.tax}`, style: "tableCell", alignment: "right" },
    ]);
  }

  const invoiceMeta = sanitizeClinicDocumentMeta({
    clinicName: data.clinicName,
    branchName: data.branchName,
    gstin: data.gstin,
  });

  const headerStack = [
    { text: invoiceMeta.clinicName, style: "clinicName" },
    {
      text: invoiceMeta.branchName,
      style: "branchInfo",
    },
    ...(invoiceMeta.gstin
      ? [{ text: `GSTIN: ${invoiceMeta.gstin}`, style: "branchInfo" }]
      : []),
  ];

  const headerLeft = logoDataUrl
    ? {
        columns: [
          { image: logoDataUrl, width: 38, margin: [0, 0, 10, 0] },
          { stack: headerStack },
        ],
      }
    : {
        stack: headerStack,
      };

  return {
    pageSize: "A4",
    pageMargins: [40, 40, 40, 60],
    content: [
      {
        columns: [
          headerLeft,
          {
            stack: [
              {
                text: "TAX INVOICE / RECEIPT",
                style: "invoiceTitle",
                alignment: "right",
              },
              {
                text: data.invoiceNumber,
                style: "invoiceNumber",
                alignment: "right",
              },
            ],
          },
        ],
        margin: [0, 0, 0, 20],
      },
      {
        canvas: [
          {
            type: "line",
            x1: 0,
            y1: 0,
            x2: 515,
            y2: 0,
            lineWidth: 1,
            lineColor: "#e2e8f0",
          },
        ],
      },

      {
        columns: [
          {
            stack: [
              { text: "PATIENT / BILL TO", style: "label" },
              { text: data.patientName, style: "value" },
            ],
          },
          {
            stack: [
              { text: "INVOICE DATE", style: "label" },
              { text: data.date, style: "value" },
              { text: `Payment Mode: ${data.method}`, style: "subValue" },
            ],
            alignment: "right",
          },
        ],
        margin: [0, 15, 0, 20],
      },

      {
        table: {
          headerRows: 1,
          widths: ["*", 120],
          body: [
            [
              { text: "Service Description", style: "tableHeader" },
              { text: "Amount (INR)", style: "tableHeader", alignment: "right" },
            ],
            ...itemsList,
          ],
        },
        layout: {
          hLineWidth: () => 0.5,
          vLineWidth: () => 0,
          hLineColor: () => "#e2e8f0",
          paddingLeft: () => 8,
          paddingRight: () => 8,
          paddingTop: () => 8,
          paddingBottom: () => 8,
        },
        margin: [0, 0, 0, 20],
      },

      {
        columns: [
          {
            stack: [
              {
                text: `Status: ${data.status.toUpperCase()}`,
                style: "statusPill",
                color:
                  data.status.toLowerCase() === "paid" ? "#047857" : "#c2410c",
              },
            ],
          },
          {
            stack: [
              {
                columns: [
                  { text: "Total Amount:", style: "totalLabel", width: "auto" },
                  { text: data.amount, style: "totalValue", alignment: "right" },
                ],
              },
              ...(data.paidAmount !== undefined
                ? [
                    {
                      columns: [
                        { text: "Paid:", style: "subValue", width: "auto" },
                        {
                          text: `₹${data.paidAmount.toLocaleString("en-IN")}`,
                          style: "subValue",
                          alignment: "right",
                        },
                      ],
                    },
                    {
                      columns: [
                        {
                          text: "Balance Due:",
                          style: "subValue",
                          width: "auto",
                        },
                        {
                          text: `₹${(data.balanceDue ?? 0).toLocaleString("en-IN")}`,
                          style: "subValue",
                          alignment: "right",
                        },
                      ],
                    },
                  ]
                : []),
            ],
            width: 220,
          },
        ],
        margin: [0, 0, 0, 40],
      },

      {
        canvas: [
          {
            type: "line",
            x1: 0,
            y1: 0,
            x2: 515,
            y2: 0,
            lineWidth: 0.5,
            lineColor: "#e2e8f0",
          },
        ],
      },
      {
        text: `Thank you for choosing ${invoiceMeta.clinicName}.`,
        style: "thankYou",
        margin: [0, 15, 0, 0],
      },
      {
        text: "This is an official computer-generated invoice.",
        style: "footerNote",
        margin: [0, 4, 0, 0],
      },
    ],
    styles: {
      clinicName: { fontSize: 16, bold: true, color: "#0f172a" },
      branchInfo: { fontSize: 9, color: "#64748b", margin: [0, 2, 0, 0] },
      invoiceTitle: { fontSize: 13, bold: true, color: "#0284c7" },
      invoiceNumber: { fontSize: 10, color: "#64748b", margin: [0, 3, 0, 0] },
      label: { fontSize: 8, color: "#94a3b8", bold: true },
      value: { fontSize: 12, bold: true, color: "#0f172a", margin: [0, 3, 0, 0] },
      subValue: { fontSize: 9, color: "#64748b", margin: [0, 2, 0, 0] },
      tableHeader: {
        fontSize: 9,
        bold: true,
        color: "#64748b",
        fillColor: "#f8fafc",
      },
      tableCell: { fontSize: 10, color: "#0f172a" },
      statusPill: { fontSize: 10, bold: true },
      totalLabel: { fontSize: 13, bold: true, color: "#0f172a" },
      totalValue: { fontSize: 13, bold: true, color: "#0284c7" },
      thankYou: { fontSize: 10, color: "#334155", alignment: "center" },
      footerNote: { fontSize: 8, color: "#94a3b8", alignment: "center" },
    },
  };
}

export async function downloadInvoicePDF(data: InvoiceData) {
  const [pdfMake, logoDataUrl] = await Promise.all([
    getPdfMake(),
    loadImageAsDataUrl(data.logoUrl || "/logo.png"),
  ]);
  const docDefinition = buildInvoiceDocDefinition(data, logoDataUrl);
  pdfMake
    .createPdf(docDefinition)
    .download(`Invoice_${data.invoiceNumber}.pdf`);
}

export async function printInvoicePDF(data: InvoiceData) {
  const [pdfMake, logoDataUrl] = await Promise.all([
    getPdfMake(),
    loadImageAsDataUrl(data.logoUrl || "/logo.png"),
  ]);
  const docDefinition = buildInvoiceDocDefinition(data, logoDataUrl);
  pdfMake.createPdf(docDefinition).print();
}
