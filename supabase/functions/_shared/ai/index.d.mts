// 지원 님 ai/index.mjs 의 느슨한 타입 선언 (JS 원본은 수정하지 않기 위해 선언만 둔다).
export interface AiProvider {
  name: string;
  model: string;
  configured: boolean;
  selectCourses(a: any): Promise<any>;
  planPath(a: any): Promise<any>;
  explainSemester(a: any): Promise<any>;
  planActivities(a: any): Promise<any>;
  chat(a: any): Promise<any>;
}
export function createProvider(opts?: {
  apiKey?: string;
  model?: string;
  effort?: string;
  budgets?: Record<string, number>;
  fetchImpl?: (url: string, init: any) => Promise<any>;
  onUsage?: (u: any) => void;
  timeoutMs?: number;
}): AiProvider;
export function prepareStudent(a: any): any;
export const ACTIVITIES: { activity_id: string; name: string; kind: string; group?: string; purpose: string; timing?: string; mode?: string; effort?: string; deliverable?: string }[];
export function buildSelectionRequest(a: any, b?: any): Promise<any>;
export function buildPlanRequest(a: any, b?: any): Promise<any>;
export function compactCourse(c: any): any;
export const fail: (message: string) => never;
