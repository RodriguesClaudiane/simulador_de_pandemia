import React, { useEffect, useMemo, useRef, useState } from "react";
import { View, Text, ScrollView, StyleSheet, TouchableOpacity, TextInput, StatusBar } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import SettingsPanel from "../components/SettingsPanel";
import SpatialSimulation from "../components/SpatialSimulation";
import SimulationResults from "../components/SimulationResults";
import SimulationCharts from "../components/SimulationCharts";
import { SafeAreaView } from "react-native-safe-area-context";
import SegmentedControl from "../components/ui/SegmentedControl";
import AppButton from "../components/ui/AppButton";
import type { Theme } from "../theme/theme";
import { useTheme } from "../theme/ThemeProvider";
import Header from "../components/Header";
import type { SimulationParams } from "./routeParams";
import { CITY_POPULATION, MOBILITY_CONTACTS, isValidPopulation, runScenarioComparison } from "../simulation/simulationEngine";
import type { SimulationResult } from "../simulation/simulationEngine";
import { DISEASE_PROFILES } from "../simulation/diseaseProfiles";
import type { DiseaseId } from "../simulation/diseaseProfiles";

const fmt = (n: number) => n.toLocaleString("pt-BR");

type ScenarioId = "A" | "B";
type ScenarioConfig = {
  vaccine: boolean; mask: boolean; distance: boolean; lockdown: boolean;
  /** Transmissão relativa ao perfil da doença, em %. */
  transmission: number;
  coverage: number; efficacy: number; campaign: number; deathProtection: number;
  intensity: number; maskEffect: number; distanceEffect: number; lockEffect: number;
  startWeek: number; endWeek: number;
};
type NumericKey = { [K in keyof ScenarioConfig]: ScenarioConfig[K] extends number ? K : never }[keyof ScenarioConfig];
// Coeficientes do simulador original: máscara 18% < distanciamento 30% < lockdown 60%.
const DEFAULT_CONFIG: ScenarioConfig = {
  vaccine:false, mask:false, distance:false, lockdown:false, transmission:100,
  coverage:60, efficacy:75, campaign:4, deathProtection:90,
  intensity:100, maskEffect:18, distanceEffect:30, lockEffect:60, startWeek:1, endWeek:52,
};
/** Mesmos parâmetros, nenhuma medida ativa. */
const NONE = (c: ScenarioConfig): ScenarioConfig => ({ ...c, vaccine:false, mask:false, distance:false, lockdown:false });
const sameConfig = (a: ScenarioConfig, b: ScenarioConfig) => {
  const active = (c: ScenarioConfig) => [c.transmission, c.vaccine && [c.coverage,c.efficacy,c.campaign,c.deathProtection,c.startWeek],
    (c.mask||c.distance||c.lockdown) && [c.intensity,c.startWeek,c.endWeek], c.mask && c.maskEffect, c.distance && c.distanceEffect, c.lockdown && c.lockEffect];
  return JSON.stringify(active(a)) === JSON.stringify(active(b));
};
function describe(c: ScenarioConfig) {
  const parts = [c.vaccine && `Vacina ${c.coverage}%`, c.mask && "Máscara", c.distance && "Distanciamento", c.lockdown && "Lockdown"].filter(Boolean) as string[];
  let text = parts.length ? parts.join(" + ") : "Sem medidas";
  if ((c.mask || c.distance || c.lockdown) && c.intensity < 100) text += ` (adesão ${c.intensity}%)`;
  if (c.transmission !== 100) text += ` · transmissão ${c.transmission}%`;
  return text;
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
  const [weeks, setWeeks] = useState(52);
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState(0);
  const [result, setResult] = useState<SimulationResult | null>(null);
  const [error, setError] = useState("");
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
  const [configs,setConfigs]=useState<Record<ScenarioId,ScenarioConfig>>(() => ({
    A: { ...DEFAULT_CONFIG },
    B: { ...DEFAULT_CONFIG, vaccine:noAction, mask:noAction, distance:noAction, lockdown:noAction, startWeek: vaccination ? 4 : 1 },
  }));
  const [editing,setEditing]=useState<ScenarioId>(custom ? "A" : "B");
  const editId: ScenarioId = custom ? editing : "B";
  const cfg = configs[editId];
  const update = <K extends keyof ScenarioConfig>(key: K, value: ScenarioConfig[K]) => {
    setConfigs(c => {
      const next = { ...c[editId], [key]: value };
      // A semana final nunca fica antes da inicial.
      if (key === "startWeek" && next.endWeek < next.startWeek) next.endWeek = weeks;
      return { ...c, [editId]: next };
    });
    setResult(null);
  };
  // Configuração efetiva de cada cenário conforme a missão.
  const scenarios: Record<ScenarioId,ScenarioConfig> = vaccination ? { A: NONE(configs.B), B: { ...NONE(configs.B), vaccine:true } }
    : masks ? { A: { ...NONE(configs.B), mask:true }, B: { ...NONE(configs.B), distance:true } }
    : noAction ? { A: NONE(configs.B), B: configs.B }
    : configs;
  const hasMeasures = (c: ScenarioConfig) => c.vaccine || c.mask || c.distance || c.lockdown;
  const iv = (c: ScenarioConfig, enabled: boolean, efficacy: number) => ({ enabled, intensity: c.intensity/100, efficacy:efficacy/100, start: Math.min(c.startWeek,weeks), end: Math.min(Math.max(c.startWeek,c.endWeek),weeks) });
  const optionsFor = (c: ScenarioConfig) => ({
    contagionFactor: c.transmission/100,
    vaccination: { enabled: c.vaccine, percentage: c.coverage/100, week: Math.min(c.startWeek,weeks), efficacy:c.efficacy/100, campaignWeeks:c.campaign, deathProtection:c.deathProtection/100 },
    masks: iv(c,c.mask,c.maskEffect), distancing: iv(c,c.distance,c.distanceEffect), lockdown: iv(c,c.lockdown,c.lockEffect),
  });
  async function start() {
    if (busy.current || !validCity) return;
    busy.current = true; cancelled.current = false;
    setSettingsOpen(false); setTab("simulation"); setRunning(true); setProgress(0); setResult(null); setError("");
    try {
      await new Promise<void>(resolve => setTimeout(resolve, 0));
      const seedInput=seedText.trim();
      if(seedInput!==""&&(!/^\d+$/.test(seedInput)||Number(seedInput)>4294967295)) throw new Error("Semente inválida (0 a 4294967295) — deixe vazio para sortear.");
      if(noAction && !hasMeasures(configs.B)) throw new Error("Ative ao menos uma medida para o cenário B em ⚙ Configurações. Sem medidas, A e B ficam idênticos.");
      if(custom && sameConfig(configs.A,configs.B)) throw new Error("Os cenários A e B estão iguais. Mude alguma medida ou parâmetro de um deles em ⚙ Configurações.");
      const base = { population, weeks, disease, seed:seedInput===""?undefined:Number(seedInput), shouldCancel: () => cancelled.current, onProgress: (n:number,t:number) => { if (mounted.current) setProgress(n/t); } };
      const data = await runScenarioComparison({ ...base, ...optionsFor(scenarios.A) }, { ...base, ...optionsFor(scenarios.B) });
      if (mounted.current && !cancelled.current) setResult(data);
    } catch (e) {
      if (mounted.current) setError(cancelled.current ? "Simulação cancelada." : e instanceof Error ? e.message : String(e));
    } finally { busy.current = false; if (mounted.current) setRunning(false); }
  }
  function choices<K extends NumericKey>(label:string,key:K,values:number[]){const value=cfg[key];return <View><Text style={styles.description}>{label}: {value}</Text><View style={[styles.choices,{flexWrap:"wrap"}]}>{values.map(n=><TouchableOpacity key={n} disabled={running} onPress={()=>update(key,n)} accessibilityRole="button" accessibilityState={{selected:n===value,disabled:running}} style={[styles.choice,n===value&&styles.selected]}><Text style={styles.buttonText}>{n}</Text></TouchableOpacity>)}</View></View>;}
  const labelA = masks ? "Máscaras" : custom ? describe(configs.A) : "Sem intervenção";
  const labelB = masks ? "Distanciamento" : custom ? describe(configs.B) : noAction ? "Com medidas de proteção" : "Com vacinação";
  const scenarioPicker = custom && <View style={{marginBottom:12}}><Text style={styles.cardLabel}>CONFIGURANDO</Text><SegmentedControl options={[{label:"Cenário A",value:"A"},{label:"Cenário B",value:"B"}]} value={editing} onChange={setEditing}/></View>;
  const showVaccine = vaccination || (free && cfg.vaccine);
  const showMeasures = masks || (free && (cfg.mask || cfg.distance || cfg.lockdown));
  return <View style={styles.container}>
    <StatusBar barStyle={resolvedMode === "dark" ? "light-content" : "dark-content"} />
    <Header subtitle="LABORATÓRIO VIRTUAL" />
    <View style={styles.top}>
      <View style={styles.stat}><TouchableOpacity accessibilityRole="button" disabled={running} onPress={()=>router.canGoBack() ? router.back() : router.replace("/")}><Text style={styles.link}>‹ Missões</Text></TouchableOpacity><TouchableOpacity accessibilityRole="button" accessibilityState={{expanded:settingsOpen,disabled:running}} disabled={running} onPress={()=>setSettingsOpen(v=>!v)}><Text style={styles.link}>{"⚙ Configurações"}</Text></TouchableOpacity></View>
      <Text style={styles.title}>{missionTitle}</Text>
      <Text style={styles.description}>{cityName} · {validCity ? `${fmt(population)} hab.` : "População inválida"} · {weeks} semanas</Text>
      {<SegmentedControl options={[{label:"Simulação",value:"simulation"},{label:"Gráficos",value:"charts"},{label:"Resultados",value:"results"}]} value={tab} onChange={setTab}/>}
    </View>
    <ScrollView key={tab} style={{flex:1}} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">

      {tab === "simulation" && <>
        <View style={styles.card}><Text style={styles.cardLabel}>HIPÓTESE CIENTÍFICA</Text><Text style={styles.description}>{hypothesis}</Text></View>
        {result ? <SpatialSimulation result={result} labelA={labelA} labelB={labelB}/> : <View style={styles.card}><Text style={styles.scenarioTitle}>Experimento {running?"em andamento":"pronto para configurar"}</Text><Text style={styles.description}>A — {labelA}</Text><Text style={styles.description}>B — {labelB}</Text><Text style={styles.description}>Execute a simulação para visualizar a propagação espacial.</Text></View>}
      </>}
      {tab === "charts" && (result ? <SimulationCharts result={result} labelA={labelA} labelB={labelB}/> : <View style={styles.card}><Text style={styles.description}>Execute a simulação para visualizar os gráficos.</Text></View>)}
      {tab === "results" && (result ? <SimulationResults result={result} labelA={labelA} labelB={labelB}/> : <View style={styles.card}><Text style={styles.description}>Execute a simulação para visualizar os resultados.</Text></View>)}
    </ScrollView>
    <SettingsPanel visible={settingsOpen} onClose={()=>setSettingsOpen(false)} basic={<>
    <View style={styles.card}><Text style={styles.cardLabel}>PERFIL EPIDEMIOLÓGICO</Text>{(Object.keys(DISEASE_PROFILES) as DiseaseId[]).map(id => <TouchableOpacity key={id} disabled={running} onPress={() => {setDisease(id);setResult(null);}} accessibilityRole="button" accessibilityState={{selected:disease===id,disabled:running}} style={[styles.choice,disease===id && styles.selected]}><Text style={styles.buttonText}>{DISEASE_PROFILES[id].name}</Text></TouchableOpacity>)}<Text style={styles.description}>Parâmetros educacionais ilustrativos, não calibrados.</Text></View>
    <View style={styles.card}><Text style={styles.cardLabel}>DURAÇÃO (SEMANAS)</Text><View style={styles.choices}>{[2,10,26,52].map(n => <TouchableOpacity key={n} disabled={running} onPress={() => {setWeeks(n);setConfigs(c=>({A:{...c.A,startWeek:Math.min(c.A.startWeek,n),endWeek:n},B:{...c.B,startWeek:Math.min(c.B.startWeek,n),endWeek:n}}));setResult(null);}} accessibilityRole="button" accessibilityState={{selected:weeks===n,disabled:running}} style={[styles.choice, weeks===n && styles.selected]}><Text style={styles.buttonText}>{n}</Text></TouchableOpacity>)}</View>
    <Text style={styles.description}>Cada doente encontra por dia 8 vizinhos e {MOBILITY_CONTACTS} pessoas aleatórias da cidade; chance de transmissão por encontro: {(DISEASE_PROFILES[disease].transmissionPerContact * 100).toLocaleString("pt-BR")}%. {vaccination ? "Vacinação configurável." : masks ? "Máscaras versus distanciamento." : "Intervenções conforme a missão."}</Text>
    </View>
    {free && <View style={styles.card}><Text style={styles.cardLabel}>{custom ? "MEDIDAS POR CENÁRIO" : "MEDIDAS DO CENÁRIO B"}</Text>
    {scenarioPicker}
    {([ ["Vacinação","vaccine"], ["Máscaras","mask"], ["Distanciamento","distance"], ["Lockdown","lockdown"] ] as const).map(([label,key]) => <TouchableOpacity key={key} disabled={running} accessibilityRole="button" accessibilityState={{selected:cfg[key],disabled:running}} style={[styles.choice,cfg[key]&&styles.selected]} onPress={() => update(key,!cfg[key])}><Text style={styles.buttonText}>{cfg[key] ? "✓ " : "○ "}{label}</Text></TouchableOpacity>)}
    {custom && <View style={{marginTop:12}}>{choices("Transmissão (% da doença escolhida)","transmission",[50,75,100,150,200])}</View>}
    <Text style={styles.description}>{custom ? `Resumo — A: ${describe(configs.A)} · B: ${describe(configs.B)}. Parâmetros detalhados de cada cenário em Avançadas.` : "O cenário A fica sempre sem proteção."} Parâmetros educacionais, não calibrados.</Text>
    </View>}
    </>} advanced={<>
    <View style={styles.card}><Text style={styles.cardLabel}>CONFIGURAÇÃO DO EXPERIMENTO</Text>
    <Text style={styles.description}>Semente aleatória: vazio sorteia uma nova a cada execução. Para repetir um resultado, digite a semente mostrada em Resultados.</Text>
    <TextInput editable={!running} keyboardType="numeric" value={seedText} onChangeText={v=>{setSeedText(v);setResult(null);}} accessibilityLabel="Semente aleatória" placeholder="Vazio = sorteada a cada execução" placeholderTextColor={colors.muted} style={styles.seedInput}/>
    {scenarioPicker}
    {(vaccination||masks||(free&&hasMeasures(cfg)))&&choices("Semana inicial","startWeek",[1,2,4,10].filter(n=>n<=weeks))}
    {showVaccine&&<>{choices("Cobertura (%)","coverage",[0,20,40,60,80,100])}{choices("Eficácia contra infecção (%)","efficacy",[25,50,75,90])}{choices("Proteção contra óbito (%)","deathProtection",[0,50,75,90])}{choices("Campanha (semanas)","campaign",[1,2,4,8])}</>}
    {showMeasures&&<>{choices("Adesão/intensidade (%)","intensity",[25,50,75,100])}{choices("Semana final (limitada à duração)","endWeek",[...new Set([2,10,26,52,weeks])].filter(n=>n<=weeks&&n>=cfg.startWeek))}</>}
    {(masks||(free&&cfg.mask))&&choices("Eficácia das máscaras (%)","maskEffect",[18,25,50,75])}
    {(masks||(free&&cfg.distance))&&choices("Redução de contatos por distanciamento (%)","distanceEffect",[30,50,75,90])}
    {(free&&cfg.lockdown)&&choices("Redução de contatos por lockdown (%)","lockEffect",[60,80,100])}
    <Text style={styles.description}>Padrões do simulador original: máscara 18%, distanciamento 30%, lockdown 60%. Com eficácias iguais, máscara e distanciamento produzem o mesmo resultado. Proteção vacinal: 365 dias. Valores ilustrativos. Imunes na contagem representam recuperação, não cobertura vacinal.</Text></View>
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
  top:{paddingHorizontal:spacing.md,paddingVertical:spacing.xs,gap:spacing.xs,borderBottomWidth:1,borderBottomColor:colors.border},bottom:{padding:spacing.md,gap:spacing.xs,borderTopWidth:1,borderTopColor:colors.border,backgroundColor:colors.surface},link:{color:colors.accent,fontWeight:"600",minHeight:48,textAlignVertical:"center"},container:{flex:1,backgroundColor:colors.background},content:{padding:spacing.md,paddingBottom:spacing.lg},label:{color:colors.accent,fontSize:11,fontWeight:"700",marginBottom:12},title:{color:colors.text,...typography.section,fontSize:16,lineHeight:22},card:{backgroundColor:colors.surface,borderColor:colors.border,borderWidth:1,borderRadius:10,padding:18,marginBottom:12},cardLabel:{color:colors.muted,fontSize:11,marginBottom:8},cardValue:{color:colors.text,fontSize:18,fontWeight:"600"},description:{color:colors.muted,fontSize:14,lineHeight:22},scenarioTitle:{color:colors.accent,fontSize:14,fontWeight:"700",marginBottom:12},button:{backgroundColor:colors.primary,padding:17,borderRadius:10,alignItems:"center",marginVertical:12},buttonText:{color:colors.text,fontWeight:"700"},choices:{flexDirection:"row",flexWrap:"wrap",gap:8,marginBottom:12},choice:{backgroundColor:colors.control,borderWidth:1,borderColor:colors.controlBorder,minHeight:layout.minTouchTarget,justifyContent:"center",padding:12,borderRadius:8,marginTop:6},selected:{backgroundColor:colors.selectedSurface,borderColor:colors.accent},stat:{flexDirection:"row",justifyContent:"space-between",alignItems:"center",paddingVertical:0},track:{height:8,backgroundColor:colors.border,borderRadius:4,overflow:"hidden",marginVertical:10},fill:{height:8,backgroundColor:colors.accent},seedInput:{color:colors.text,backgroundColor:colors.control,padding:12,borderRadius:radius.md,borderWidth:1,borderColor:colors.controlBorder,minHeight:layout.minTouchTarget}
});
}
