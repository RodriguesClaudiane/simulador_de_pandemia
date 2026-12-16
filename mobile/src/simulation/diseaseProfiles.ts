export interface DiseaseProfile {
  name: string;
  incubationDays: number;
  infectiousDays: number;
  fatalityRisk: number;
  immunityDays: number;
  transmissionPerContact: number;
}
// Illustrative educational parameters, not clinically calibrated estimates.
// transmissionPerContact is calibrated for the engine's contact structure
// (8 grid neighbours + MOBILITY_CONTACTS random contacts per day) so that, with
// no intervention, the epidemic peaks within a 52-week run in every city:
// COVID ~week 16-22, influenza ~week 13-19 (smaller), fictional ~week 10.
export const DISEASE_PROFILES = {
  covid: {name: 'COVID-19 simplificada', incubationDays: 4, infectiousDays: 7, fatalityRisk: .005, immunityDays: 180, transmissionPerContact: .04},
  influenza: {name: 'Influenza simplificada', incubationDays: 2, infectiousDays: 5, fatalityRisk: .0005, immunityDays: 180, transmissionPerContact: .045},
  fictional: {name: 'Doença fictícia', incubationDays: 5, infectiousDays: 10, fatalityRisk: .02, immunityDays: 120, transmissionPerContact: .06},
} satisfies Record<string, DiseaseProfile>;
export type DiseaseId = keyof typeof DISEASE_PROFILES;
