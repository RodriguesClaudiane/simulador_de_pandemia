import React, { useEffect, useMemo, useRef, useState } from "react";
import { View, Text, ScrollView, StyleSheet, TouchableOpacity, TextInput, StatusBar, useWindowDimensions } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import SettingsPanel from "../components/SettingsPanel";
import SpatialSimulation from "../components/SpatialSimulation";
import SimulationResults from "../components/SimulationResults";
import SimulationCharts from "../components/SimulationCharts";
import { SafeAreaView } from "react-native-safe-area-context";
import SegmentedControl from "../components/ui/SegmentedControl";
import AppButton from "../components/ui/AppButton";
import SliderField from "../components/ui/SliderField";
import type { Theme } from "../theme/theme";
import { useTheme } from "../theme/ThemeProvider";
import Header from "../components/Header";
import type { SimulationParams } from "./routeParams";
import { CITY_POPULATION, MAX_WEEKS, MOBILITY_CONTACTS, isValidPopulation, runScenarioComparison } from "../simulation/simulationEngine";
import type { SimulationResult } from "../simulation/simulationEngine";
import { DISEASE_PROFILES } from "../simulation/diseaseProfiles";
import type { DiseaseId } from "../simulation/diseaseProfiles";

const fmt = (n: number) => n.toLocaleString("pt-BR");

