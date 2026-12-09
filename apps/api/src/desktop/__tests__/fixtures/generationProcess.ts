// Test fixture: the real Local Service startup (desktop database, pg-boss queue, generation job store) and the real
// GenerativeService, with only the provider connection stubbed to point at a fake LLM server. Run through tsx by
// generationRestart.test.ts; not a test itself.
//   argv: <dataDir> <llmBaseUrl> register            registers one generation and waits (the test kills this process)
//         <dataDir> <llmBaseUrl> resume <jobId>      starts again and prints the job status until it finishes
import { startDesktopDatabase, stopDesktopDatabase } from '@/desktop/db/startDesktopDatabase';

const [dataDir, llmBaseUrl, scenario, jobId] = process.argv.slice(2);

(async () => {
    process.env.DOZU_DESKTOP = '1';
    process.env.DOZU_DATA_DIR = dataDir;

    const { OpenAIService } = await import('@/services/generative/llm/strategies/providers/openai/openai.service');
    Object.assign(OpenAIService.prototype, {
        getModel: () => 'fake-model',
        getApiKey: () => 'fake-key',
        getProviderBaseUrl: () => llmBaseUrl,
        canLLMProcess: async () => true,
        handleRateLimitResponse: async () => true,
    });

    await startDesktopDatabase();
    console.log(`started pid=${process.pid}`);
    const { generativeService } = await import('@/services/generative/v3/generative.service');

    if (scenario === 'register') {
        const registered = await generativeService.registerGenerateContentByLLM({
            content: 'Photosynthesis turns light into sugar.',
            type: 'flashcard',
        } as never);
        console.log(`registered ${registered.jobId} status=${registered.status}`);
        await new Promise(() => undefined); // wait to be killed
    } else {
        for (;;) {
            const status = await generativeService.getJobStatus(jobId, 'FLASH_CARD');
            console.log(`status ${JSON.stringify(status)}`);
            if (status.status === 'completed' || status.status === 'error') break;
            await new Promise(resolve => setTimeout(resolve, 500));
        }
        await stopDesktopDatabase();
        console.log('closed');
        process.exit(0);
    }
})().catch(error => {
    console.log(`FAILED ${error?.stack ?? error}`);
    process.exit(3);
});
