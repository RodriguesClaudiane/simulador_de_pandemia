/** Parâmetros da rota /simulation (todos texto, como na URL). */
export type SimulationParams = {
  missionId: string;
  missionTitle: string;
  cityId: string;
  cityName: string;
  /** Número de habitantes; para a cidade fictícia vem do que o usuário digitou. */
  population: string;
  hypothesis: string;
};
