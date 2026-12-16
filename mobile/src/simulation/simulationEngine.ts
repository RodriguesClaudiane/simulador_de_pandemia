import { DISEASE_PROFILES } from './diseaseProfiles';
import type { DiseaseProfile, DiseaseId } from './diseaseProfiles';
export type City = 'igarassu' | 'goiana' | 'itapissuma' | 'itamaraca' | 'aracoiaba';
export const CITY_POPULATION: Record<City, number> = {igarassu:115196, goiana:81055, itapissuma:27749, itamaraca:24540, aracoiaba:19243};
/** Limites para populações fictícias: o máximo (~2× Igarassu) mantém tempo e memória viáveis no celular. */
export const MIN_POPULATION=100, MAX_POPULATION=200000;
/** Duração máxima da simulação: 1 ano. */
export const MAX_WEEKS=52;
export const isValidPopulation=(n:number)=>Number.isInteger(n)&&n>=MIN_POPULATION&&n<=MAX_POPULATION;
export interface Intervention { enabled:boolean; intensity:number; start:number; end:number; efficacy?:number }
export interface SimulationOptions {
  /** Número de habitantes (cidade real ou fictícia). */
  population:number; weeks:number; disease?:DiseaseId | DiseaseProfile;
  /** Relative transmission multiplier (0–5); 1 uses the profile unchanged. */
  contagionFactor?:number;
  /** Daily contacts of each infected person with random residents anywhere in the city (bus, work, school). */
  mobilityContacts?:number;
  vaccination?: {enabled:boolean; percentage:number; week:number; efficacy?:number; deathProtection?:number; campaignWeeks?:number; protectionDays?:number};
  seed?:number;
  masks?:Intervention; distancing?:Intervention; lockdown?:Intervention;
  onProgress?:(completed:number,total:number)=>void; shouldCancel?:()=>boolean;
}
export interface ScenarioResult {
  healthy:number[]; exposed:number[]; sick:number[]; dead:number[]; immune:number[];
  final_deaths:number; total_population:number;
  spatial: {width:number; frames:Uint8Array[]};
}
export interface SimulationResult {scenario1:ScenarioResult; scenario2:ScenarioResult; elapsedMs:number; seed?:number}
const S=0,E=1,I=2,R=3,D=4;
/**
 * Beyond its 8 grid neighbours, each infected person meets this many random
 * residents per day. Without these long-range contacts the disease only moves
 * as a slow wave from the centre: city size stops mattering and the epidemic
 * never peaks within a year.
 */
