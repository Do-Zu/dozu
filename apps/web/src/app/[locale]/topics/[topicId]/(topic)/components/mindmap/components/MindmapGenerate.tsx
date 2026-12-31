import React, { useState } from 'react';
import { useTranslations } from 'next-intl';
import CustomizedGenerateOptions from './CustomizedGenerateOptions';
import DefaultGenerateButton from '../../generate/DefaultGenerateButton';
import { IColorTheme, IMindmapGenerateOptions, IMindmapType } from '@/types/mindmap/mindmap.type';
import { DEFAULT_THEME } from '../../../constants/mindmap/colorTheme.constant';
import { useTopicWorkspace } from '../../../context/TopicWorkspaceContext';
import toastHelper from '@/utils/toast.helper';
import { isNilOrEmpty } from '@/utils';

interface Props {
    /** Starts the generation from the chosen part of the lesson, with the chosen options. */
    onGenerate: (content: string, options: IMindmapGenerateOptions) => void;
}

export default function MindmapGenerate({ onGenerate }: Props) {
    const t = useTranslations('generate.stream');
    const [open, setOpen] = useState<boolean>(false);
    const [type, setType] = useState<IMindmapType>('abstract');
    const [colorTheme, setColorTheme] = useState<IColorTheme>(DEFAULT_THEME);
    const [range, setRange] = useState<{ start: number; end: number } | null>(null);
    const [instruction, setInstruction] = useState<string>('');
    const { getLearningMaterialContent } = useTopicWorkspace();

    function onGenerateClick() {
        const mindmapGenerateOptions: IMindmapGenerateOptions = { type, colorTheme, instruction };
        if (!range) {
            toastHelper.showErrorMessage('Range not found.');
            return;
        }
        if (range.start > range.end) {
            toastHelper.showSuccessMessage('Start section should be less than or equal to end section.');
            return;
        }
        try {
            const content = getLearningMaterialContent(range);
            if (isNilOrEmpty(content)) {
                toastHelper.showErrorMessage(t('noContent'));
                return;
            }
            setOpen(false);
            onGenerate(content, mindmapGenerateOptions);
        } catch (err) {
            toastHelper.showErrorMessage(err);
        }
    }

    return (
        <div className="flex flex-row items-center justify-center gap-2 py-4">
            <CustomizedGenerateOptions
                open={open}
                setOpen={setOpen}
                type={type}
                setType={setType}
                colorTheme={colorTheme}
                setColorTheme={setColorTheme}
                range={range}
                setRange={setRange}
                instruction={instruction}
                setInstruction={setInstruction}
                onGenerateClick={onGenerateClick}
            />
            <DefaultGenerateButton onClick={onGenerateClick} />
        </div>
    );
}
