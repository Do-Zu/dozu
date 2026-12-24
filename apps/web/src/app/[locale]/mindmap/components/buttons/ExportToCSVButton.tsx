import { Button } from '@/components/ui/button';
import { AppEdge, AppNode } from '@/types/mindmap/mindmap.type';
import { ChevronRight } from 'lucide-react';
import React from 'react';
import { useMindMapContext } from '../../context/MindMapContext';
import toastHelper from '@/utils/toast.helper';
import { useTranslations } from 'next-intl';
import Papa from 'papaparse';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';

interface FindOuterLeafsParams {
    nodes: AppNode[];
    edges: AppEdge[];
    outerLeafs: string[];
    currNodeId: string;
}
interface RetracePathsParams {
    edges: AppEdge[];
    outerLeafs: string[];
}

interface ExportToCSVButtonProps {
    isPanelExpanded: boolean;
}

const ExportToCSVButton = ({ isPanelExpanded }: ExportToCSVButtonProps) => {
    const t = useTranslations('ExportToCSVButton');
    const { nodes, edges } = useMindMapContext();
    const handleOnClickCSV = () => {
        let originNode = nodes.find((node) => node.data.isRoot);
        if (!originNode) {
            toastHelper.showErrorMessage(t('noRootNodeError'));
            return;
        }
        let outerLeafs: string[] = [];

        const findOuterLeafs = ({ nodes, edges, outerLeafs, currNodeId }: FindOuterLeafsParams): string[] => {
            const validTargets = edges.filter((edge) => edge.source === currNodeId).map((edge) => edge.target);
            if (validTargets.length === 0) {
                outerLeafs.push(currNodeId);
            }
            for (let vt of validTargets) {
                findOuterLeafs({ nodes, edges, outerLeafs, currNodeId: vt });
            }
            return outerLeafs;
        };
        outerLeafs = findOuterLeafs({ nodes, edges, outerLeafs, currNodeId: originNode?.data.nodeId as string });
        const retracePaths = ({ edges, outerLeafs }: RetracePathsParams) => {
            let pathArrays: string[][] = [];
            for (let leaf of outerLeafs) {
                let pathArray = [];
                pathArray.push(leaf);
                let nextNode = edges.find((edge) => edge.target === leaf)?.source;
                while (nextNode) {
                    pathArray.push(nextNode);
                    nextNode = edges.find((edge) => edge.target === nextNode)?.source;
                }
                pathArray = pathArray.reverse();
                let labelArray = pathArray.map((id) => nodes.find((node) => node.data.nodeId === id)?.data.label ?? id);
                pathArrays.push(labelArray);
            }
            return pathArrays;
        };
        const pathArrays = retracePaths({ edges, outerLeafs });
        const maxLength = Math.max(...pathArrays.map((path) => path.length));

        const handleDownloadCSV = (pathArrays: string[][], maxLength: number) => {
            //convert to csv string
            const header = Array.from({ length: maxLength }, (_, i) => i.toString());
            const paddedPaths = pathArrays.map((path) => {
                const padded = [...path];
                while (padded.length < maxLength - 1) {
                    padded.push('');
                }
                return padded;
            });
            // const escapeCSVField = (val: unknown) => {
            //     const s = String(val ?? '');
            //     // Escape quotes and wrap if needed; prefix formulas
            //     const needsWrap = /[",\n\r]/.test(s) || /^[=+\-@]/.test(s);
            //     const safe = s.replace(/"/g, '""');
            //     return needsWrap ? `"${safe}"` : safe;
            // };

            // const csvContent = [header, ...paddedPaths].map((row) => row.join(',')).join('\n');
            const csvContent = Papa.unparse([header, ...paddedPaths]);
            // const csvContent = [header, ...paddedPaths].map((row) => row.map(escapeCSVField).join(',')).join('\n');

            const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
            const url = URL.createObjectURL(blob);
            const link = document.createElement('a');
            link.href = url;
            link.download = 'mindmap.csv';
            document.body.appendChild(link);
            link.click();
            document.body.removeChild(link);
            URL.revokeObjectURL(url);
        };
        handleDownloadCSV(pathArrays, maxLength);
    };

    return (
        <Tooltip>
            <TooltipTrigger asChild>
                <Button size="icon-sm" variant="outline" onClick={handleOnClickCSV}>
                    <ChevronRight />
                    {isPanelExpanded ? <> </> : ''}
                </Button>
            </TooltipTrigger>
            <TooltipContent side="bottom"> {t('ExportToCSVButtonText')}</TooltipContent>
        </Tooltip>
    );
};

export default ExportToCSVButton;
