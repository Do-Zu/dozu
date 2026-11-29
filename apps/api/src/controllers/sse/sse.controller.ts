import { Request, Response } from 'express';
import { sseManager } from '@/services/sse/sse.service';
import logger from '@/utils/logger';
import { setTimeout as delay } from 'node:timers/promises';
import { isDesktopRuntime } from '@/config/runtimePaths.config';
import { getUserIdFromRequest } from '@/utils/auth/authHelpers.utils';
import { getDesktopGenerationStatus } from '@/services/generative/v3/desktopGeneration.service';
import { STATUS_GEN } from '@/services/generative/utils/constant';

const streamDesktopGeneration = async (ownerId: number, jobId: string, res: Response) => {
  let snapshot = await getDesktopGenerationStatus(ownerId, jobId);
  const disconnected = new AbortController();
  res.on('close', () => disconnected.abort());
  res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store' });
  res.write(`data: ${JSON.stringify({ status: STATUS_GEN.connected, jobId })}\n\n`);

  const poll = async () => {
    let previous = '';
    while (!disconnected.signal.aborted) {
      const { status, progress, data } = snapshot;
      const event = JSON.stringify({ jobId, status, progress, data: { data } });
      res.write(event === previous ? ':heartbeat\n\n' : `data: ${event}\n\n`);
      if (status === STATUS_GEN.completed || status === STATUS_GEN.error) return;
      previous = event;
      await delay(1000, undefined, { signal: disconnected.signal });
      snapshot = await getDesktopGenerationStatus(ownerId, jobId);
    }
  };
  await poll().catch(() => {
    if (!disconnected.signal.aborted) {
      res.write(`data: ${JSON.stringify({ jobId, status: STATUS_GEN.error })}\n\n`);
    }
  });
  res.end();
};

class SSEController {
  /**
   * Establishes SSE connection for a specific job
   */
  public async connectToJobEvents(req: Request, res: Response): Promise<void> {
    const jobId = req.params.jobId;
    if (isDesktopRuntime) {
      await streamDesktopGeneration(getUserIdFromRequest(req), jobId, res);
      return;
    }
    logger.info(`SSE connection request for job ${jobId}`);

    // Add client for this specific job - one client per job
    sseManager.addClient(jobId, res);
  }

  /**
   * Returns statistics about SSE connections (admin only)
   */
  public getStats(req: Request, res: Response): void {
    res.json({
      totalConnections: sseManager.getTotalConnections(),
      timestamp: new Date().toISOString(),
    });
  }
}

export const sseController = new SSEController();

