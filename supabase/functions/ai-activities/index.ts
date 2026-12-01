// ai-activities: 비교과 전용 단계 (모든 계획 학기의 활동을 한 번에 정한다. 로직은 ../_shared/pipeline.ts)
import { serveStage } from '../_shared/serve.ts';

Deno.serve(serveStage('activities'));
