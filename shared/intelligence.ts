import { z } from 'zod'
import { categories, levels } from './domain.js'
const line = z.string().trim().max(500)
const list = z.array(line).max(8)
export const fieldsSchema = z.object({
  suggestedTitle: z.string().trim().max(120),
  category: z.enum(categories),
  severity: z.enum(levels),
  description: z.string().trim().max(1500),
})
export const suggestion = fieldsSchema.extend({
  relevantImage: z.boolean(),
  visibleObservations: list,
  recommendedActions: list,
  uncertainties: list,
  humanReviewRequired: z.literal(true),
})
export type Suggestion = z.infer<typeof suggestion>
export const voiceFields = fieldsSchema.extend({ location: line })
export type Voice = {
  transcript: string
  fields?: z.infer<typeof voiceFields>
  matches: string[]
  warning?: string
}
export const comparison = z.object({
  imagesComparable: z.boolean(),
  sameLocationAssessment: line.min(2),
  beforeObservations: list,
  afterObservations: list,
  visibleImprovements: list,
  remainingIssues: list,
  workAssessment: z.enum([
    'Apparently completed',
    'Partially completed',
    'No visible improvement',
    'Insufficient evidence',
    'Different or incomparable locations',
    'Irrelevant photographs',
  ]),
  recommendedDecision: z.enum([
    'Recommend approval',
    'Recommend further inspection',
    'Recommend reassignment',
    'Request better evidence',
  ]),
  reasoningSummary: line.min(2),
  uncertainties: list,
})
export type Comparison = z.infer<typeof comparison>
export type Service = { configured: boolean; provider: string; voice: boolean; state: string }
export const reportNames = [
  'Daily AI Summary',
  'Weekly AI Report',
  'Monthly AI Report',
  'Maintenance Recommendations',
  'Environmental Impact Summary',
] as const
export type Brief = {
  title: string
  summary: string
  table: string[][]
  at: string
  model: string
  owner: string
}
export type Guidance = { sections: Record<string, string[]>; model: string; fallback?: boolean }
export const actions = {
  obstruction: 'Document visible obstructions from a safe public viewpoint.',
  water: 'Record visible pooling or overflow from a dry location.',
  damage: 'Report damaged covers, edges or structures to facilities staff.',
  rain: 'Check the latest forecast before scheduling a field inspection.',
  access: 'Keep the public away and request an authorized access assessment.',
  specialist: 'Refer intervention to qualified drainage personnel.',
  photos: 'Request matched before and after photographs from the same safe viewpoint.',
  revisit: 'Schedule a follow-up inspection for recurring issues.',
  records: 'Review the last inspection and outstanding work orders.',
  supervisor: 'Contact the site supervisor if the evidence is incomplete.',
  electrical: 'Escalate suspected electrical hazards to qualified electrical staff.',
  sanitation: 'Refer any suspected sewage release to the sanitation team.',
  inventory: 'Have the supervisor confirm the site-approved equipment and protective equipment.',
  documentation: 'Use a camera and a work-order checklist for remote documentation.',
  signoff: 'Confirm the recorded site and obtain a qualified supervisor’s sign-off.',
  weather: 'Postpone field review during unsafe weather or flooding.',
}
export const precautions =
  'Stay outside drains and confined spaces. Avoid sewage, floodwater, exposed wiring and unstable surfaces. Leave hazardous work to qualified personnel.'
const profiles = {
  plastic: [
    'Record where plastic has accumulated and request an authorized waste collection visit.',
    'Waste collection markers and a collection log for the authorized team.',
  ],
  blockage: [
    'Flag the obstructed inlet for a qualified drainage crew and request a follow-up flow check.',
    'Drainage inspection camera for qualified operators and a site diagram.',
  ],
  water: [
    'Record the extent of pooling from dry ground and schedule a follow-up drainage inspection.',
    'Location map and a dated photo log for comparing standing water.',
  ],
  damage: [
    'Request a structural assessment and ask facilities to restrict access until cleared.',
    'Site barriers for authorized personnel and a structural inspection form.',
  ],
  vegetation: [
    'Mark the affected section on the site map and request an authorized grounds team review.',
    'Vegetation survey sheet and a site map for the grounds team.',
  ],
  overflow: [
    'Escalate active overflow to facilities and review access restrictions and forecast rain.',
    'Remote observation camera and access signage for the response team.',
  ],
  sewage: [
    'Report suspected sewage leakage to the sanitation team immediately. Avoid all contact.',
    'Sanitation incident form and isolation signage for qualified responders.',
  ],
  general: [
    'Check inspection records and request a site assessment from qualified personnel.',
    'Site map and an inspection log.',
  ],
}
export function maintenanceProfile(category = '') {
  const type = /sewage/i.test(category)
    ? 'sewage'
    : /plastic|garbage/i.test(category)
      ? 'plastic'
      : /overflow/i.test(category)
        ? 'overflow'
        : /vegetation/i.test(category)
          ? 'vegetation'
          : /damage/i.test(category)
            ? 'damage'
            : /stagnant|waterlogging/i.test(category)
              ? 'water'
              : /blockage|silt/i.test(category)
                ? 'blockage'
                : 'general'
  const [action, equipment] = profiles[type]
  return {
    action,
    equipment,
    escalation:
      type === 'sewage'
        ? actions.sanitation
        : type === 'damage' || type === 'overflow'
          ? actions.access
          : actions.specialist,
  }
}
