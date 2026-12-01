import {buildStudentContext,contextForMode} from './context.mjs';

// Pure integration adapter. All data is supplied by the calling backend.
export function prepareStudent({record,catalog,definition,interests,fewShot=true,planFewShot=false}){
  const courses=Array.isArray(catalog)?catalog:catalog.courses;
  const context=contextForMode(buildStudentContext({survey:record.survey,profile:record.profile,catalog:courses,definition,interests}),'rich');
  for(const key of ['approach','career'])if(!context.axes[key]?.positive?.definition||!context.axes[key]?.negative?.definition)throw new Error('축 정의가 필요합니다.');
  if(!context.type?.description)throw new Error('유형 설명이 필요합니다.');
  const all=['1-1','1-2','2-1','2-2','3-1','3-2','4-1','4-2'],start=all.indexOf(context.student.semester),horizon=record.profile.horizon;
  if(start<0||!Number.isInteger(horizon)||horizon<1||start+horizon>all.length)throw new Error('계획 학기를 확인해 주세요.');
  const completed=new Set(context.student.completed_courses),names=new Set(courses.filter(c=>completed.has(c.course_id)).map(c=>c.course_name));
  const candidates=courses.filter(c=>!completed.has(c.course_id)&&!names.has(c.course_name));
  if(!candidates.length)throw new Error('미이수 후보가 없습니다.');
  const count=Math.min(candidates.length,Math.max(10,Math.min(24,horizon*4+2))),minimum=Math.min(count,Math.max(1,horizon*2));
  return {context,candidates:structuredClone(candidates),count,minimum,semesters:all.slice(start,start+horizon),options:{few_shot:Boolean(fewShot),plan_few_shot:Boolean(planFewShot)}};
}