type ScenarioId = "A" | "B";
type MeasureId = "vaccine" | "mask" | "distance" | "lockdown";
/** Parâmetros de um cenário. Cada medida tem adesão e período próprios, como no Simulador-Facepe. */
type ScenarioConfig = {
  vaccine: boolean; mask: boolean; distance: boolean; lockdown: boolean;
  /** Vacinação: cobertura e semana de início (Facepe); eficácia, campanha e proteção contra óbito (avançadas). */
  coverage: number; vaccineStart: number; efficacy: number; campaign: number; deathProtection: number;
  maskAdherence: number; maskStart: number; maskEnd: number; maskEffect: number;
  distanceAdherence: number; distanceStart: number; distanceEnd: number; distanceEffect: number;
  lockAdherence: number; lockStart: number; lockEnd: number; lockEffect: number;
};
type NumericKey = { [K in keyof ScenarioConfig]: ScenarioConfig[K] extends number ? K : never }[keyof ScenarioConfig];
type MeasureMeta = { label: string; hint: string; level: NumericKey; levelLabel: string; start: NumericKey; end?: NumericKey };
const MEASURES: Record<MeasureId, MeasureMeta> = {
  vaccine: { label:"Vacinação", hint:"Imuniza parte da população ao longo da campanha.", level:"coverage", levelLabel:"Cobertura da vacinação", start:"vaccineStart" },
  mask: { label:"Máscaras", hint:"Reduz a chance de transmissão em cada contato.", level:"maskAdherence", levelLabel:"Adesão ao uso de máscaras", start:"maskStart", end:"maskEnd" },
  distance: { label:"Distanciamento", hint:"Reduz os contatos entre as pessoas.", level:"distanceAdherence", levelLabel:"Adesão ao distanciamento", start:"distanceStart", end:"distanceEnd" },
  lockdown: { label:"Lockdown", hint:"Reduz fortemente os contatos entre as pessoas.", level:"lockAdherence", levelLabel:"Adesão ao lockdown", start:"lockStart", end:"lockEnd" },
};
const MEASURE_IDS = Object.keys(MEASURES) as MeasureId[];
const DEFAULT_WEEKS = MAX_WEEKS;
// Coeficientes do Simulador-Facepe: vacina com 75% de eficácia em campanha de 4 semanas;
// máscara 18% < distanciamento 30% < lockdown 60%.
const DEFAULT_CONFIG: ScenarioConfig = {
  vaccine:false, mask:false, distance:false, lockdown:false,
  coverage:60, vaccineStart:1, efficacy:75, campaign:4, deathProtection:90,
  maskAdherence:80, maskStart:1, maskEnd:DEFAULT_WEEKS, maskEffect:18,
  distanceAdherence:80, distanceStart:1, distanceEnd:DEFAULT_WEEKS, distanceEffect:30,
  lockAdherence:80, lockStart:1, lockEnd:DEFAULT_WEEKS, lockEffect:60,
};
/** Mesmos parâmetros, nenhuma medida ativa. */
const NONE = (c: ScenarioConfig): ScenarioConfig => ({ ...c, vaccine:false, mask:false, distance:false, lockdown:false });
/** Configuração inicial de cada missão, com os padrões do Simulador-Facepe. */
function initialConfigs(missionId: string): Record<ScenarioId, ScenarioConfig> {
  const A = { ...DEFAULT_CONFIG };
  switch (missionId) {
    case "vacina": return { A, B: { ...DEFAULT_CONFIG, vaccine:true, coverage:60, vaccineStart:1 } };
    // Mesma adesão (80%) nas duas medidas, para a comparação ser justa.
    case "mascara": return { A, B: { ...DEFAULT_CONFIG, mask:true, distance:true } };
    // No Facepe o cenário 2 começa vazio, o que deixa A e B idênticos; aqui todas as medidas começam ativas.
    case "sem-intervencao": return { A, B: { ...DEFAULT_CONFIG, vaccine:true, mask:true, distance:true, lockdown:true } };
    default: return { A, B: { ...DEFAULT_CONFIG, vaccine:true, coverage:50, vaccineStart:4, mask:true, maskAdherence:50 } };
  }
}
/** Parâmetros do modelo (aba Avançadas): chave, rótulo, mínimo, máximo, passo e unidade. */
type Range = [key: NumericKey, label: string, min: number, max: number, step: number, unit: string];
const ADVANCED: Record<MeasureId, Range[]> = {
  vaccine: [["efficacy","Eficácia contra infecção",0,100,5,"%"],["deathProtection","Proteção contra óbito",0,100,5,"%"],["campaign","Duração da campanha",1,12,1," sem."]],
  mask: [["maskEffect","Eficácia das máscaras",0,100,1,"%"]],
  distance: [["distanceEffect","Redução de contatos por distanciamento",0,100,1,"%"]],
  lockdown: [["lockEffect","Redução de contatos por lockdown",0,100,1,"%"]],
};
/** Só os parâmetros das medidas ativas contam para dizer se dois cenários são iguais. */
const activeParams = (c: ScenarioConfig) => MEASURE_IDS.map(id => {
  const m = MEASURES[id];
  return c[id] && [m.level, m.start, m.end, ...ADVANCED[id].map(([k]) => k)].map(k => k && c[k]);
});
const sameConfig = (a: ScenarioConfig, b: ScenarioConfig) => JSON.stringify(activeParams(a)) === JSON.stringify(activeParams(b));
function describe(c: ScenarioConfig) {
  const others = MEASURE_IDS.filter(id => id !== "vaccine" && c[id]);
  const levels = new Set(others.map(id => c[MEASURES[id].level]));
  const adherence = (n: number) => n < 100 ? ` (adesão ${n}%)` : "";
  const shared = levels.size === 1 ? [...levels][0] : undefined;
  const parts = [
    ...(c.vaccine ? [`Vacina ${c.coverage}%`] : []),
    ...others.map(id => MEASURES[id].label + (shared === undefined ? adherence(c[MEASURES[id].level]) : "")),
  ];
  if (!parts.length) return "Sem medidas";
  return parts.join(" + ") + (shared !== undefined ? adherence(shared) : "");
}
const weeksLabel = (n: number) => `${n} ${n === 1 ? "semana" : "semanas"}`;
/** Todos os parâmetros de uma medida ativa, por extenso. */
function measureDetails(c: ScenarioConfig, id: MeasureId) {
  const m = MEASURES[id];
  if (!m.end) return `Cobertura de ${c.coverage}% · campanha de ${weeksLabel(c.campaign)} a partir da semana ${c.vaccineStart} · eficácia de ${c.efficacy}% · proteção contra óbito de ${c.deathProtection}%`;
  const effect = c[ADVANCED[id][0][0]];
  const period = c[m.start] === c[m.end] ? `só na semana ${c[m.start]}` : `semanas ${c[m.start]} a ${c[m.end]}`;
  return `Adesão de ${c[m.level]}% · ${period} · ${id === "mask" ? "eficácia" : "redução de contatos"} de ${effect}%`;
}
/** Ajusta os períodos quando a duração muda; um fim que ia até a última semana continua indo. */
function fitWeeks(c: ScenarioConfig, oldWeeks: number, weeks: number): ScenarioConfig {
  const next = { ...c };
  for (const id of MEASURE_IDS) {
    const { start, end } = MEASURES[id];
    next[start] = Math.min(c[start], weeks);
    if (end) next[end] = Math.max(next[start], c[end] >= oldWeeks ? weeks : Math.min(c[end], weeks));
  }
  return next;
}

