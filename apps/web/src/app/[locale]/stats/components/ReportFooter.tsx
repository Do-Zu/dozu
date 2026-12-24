import React from 'react';
import { FileDown, Printer, Share2, Download } from 'lucide-react';

interface ReportFooterProps {
  onExportPdf: () => void;
  onPrint: () => void;
  onShare: () => void;
  onExport: () => void;
}

export function ReportFooter({ onExportPdf, onPrint, onShare, onExport }: ReportFooterProps) {
  return (
    <div className="flex items-center justify-between p-4 border-t">
      <span className="text-sm text-muted-foreground">Report generated on June 21, 2025</span>
      <div className="flex items-center space-x-3">
        <button
          onClick={onExportPdf}
          className="inline-flex items-center px-3 py-1.5 text-sm text-muted-foreground hover:text-foreground hover:bg-accent border rounded-sm transition-colors"
        >
          <FileDown className="h-4 w-4 mr-1.5" />
          PDF
        </button>
        <button
          onClick={onPrint}
          className="inline-flex items-center px-3 py-1.5 text-sm text-muted-foreground hover:text-foreground hover:bg-accent border rounded-sm transition-colors"
        >
          <Printer className="h-4 w-4 mr-1.5" />
          Print
        </button>
        <button
          onClick={onShare}
          className="inline-flex items-center px-3 py-1.5 text-sm text-muted-foreground hover:text-foreground hover:bg-accent border rounded-sm transition-colors"
        >
          <Share2 className="h-4 w-4 mr-1.5" />
          Share
        </button>
        <button
          onClick={onExport}
          className="inline-flex items-center px-3 py-1.5 text-sm text-primary-foreground bg-primary hover:bg-primary/90 rounded-sm transition-colors"
        >
          <Download className="h-4 w-4 mr-1.5" />
          Export
        </button>
      </div>
    </div>
  );
}
