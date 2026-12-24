import React from 'react';
import { FileDown, Printer, Share2, Download } from 'lucide-react';
import { Button } from '@/components/ui/button';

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
        <Button
          onClick={onExportPdf}
          variant="outline"
          className="h-auto gap-0 rounded-sm border-border bg-transparent px-3 py-1.5 font-normal text-muted-foreground hover:text-foreground"
        >
          <FileDown className="h-4 w-4 mr-1.5" />
          PDF
        </Button>
        <Button
          onClick={onPrint}
          variant="outline"
          className="h-auto gap-0 rounded-sm border-border bg-transparent px-3 py-1.5 font-normal text-muted-foreground hover:text-foreground"
        >
          <Printer className="h-4 w-4 mr-1.5" />
          Print
        </Button>
        <Button
          onClick={onShare}
          variant="outline"
          className="h-auto gap-0 rounded-sm border-border bg-transparent px-3 py-1.5 font-normal text-muted-foreground hover:text-foreground"
        >
          <Share2 className="h-4 w-4 mr-1.5" />
          Share
        </Button>
        <Button
          onClick={onExport}
          className="h-auto gap-0 rounded-sm px-3 py-1.5 font-normal"
        >
          <Download className="h-4 w-4 mr-1.5" />
          Export
        </Button>
      </div>
    </div>
  );
}