export default function SimulationScreen() {
  const { theme, resolvedMode } = useTheme();
  const { colors } = theme;
  const styles = useMemo(() => createStyles(theme), [theme]);
  const params = useLocalSearchParams<SimulationParams>();
  const text = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
  const [missionTitle, cityName, cityId, missionId, hypothesis, populationText] = [params.missionTitle, params.cityName, params.cityId, params.missionId, params.hypothesis, params.population].map(text);
  const [tab,setTab]=useState<"simulation"|"charts"|"results">("simulation");
  const [settingsOpen,setSettingsOpen]=useState(false);
  const [disease, setDisease] = useState<DiseaseId>("covid");
  const [seedText,setSeedText]=useState("");
  const [weeks, setWeeks] = useState(DEFAULT_WEEKS);
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState(0);
  const [result, setResult] = useState<SimulationResult | null>(null);
  const [error, setError] = useState("");
  const { height: windowHeight } = useWindowDimensions();
  const [viewportHeight, setViewportHeight] = useState(0);
  // Altura para o quadro principal das abas Simulação e Gráficos, descontadas as margens.
  const fitHeight = viewportHeight - 2 * theme.spacing.sm;
  // Sem resultado (antes de rodar ou após mudar um parâmetro) as abas somem e só há a simulação.
  const activeTab = result ? tab : "simulation";
  // Em telas baixas, a linha da cidade sai do topo para o quadro das grades caber.
  const compact = !!result && windowHeight < 780;
  const busy = useRef(false);
  const cancelled = useRef(false);
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; cancelled.current = true; }; }, []);
  // Cidades reais usam a população oficial; a fictícia usa o número digitado na tela de missões.
  const population = Object.prototype.hasOwnProperty.call(CITY_POPULATION, cityId)
    ? CITY_POPULATION[cityId as keyof typeof CITY_POPULATION]
    : Number(populationText);
  const validCity = isValidPopulation(population);
  const vaccination = missionId === "vacina";
  const masks = missionId === "mascara";
  const noAction = missionId === "sem-intervencao";
  const custom = missionId === "livre";
  // Missão 03: medidas configuráveis só no cenário B (A fica sem proteção, como no original).
  // Missão 04: os dois cenários são montados pelo usuário.
  const free = custom || noAction;
  const [transmission, setTransmission] = useState(100);
  const [configs,setConfigs]=useState<Record<ScenarioId,ScenarioConfig>>(() => initialConfigs(missionId));
  const [editing,setEditing]=useState<ScenarioId>(custom ? "A" : "B");
  const editId: ScenarioId = custom ? editing : "B";
  const cfg = configs[editId];
  const update = <K extends keyof ScenarioConfig>(key: K, value: ScenarioConfig[K]) => {
    setConfigs(c => {
      const next = { ...c[editId], [key]: value };
      // A semana de término nunca fica antes da de início.
      for (const id of MEASURE_IDS) {
        const { start, end } = MEASURES[id];
        if (key === start && end && next[end] < next[start]) next[end] = weeks;
      }
      return { ...c, [editId]: next };
    });
    setResult(null);
  };
  const changeWeeks = (n: number) => {
    setConfigs(c => ({ A: fitWeeks(c.A, weeks, n), B: fitWeeks(c.B, weeks, n) }));
    setWeeks(n); setResult(null);
  };
  // Configuração efetiva de cada cenário conforme a missão.
  const scenarios: Record<ScenarioId,ScenarioConfig> = vaccination ? { A: NONE(configs.B), B: { ...NONE(configs.B), vaccine:true } }
    : masks ? { A: { ...NONE(configs.B), mask:true }, B: { ...NONE(configs.B), distance:true } }
    : noAction ? { A: NONE(configs.B), B: configs.B }
    : configs;
  const hasMeasures = (c: ScenarioConfig) => MEASURE_IDS.some(id => c[id]);
  const iv = (enabled: boolean, adherence: number, start: number, end: number, efficacy: number) =>
    ({ enabled, intensity: adherence/100, efficacy: efficacy/100, start: Math.min(start,weeks), end: Math.min(Math.max(start,end),weeks) });
  const optionsFor = (c: ScenarioConfig) => ({
    contagionFactor: transmission/100,
    vaccination: { enabled: c.vaccine, percentage: c.coverage/100, week: Math.min(c.vaccineStart,weeks), efficacy:c.efficacy/100, campaignWeeks:c.campaign, deathProtection:c.deathProtection/100 },
    masks: iv(c.mask,c.maskAdherence,c.maskStart,c.maskEnd,c.maskEffect),
    distancing: iv(c.distance,c.distanceAdherence,c.distanceStart,c.distanceEnd,c.distanceEffect),
    lockdown: iv(c.lockdown,c.lockAdherence,c.lockStart,c.lockEnd,c.lockEffect),
  });
  async function start() {
    if (busy.current || !validCity) return;
    busy.current = true; cancelled.current = false;
    setSettingsOpen(false); setTab("simulation"); setRunning(true); setProgress(0); setResult(null); setError("");
    try {
      await new Promise<void>(resolve => setTimeout(resolve, 0));
      const seedInput=seedText.trim();
      if(seedInput!==""&&(!/^\d+$/.test(seedInput)||Number(seedInput)>4294967295)) throw new Error("Semente inválida (0 a 4294967295) — deixe vazio para sortear.");
      if(noAction && !hasMeasures(configs.B)) throw new Error("Ative ao menos uma medida para o cenário B em ⚙ Configurar cenários. Sem medidas, A e B ficam idênticos.");
      if(custom && sameConfig(configs.A,configs.B)) throw new Error("Os cenários A e B estão iguais. Mude alguma medida ou parâmetro de um deles em ⚙ Configurar cenários.");
      const base = { population, weeks, disease, seed:seedInput===""?undefined:Number(seedInput), shouldCancel: () => cancelled.current, onProgress: (n:number,t:number) => { if (mounted.current) setProgress(n/t); } };
      const data = await runScenarioComparison({ ...base, ...optionsFor(scenarios.A) }, { ...base, ...optionsFor(scenarios.B) });
      if (mounted.current && !cancelled.current) setResult(data);
    } catch (e) {
      if (mounted.current) setError(cancelled.current ? "Simulação cancelada." : e instanceof Error ? e.message : String(e));
    } finally { busy.current = false; if (mounted.current) setRunning(false); }
  }
  const slider = (label:string, value:number, min:number, max:number, onChange:(n:number)=>void, unit="", step=1) =>
    <SliderField label={label} value={value} min={min} max={max} step={step} unit={unit} disabled={running} onChange={onChange}/>;
  const field = <K extends NumericKey>(label:string, key:K, min:number, max:number, unit="", step=1) => slider(label, cfg[key], min, max, n=>update(key,n), unit, step);
  /** Uma medida: liga/desliga (quando configurável) e, se ativa, os parâmetros do Simulador-Facepe. */
  function measure(id:MeasureId, title?:string, toggle=true){
    const m = MEASURES[id];
    const on = !toggle || cfg[id];
    return <View key={id} style={styles.measure}>
      {toggle
        ? <TouchableOpacity disabled={running} accessibilityRole="switch" accessibilityState={{checked:on,disabled:running}} style={[styles.choice,on&&styles.selected]} onPress={()=>update(id,!cfg[id])}><Text style={styles.buttonText}>{on?"✓ ":"○ "}{title ?? m.label}</Text></TouchableOpacity>
        : <Text style={styles.scenarioTitle}>{title ?? m.label}</Text>}
      <Text style={styles.description}>{m.hint}</Text>
      {on && <>
        {field(m.levelLabel, m.level, 5, 100, "%", 5)}
        {field("Semana de início", m.start, 1, weeks)}
        {m.end ? field("Semana de término", m.end, cfg[m.start], weeks) : <Text style={styles.description}>Campanha de {cfg.campaign} {cfg.campaign===1?"semana":"semanas"} a partir da semana {cfg.vaccineStart}.</Text>}
      </>}
    </View>;
  }
  const labelA = masks || custom ? describe(scenarios.A) : "Sem intervenção";
  const labelB = describe(scenarios.B);
  const scenarioPicker = custom && <View style={{marginBottom:12}}><Text style={styles.cardLabel}>CONFIGURANDO</Text><SegmentedControl options={[{label:"Cenário A",value:"A"},{label:"Cenário B",value:"B"}]} value={editing} onChange={setEditing}/></View>;
  const paramRow = (label: string, value: string) => <View style={styles.paramRow}><Text style={[styles.description,styles.paramLabel]}>{label}</Text><Text style={styles.paramValue}>{value}</Text></View>;
  const scenarioSummary = (id: ScenarioId) => {
    const active = MEASURE_IDS.filter(m => scenarios[id][m]);
    return <View style={styles.scenarioSummary}>
      <Text style={styles.cardLabel}>CENÁRIO {id}</Text>
      {active.length ? active.map(m => <View key={m}><Text style={styles.paramValue}>{MEASURES[m].label}</Text><Text style={styles.description}>{measureDetails(scenarios[id],m)}</Text></View>)
        : <Text style={styles.description}>Sem medidas de proteção</Text>}
    </View>;
  };
  const cityLine = <Text style={styles.description}>{cityName} · {validCity ? `${fmt(population)} hab.` : "População inválida"} · {weeksLabel(weeks)}</Text>;
  // Quadro mostrado antes e durante a execução: tudo o que será simulado.
  const experimentCard = <View style={styles.card}>
    <Text style={styles.scenarioTitle}>Experimento {running ? "em andamento" : "pronto para executar"}</Text>
    {!running && <View style={styles.settingsCallout}><Text style={styles.description}>Confira os valores abaixo. Quer testar outra doença, duração ou medida?</Text><AppButton variant="secondary" label="⚙ Configurar cenários" onPress={()=>setSettingsOpen(true)}/></View>}
    {paramRow("Cidade", cityName)}
    {paramRow("População", validCity ? `${fmt(population)} hab.` : "inválida")}
    {paramRow("Doença", DISEASE_PROFILES[disease].name)}
    {paramRow("Velocidade de contágio", `${transmission}%`)}
    {paramRow("Duração", weeksLabel(weeks))}
    {paramRow("Semente aleatória", seedText.trim() || "sorteada")}
    {scenarioSummary("A")}
    {scenarioSummary("B")}
      </View>;
  // Medidas cujos parâmetros de modelo (aba Avançadas) se aplicam ao cenário em edição.
  const modelMeasures: MeasureId[] = vaccination ? ["vaccine"] : masks ? ["mask","distance"] : MEASURE_IDS.filter(id=>cfg[id]);
  return <View style={styles.container}>
    <StatusBar barStyle={resolvedMode === "dark" ? "light-content" : "dark-content"} />
    <Header subtitle="LABORATÓRIO VIRTUAL" />
    <View style={styles.top}>
      <View style={styles.stat}><TouchableOpacity accessibilityRole="button" disabled={running} onPress={()=>router.canGoBack() ? router.back() : router.replace("/")}><Text style={styles.link}>‹ Missões</Text></TouchableOpacity><TouchableOpacity accessibilityRole="button" accessibilityState={{expanded:settingsOpen,disabled:running}} disabled={running} onPress={()=>setSettingsOpen(v=>!v)} hitSlop={7} style={[styles.settingsButton,running&&styles.settingsDisabled]}><Text style={styles.settingsText}>⚙ Configurar cenários</Text></TouchableOpacity></View>
      <Text style={styles.title}>{missionTitle}</Text>
      {!compact && cityLine}
      {result && <SegmentedControl options={[{label:"Simulação",value:"simulation"},{label:"Gráficos",value:"charts"},{label:"Resultados",value:"results"}]} value={tab} onChange={setTab}/>}
    </View>
    <ScrollView key={activeTab} style={{flex:1}} onLayout={e=>setViewportHeight(e.nativeEvent.layout.height)} contentContainerStyle={[styles.content,result&&activeTab!=="results"&&styles.contentTight]} keyboardShouldPersistTaps="handled">

      {activeTab === "simulation" && <>
        {/* Com resultado, as grades vêm primeiro para caberem na tela sem rolar. */}
        {result ? <View style={styles.spatial}><SpatialSimulation result={result} labelA={labelA} labelB={labelB} availableHeight={fitHeight}/></View> : null}
        <View style={styles.card}><Text style={styles.cardLabel}>HIPÓTESE CIENTÍFICA</Text><Text style={styles.description}>{hypothesis}</Text>{compact && cityLine}</View>
        {!result && experimentCard}
      </>}
      {result && activeTab === "charts" && <SimulationCharts result={result} labelA={labelA} labelB={labelB} availableHeight={fitHeight}/>}
      {result && activeTab === "results" && <SimulationResults result={result} labelA={labelA} labelB={labelB}/>}
    </ScrollView>
    <SettingsPanel visible={settingsOpen} onClose={()=>setSettingsOpen(false)} basic={<>
    <View style={styles.card}><Text style={styles.cardLabel}>SEU EXPERIMENTO</Text>
      <Text style={styles.title}>{missionTitle}</Text>
      <Text style={styles.description}>{cityName} · {validCity ? `${fmt(population)} hab.` : "população inválida"}</Text>
      <Text style={styles.description}>A — {labelA}</Text>
      <Text style={styles.description}>B — {labelB}</Text>
    </View>
    <View style={styles.card}><Text style={styles.cardLabel}>PARÂMETROS DA DOENÇA</Text>
      {(Object.keys(DISEASE_PROFILES) as DiseaseId[]).map(id => <TouchableOpacity key={id} disabled={running} onPress={() => {setDisease(id);setResult(null);}} accessibilityRole="button" accessibilityState={{selected:disease===id,disabled:running}} style={[styles.choice,disease===id && styles.selected]}><Text style={styles.buttonText}>{DISEASE_PROFILES[id].name}</Text></TouchableOpacity>)}
      <View style={{marginTop:12}}>{slider("Velocidade de contágio (relativa à doença)", transmission, 25, 200, n=>{setTransmission(n);setResult(null);}, "%", 5)}</View>
      <Text style={styles.description}>Vale para os dois cenários. Cada doente encontra por dia 8 vizinhos e {MOBILITY_CONTACTS} pessoas aleatórias da cidade; chance de transmissão por encontro: {(DISEASE_PROFILES[disease].transmissionPerContact * transmission).toLocaleString("pt-BR", {maximumFractionDigits:2})}%. Parâmetros educacionais ilustrativos, não calibrados.</Text>
    </View>
    <View style={styles.card}><Text style={styles.cardLabel}>DURAÇÃO DA SIMULAÇÃO</Text>
      {slider("Semanas (até 1 ano)", weeks, 1, MAX_WEEKS, changeWeeks)}
    </View>
    <View style={styles.card}><Text style={styles.cardLabel}>MEDIDAS DE PROTEÇÃO</Text>
      {scenarioPicker}
      {vaccination && <><Text style={styles.description}>O cenário A fica sem proteção; o B recebe a vacinação.</Text>{measure("vaccine","Cenário B · Vacinação",false)}</>}
      {masks && <><Text style={styles.description}>Cada cenário usa uma única medida, para comparar qual evita mais mortes.</Text>{measure("mask","Cenário A · Máscaras",false)}{measure("distance","Cenário B · Distanciamento",false)}</>}
      {noAction && <Text style={styles.description}>O cenário A fica sem nenhuma medida. Escolha as medidas do cenário B.</Text>}
      {custom && <Text style={styles.description}>Escolha as medidas do cenário {editing}.</Text>}
      {free && MEASURE_IDS.map(id => measure(id))}
    </View>
    </>} advanced={<>
    <View style={styles.card}><Text style={styles.cardLabel}>EFICÁCIA DAS MEDIDAS</Text>
      {scenarioPicker}
      {modelMeasures.length ? modelMeasures.map(id => <View key={id} style={styles.measure}><Text style={styles.scenarioTitle}>{MEASURES[id].label}</Text>{ADVANCED[id].map(([key,label,min,max,step,unit]) => <View key={key}>{field(label,key,min,max,unit,step)}</View>)}</View>)
        : <Text style={styles.description}>Ative uma medida em Básicas para ajustar a eficácia dela.</Text>}
      <Text style={styles.description}>Padrões do simulador original: vacina com 75% de eficácia em campanha de 4 semanas; máscara 18%, distanciamento 30%, lockdown 60%. Com eficácias iguais, máscara e distanciamento produzem o mesmo resultado. Proteção vacinal: 365 dias. Valores ilustrativos. Imunes na contagem representam recuperação, não cobertura vacinal.</Text>
    </View>
    <View style={styles.card}><Text style={styles.cardLabel}>REPRODUTIBILIDADE</Text>
      <Text style={styles.description}>Semente aleatória: vazio sorteia uma nova a cada execução. Para repetir um resultado, digite a semente mostrada em Resultados.</Text>
      <TextInput editable={!running} keyboardType="numeric" value={seedText} onChangeText={v=>{setSeedText(v);setResult(null);}} accessibilityLabel="Semente aleatória" placeholder="Vazio = sorteada a cada execução" placeholderTextColor={colors.muted} style={styles.seedInput}/>
    </View>
    </>}/>
    <SafeAreaView edges={["bottom"]} style={styles.bottom}>
      {!!error && <Text accessibilityRole="alert" style={{color:colors.danger}}>{error}</Text>}
      {running ? <><Text style={styles.description}>{Math.round(progress*100)}% concluído</Text><View style={styles.track}><View style={[styles.fill,{width:`${Math.round(progress*100)}%` as `${number}%`}]}/></View><AppButton label="Cancelar" variant="secondary" onPress={()=>{cancelled.current=true;}}/></> : <AppButton label={result?"Executar novamente":"Executar simulação local"} disabled={!validCity} onPress={start}/>}
    </SafeAreaView>
  </View>;
}
function createStyles(theme: Theme) {
  const { colors, spacing, typography, radius, layout } = theme;
  return StyleSheet.create({
  top:{paddingHorizontal:spacing.md,paddingVertical:spacing.xs,gap:spacing.xs,borderBottomWidth:1,borderBottomColor:colors.border},bottom:{padding:spacing.md,gap:spacing.xs,borderTopWidth:1,borderTopColor:colors.border,backgroundColor:colors.surface},link:{color:colors.accent,fontWeight:"600",minHeight:48,textAlignVertical:"center"},container:{flex:1,backgroundColor:colors.background},content:{padding:spacing.md,paddingBottom:spacing.lg},label:{color:colors.accent,fontSize:11,fontWeight:"700",marginBottom:12},title:{color:colors.text,...typography.section,fontSize:16,lineHeight:22},card:{backgroundColor:colors.surface,borderColor:colors.border,borderWidth:1,borderRadius:10,padding:18,marginBottom:12},cardLabel:{color:colors.muted,fontSize:11,marginBottom:8},cardValue:{color:colors.text,fontSize:18,fontWeight:"600"},description:{color:colors.muted,fontSize:14,lineHeight:22},scenarioTitle:{color:colors.accent,fontSize:14,fontWeight:"700",marginBottom:12},button:{backgroundColor:colors.primary,padding:17,borderRadius:10,alignItems:"center",marginVertical:12},buttonText:{color:colors.text,fontWeight:"700"},choices:{flexDirection:"row",flexWrap:"wrap",gap:8,marginBottom:12},settingsButton:{minHeight:34,justifyContent:"center",paddingHorizontal:12,borderRadius:radius.md,borderWidth:1.5,borderColor:colors.accent,backgroundColor:colors.selectedSurface},settingsText:{color:colors.accent,fontSize:13,fontWeight:"700"},settingsDisabled:{opacity:0.4},settingsCallout:{gap:8,marginBottom:12},spatial:{marginBottom:12},contentTight:{paddingTop:spacing.sm},measure:{gap:4,marginBottom:12},paramRow:{flexDirection:"row",justifyContent:"space-between",gap:12,paddingVertical:2},paramLabel:{flexShrink:1},paramValue:{color:colors.text,fontSize:14,lineHeight:22,fontWeight:"600",flexShrink:1},scenarioSummary:{borderTopWidth:1,borderTopColor:colors.border,marginTop:12,paddingTop:12,gap:4},choice:{backgroundColor:colors.control,borderWidth:1,borderColor:colors.controlBorder,minHeight:layout.minTouchTarget,justifyContent:"center",padding:12,borderRadius:8,marginTop:6},selected:{backgroundColor:colors.selectedSurface,borderColor:colors.accent},stat:{flexDirection:"row",justifyContent:"space-between",alignItems:"center",paddingVertical:0},track:{height:8,backgroundColor:colors.border,borderRadius:4,overflow:"hidden",marginVertical:10},fill:{height:8,backgroundColor:colors.accent},seedInput:{color:colors.text,backgroundColor:colors.control,padding:12,borderRadius:radius.md,borderWidth:1,borderColor:colors.controlBorder,minHeight:layout.minTouchTarget}
});
}
