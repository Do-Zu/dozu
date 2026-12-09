import { Request, Response } from 'express';
import { generativeService } from '@/services/generative/v3/generative.service';
import { SuccessResponse } from '@/core/success';
import { BadRequest } from '@/core/error';
import { GenerateContentRequestInterface, JobStatusResponseInterface } from '@/dtos/generate';
import { IGenerateOptions } from '@/dtos/generate/models/GenerateContentRequestInterface';
import { isEmpty } from '@/utils/common';
import logger from '@/utils/logger';
import { STATUS_GEN } from '@/services/generative/utils/constant';
import { DEFAULT_MAX_ITEM_GEN } from '@/utils/prompt';
import { parseModelSelection } from '@/ai';

/** The request's options with the model choice checked and trimmed to { connectionId, modelId }, so nothing else rides along into a job or the Provider call. */
function withCheckedModel(options?: IGenerateOptions): IGenerateOptions | undefined {
    const model = parseModelSelection(options?.model);
    return options && { ...options, model };
}

class GenerateController {
    constructor() {}

    async generateContent(req: Request, res: Response) {
        const { content, type, inputSetId, method, options } = req.body as GenerateContentRequestInterface;

        if (!content) {
            throw new BadRequest('Content is required');
        }

        if (isEmpty(type)) {
            throw new BadRequest('Type is required');
        }

        if (
            options?.commonGenerateOptions?.numberOfItem &&
            options?.commonGenerateOptions.numberOfItem > DEFAULT_MAX_ITEM_GEN
        ) {
            throw new BadRequest('Amount Item Request Over');
        }

        const checkedOptions = withCheckedModel(options);

        const jobInfo = await generativeService.registerGenerateContentByLLM({
            content,
            type,
            inputSetId,
            method,
            options: checkedOptions,
        });

        SuccessResponse.accepted(
            res,
            {
                ...jobInfo,
                sse: {
                    event: jobInfo.status,
                },
            },
            'Content generation in progress'
        );
    }

    public async streamGenerateContent(req: Request, res: Response) {
        let isClientDisConnected = false;
        const clientGone = new AbortController();

        try {
            const { content, type, inputSetId, method, options } = req.body as GenerateContentRequestInterface;

            if (!content) {
                throw new BadRequest('Content is required');
            }

            if (isEmpty(type)) {
                throw new BadRequest('Type is required');
            }

            const checkedOptions = withCheckedModel(options);

            res.writeHead(200, {
                'Content-Type': 'text/event-stream',
                'Cache-Control': 'no-cache',
                Connection: 'keep-alive',
            });

            res.write(`data: ${JSON.stringify({ status: STATUS_GEN.connected })}\n\n`);

            res.on('close', () => {
                isClientDisConnected = true;
                clientGone.abort();
                logger.info(`Client disconnected`);
            });

            const streamGenerator = generativeService.streamGenerateContent(
                { content, type, inputSetId, method, options: checkedOptions },
                clientGone.signal
            );

            for await (const packet of streamGenerator) {
                if (isClientDisConnected) break;

                res.write(`data: ${JSON.stringify(packet)}\n\n`);

                // if (res.flush) res.flush();
            }

            if (!isClientDisConnected) {
                res.write(`data: ${JSON.stringify({ status: STATUS_GEN.completed })}\n\n`);
                res.end();
            }
        } catch (error) {
            if (!isClientDisConnected) {
                const message = error instanceof Error ? error.message : String(error);
                res.write(`data: ${JSON.stringify({ status: STATUS_GEN.error, error, message })}\n\n`);
            }

            res.end();
        }
    }

    public async getGenerateContentStatus(req: Request, res: Response<JobStatusResponseInterface>) {
        const { jobId, type } = req.body;

        if (!jobId) {
            throw new BadRequest('Job ID is required ');
        }

        const result = await generativeService.getJobStatus(jobId, type);

        SuccessResponse.ok(res, result);
    }
}

export const generateController = new GenerateController();
