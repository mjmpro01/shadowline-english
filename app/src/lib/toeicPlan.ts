import type { Translate } from '../i18n'
import type { MessageKey } from '../i18n/en'
import type { ToeicPlan, ToeicTask } from '../repository'

export const PLAN_MINUTES = ['15', '30', '60'] as const

/** Where a task is done. */
export function taskPath(task: ToeicTask): string {
  switch (task.kind) {
    case 'mistakes':
      return '/review'
    case 'part':
      return `/toeic/practice/${task.part}`
    case 'words':
      return `/vocabulary/toeic/${task.topic}`
    case 'speaking':
      return '/speaking'
    case 'writing':
      return '/writing'
    case 'test':
      return `/tests/${task.test}`
    default:
      return '/mocks'
  }
}

/** A task in a line: what it is, and which one. */
export function taskName(task: ToeicTask, t: Translate): string {
  if (task.kind === 'part') return `${t('toeic.partName', task.part!)}: ${t(`toeic.part.${task.part}` as MessageKey)}`
  if (task.kind === 'words') return t('toeicPlan.task.words', t(`toeicWords.topic.${task.topic}` as MessageKey))
  return taskShort(task, t)
}

/** A task in a word or two, for the days ahead. */
export function taskShort(task: ToeicTask, t: Translate): string {
  if (task.kind === 'part') return t('toeic.partName', task.part!)
  if (task.kind === 'words') return t('toeicPlan.words')
  if (task.kind === 'test') return t(task.full ? 'toeicPlan.task.full' : 'toeicPlan.task.mini')
  return t(`toeicPlan.task.${task.kind}`)
}

export const isTest = (task: ToeicTask) => task.kind === 'test' || task.kind === 'mockSpeaking' || task.kind === 'mockWriting'

/** What this stretch of the way is for. */
export function stageOf(plan: Pick<ToeicPlan, 'daysLeft' | 'tasks'>): MessageKey {
  const left = plan.daysLeft
  if (left === 0) return 'toeicPlan.stage.exam'
  if (left === 1) return 'toeicPlan.stage.eve'
  if (left === null) return 'toeicPlan.stage.open'
  if (left < 0) return 'toeicPlan.stage.past'
  if (left <= 14) return 'toeicPlan.stage.last'
  return left <= 28 ? 'toeicPlan.stage.full' : 'toeicPlan.stage.build'
}