export const MOBILITY_CONTACTS=2;
const clamp=(x:number)=>Math.max(0,Math.min(1,x));
const active=(i:Intervention|undefined,w:number)=>i?.enabled && w>=i.start && w<=i.end ? clamp(i.intensity):0;
// Stateless keyed random draws keep equivalent contacts/transitions comparable.
function draw(seed:number,day:number,person:number,event:number):number {
  let x=(seed ^ Math.imul(day,0x9e3779b1) ^ Math.imul(person+1,0x85ebca6b) ^ Math.imul(event+1,0xc2b2ae35))|0;
  x=Math.imul(x^(x>>>16),0x7feb352d); x=Math.imul(x^(x>>>15),0x846ca68b);
  return ((x^(x>>>16))>>>0)/4294967296;
}
// Parte de draw() que depende só do evento, pré-calculada para o loop quente.
const EVENT_KEY=Int32Array.from({length:64},(_,e)=>Math.imul(e+1,0xc2b2ae35));
/** Mesmo resultado de draw(), recebendo a chave (seed^dia^pessoa) já combinada. */
function unit(key:number,event:number):number {
  let x=(key^EVENT_KEY[event])|0;
  x=Math.imul(x^(x>>>16),0x7feb352d); x=Math.imul(x^(x>>>15),0x846ca68b);
  return ((x^(x>>>16))>>>0)/4294967296;
}
function validate(o:SimulationOptions,p:DiseaseProfile) {
  if (!isValidPopulation(o.population)) throw new Error(`População inválida (${MIN_POPULATION.toLocaleString('pt-BR')} a ${MAX_POPULATION.toLocaleString('pt-BR')} habitantes)`);
  if (!Number.isInteger(o.weeks)||o.weeks<1||o.weeks>MAX_WEEKS) throw new Error(`Duração inválida (1 a ${MAX_WEEKS} semanas)`);
  for(const v of [p.incubationDays,p.infectiousDays,p.immunityDays]) if(!Number.isFinite(v)||v<1) throw new Error('Duração epidemiológica inválida');
  for(const v of [p.fatalityRisk,p.transmissionPerContact]) if(!Number.isFinite(v)||v<0||v>1) throw new Error('Probabilidade inválida');
  const f=o.contagionFactor??1; if(!Number.isFinite(f)||f<0||f>5) throw new Error('Fator de transmissão inválido');
  for(const i of [o.masks,o.distancing,o.lockdown]) if(i && (!Number.isFinite(i.intensity)||i.intensity<0||i.intensity>1||!Number.isInteger(i.start)||!Number.isInteger(i.end)||i.start<1||i.end<i.start)) throw new Error('Intervenção inválida');
  if(o.mobilityContacts!==undefined && (!Number.isInteger(o.mobilityContacts)||o.mobilityContacts<0||o.mobilityContacts>20)) throw new Error('Contatos à distância inválidos');
  if(o.seed!==undefined && (!Number.isInteger(o.seed)||o.seed<0||o.seed>4294967295)) throw new Error('Semente inválida');
  for(const i of [o.masks,o.distancing,o.lockdown]) if(i?.efficacy!==undefined && (!Number.isFinite(i.efficacy)||i.efficacy<0||i.efficacy>1)) throw new Error('Eficácia inválida');
  const v=o.vaccination;
  for(const x of [v?.efficacy,v?.deathProtection]) if(x!==undefined && (!Number.isFinite(x)||x<0||x>1)) throw new Error('Proteção inválida');
  for(const x of [v?.campaignWeeks,v?.protectionDays]) if(x!==undefined && (!Number.isInteger(x)||x<1||x>3640)) throw new Error('Duração de vacinação inválida');
  if(v && (!Number.isFinite(v.percentage)||v.percentage<0||v.percentage>1||!Number.isInteger(v.week)||v.week<1)) throw new Error('Vacinação inválida');
}
async function simulate(o:SimulationOptions,p:DiseaseProfile,enabled:boolean,base:number,seed:number):Promise<ScenarioResult>{
  const n=o.population, width=Math.ceil(Math.sqrt(n));
  const mobility=o.mobilityContacts??MOBILITY_CONTACTS;
  let current=new Uint8Array(n), next=new Uint8Array(n);
  // Small central cluster: a single index case dies out by chance in ~1 of 5 seeds.
  const center=Math.min(n-1,Math.floor(Math.ceil(n/width)/2)*width+Math.floor(width/2));
  let initial=0;
  for(const k of [center,center-1,center+1,center-width,center+width]) if(k>=0&&k<n&&current[k]!==I){current[k]=I; initial++;}
  const vaccinatedUntil=new Uint16Array(n);
  const counts=[n-initial,0,initial,0,0];
  const v=o.vaccination;
  const campaignStart=((v?.week??1)-1)*7+1;
  const campaignDays=(v?.campaignWeeks??4)*7;
  // Precompute exactly the same keyed vaccination assignments, in person order.
  const appointments=new Map<number,number[]>();
  if(enabled && v?.enabled && campaignStart<=o.weeks*7){
    for(let j=0;j<n;j++) if(draw(seed,0,j,20)<v.percentage){
      const day=campaignStart+Math.floor(draw(seed,0,j,21)*campaignDays);
      if(day<=o.weeks*7){const list=appointments.get(day); if(list) list.push(j); else appointments.set(day,[j]);}
    }
  }
  const result:ScenarioResult={healthy:[],exposed:[],sick:[],dead:[],immune:[],final_deaths:0,total_population:n,spatial:{width,frames:[current.slice()]}};
  const cancel=()=>{if(o.shouldCancel?.()) throw new Error('Simulação cancelada');};
  const yieldUI=()=>new Promise<void>(resolve=>setTimeout(resolve,0));
  const totalDays=o.weeks*7;
  // Desempenho: só expostos e infectados mudam de estado por conta própria, então
  // apenas eles são percorridos a cada dia (antes: a cidade inteira, ~115 mil/dia).
  // A ordem não altera o resultado: todo sorteio é indexado por (dia, pessoa, evento).
  let activeList=new Int32Array(n), nextActive=new Int32Array(n), activeCount=0;
  for(let j=0;j<n;j++) if(current[j]===I) activeList[activeCount++]=j;
  // Perda de imunidade: em vez de sortear todo dia para cada recuperado, a duração
  // (geométrica, mesma média de immunityDays) é sorteada uma vez na recuperação e
  // a pessoa volta a suscetível no dia agendado.
  const wake:(number[]|undefined)[]=new Array(totalDays+1);
  const loseRate=1/p.immunityDays, logStay=Math.log(1-loseRate);
  const recoverRate=1/p.infectiousDays, onsetRate=1/p.incubationDays;
  const vaccineFactor=1-(v?.efficacy??.75), deathFactor=1-(v?.deathProtection??.9);
  const protectionDays=v?.protectionDays??365;
  const rows=Math.ceil(n/width);
  await yieldUI();
  let sliceStart=performance.now();
  for(let day=1;day<=totalDays;day++){
    cancel(); const week=Math.ceil(day/7);
    const appointmentsToday=appointments.get(day);
    if(appointmentsToday) for(const j of appointmentsToday) if(current[j]!==D) vaccinatedUntil[j]=day+protectionDays;
    const mask=enabled?active(o.masks,week):0;
    const distance=enabled?active(o.distancing,week):0;
    const lockdown=enabled?active(o.lockdown,week):0;
    const beta=clamp(p.transmissionPerContact*(o.contagionFactor??1)*(1-(o.masks?.efficacy??.5)*mask));
    const contact=1-Math.max((o.distancing?.efficacy??.5)*distance,(o.lockdown?.efficacy??.8)*lockdown);
    const risk=contact*beta, riskVaccinated=risk*vaccineFactor;
    next.set(current);
    const waking=wake[day];
    if(waking){ for(const j of waking) if(current[j]===R){next[j]=S; counts[R]--; counts[S]++;} wake[day]=undefined; }
    let nextCount=0;
    const dayKey=seed^Math.imul(day,0x9e3779b1);
    for(let a=0;a<activeCount;a++){
      const j=activeList[a];
      const key=dayKey^Math.imul(j+1,0x85ebca6b);
      if(current[j]===I){
        const row=(j/width)|0, col=j-row*width;
        const r0=row>0?row-1:0, r1=row+1<rows?row+1:row, c0=col>0?col-1:0, c1=col+1<width?col+1:col;
        for(let rr=r0;rr<=r1;rr++) for(let cc=c0;cc<=c1;cc++){
          const k=rr*width+cc;
          if(k===j||k>=n||current[k]!==S||next[k]!==S) continue;
          // Sorteio embutido (idêntico a draw(seed,day,j,evento)): é o trecho mais executado.
          let x=(key^EVENT_KEY[30+(rr-row+1)*3+cc-col+1])|0;
          x=Math.imul(x^(x>>>16),0x7feb352d); x=Math.imul(x^(x>>>15),0x846ca68b);
          if(((x^(x>>>16))>>>0)/4294967296<(vaccinatedUntil[k]>day?riskVaccinated:risk)) {next[k]=E; counts[S]--; counts[E]++; nextActive[nextCount++]=k;}
        }
        for(let m=0;m<mobility;m++){
          const k=Math.floor(unit(key,50+2*m)*n);
          if(current[k]===S && next[k]===S && unit(key,51+2*m)<(vaccinatedUntil[k]>day?riskVaccinated:risk)) {next[k]=E; counts[S]--; counts[E]++; nextActive[nextCount++]=k;}
        }
        if(unit(key,1)<recoverRate){
          const outcome=unit(key,2)<p.fatalityRisk*(vaccinatedUntil[j]>day?deathFactor:1)?D:R;
          next[j]=outcome; counts[I]--; counts[outcome]++;
          if(outcome===R){
            const stay=loseRate>=1?1:Math.max(1,Math.ceil(Math.log(1-unit(key,4))/logStay));
            const t=day+stay;
            if(t<=totalDays){const list=wake[t]; if(list) list.push(j); else wake[t]=[j];}
          }
        } else nextActive[nextCount++]=j;
      }else{ // E
        if(unit(key,3)<onsetRate){next[j]=I; counts[E]--; counts[I]++;}
        nextActive[nextCount++]=j;
      }
    }
    [current,next]=[next,current];
    [activeList,nextActive]=[nextActive,activeList]; activeCount=nextCount;
    if(day%7===0){
      result.healthy.push(counts[S]); result.exposed.push(counts[E]); result.sick.push(counts[I]); result.immune.push(counts[R]); result.dead.push(counts[D]);
      result.spatial.frames.push(current.slice());
      o.onProgress?.(base+week,o.weeks*2);
    }
    // Cede a vez à interface a cada ~50 ms de cálculo: cada pausa tem custo fixo,
    // e 50 ms ainda mantém progresso e botão Cancelar responsivos.
    if(performance.now()-sliceStart>=50){
      await yieldUI();
      sliceStart=performance.now();
    }
  }
  cancel(); result.final_deaths=result.dead[result.dead.length-1]; return result;
}
export async function runSimulationLocal(o:SimulationOptions):Promise<SimulationResult>{
  const disease=o.disease??'covid';
  const p=typeof disease==='string'?DISEASE_PROFILES[disease]:disease;
  if(!p) throw new Error('Perfil inválido'); validate(o,p);
  const start=performance.now();
  const seed=o.seed??Math.floor(Math.random()*4294967296);
  const scenario1=await simulate(o,p,false,0,seed), scenario2=await simulate(o,p,true,o.weeks,seed);
  return {scenario1,scenario2,elapsedMs:performance.now()-start,seed};
}
/**
 * Runs two independently configured scenarios (both with their measures
 * active) on the same population, duration and seed, so the grids line up and the
 * random draws are shared. Progress, cancellation and the seed come from `a`.
 */
export async function runScenarioComparison(a:SimulationOptions,b:SimulationOptions):Promise<SimulationResult>{
  const profile=(x:SimulationOptions)=>{const d=x.disease??'covid'; const p=typeof d==='string'?DISEASE_PROFILES[d]:d; if(!p) throw new Error('Perfil inválido'); validate(x,p); return p;};
  const pa=profile(a), pb=profile(b);
  // Depois de validar cada cenário (NaN nunca é igual a si mesmo).
  if(a.population!==b.population||a.weeks!==b.weeks) throw new Error('Cenários devem usar a mesma população e duração');
  const start=performance.now();
  const seed=a.seed??Math.floor(Math.random()*4294967296);
  const scenario1=await simulate(a,pa,true,0,seed);
  const scenario2=await simulate({...b,onProgress:a.onProgress,shouldCancel:a.shouldCancel},pb,true,a.weeks,seed);
  return {scenario1,scenario2,elapsedMs:performance.now()-start,seed};
}
