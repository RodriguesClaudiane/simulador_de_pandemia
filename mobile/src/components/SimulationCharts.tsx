import React, { useState, useMemo } from 'react';
import { View, Text, Pressable, StyleSheet } from 'react-native';
import Svg, { Line, Polyline, Circle, Rect, Text as SvgText } from 'react-native-svg';
import type { Theme } from '../theme/theme';
import { useTheme } from '../theme/ThemeProvider';
import Timeline from './ui/Timeline';
import type { SimulationResult } from '../simulation/simulationEngine';

type Series = { label: string; values: number[]; color: string; dashed?: boolean };
const fmt = (n: number) => n.toLocaleString('pt-BR');
const states = [
  { key: 'healthy', label: 'Suscetíveis', tone: 'susceptible' },
  { key: 'exposed', label: 'Expostos', tone: 'exposed' },
  { key: 'sick', label: 'Infectados', tone: 'infected' },
  { key: 'immune', label: 'Recuperados', tone: 'recovered' },
  { key: 'dead', label: 'Óbitos', tone: 'deceased' },
] as const;
type StateKey = typeof states[number]['key'];
const VIEWS = [
  { value: 'sick', label: 'Infectados' }, { value: 'dead', label: 'Óbitos' },
  { value: 'a', label: 'Estados A' }, { value: 'b', label: 'Estados B' },
] as const;
type ChartView = typeof VIEWS[number]['value'];
const TITLES: Record<ChartView, string> = {
  sick: 'Infectados ativos — comparação A × B', dead: 'Óbitos acumulados — comparação A × B',
  a: 'Estados epidemiológicos — cenário A', b: 'Estados epidemiológicos — cenário B',
};
/** Abaixo disso as curvas ficam ilegíveis: em telas muito baixas é melhor rolar. */
const MIN_CHART = 120;

/** Curvas semanais; tocar no gráfico escolhe a semana consultada. */
function Plot({series, week, height: h, onWeek}: {series:Series[]; week:number; height:number; onWeek:(n:number)=>void}) {
  const { theme: { colors } } = useTheme();
  const [w,setWidth] = useState(300);
  const left=50, right=Math.max(left+1,w-10), top=8, bottom=h-32;
  const count=Math.max(0,...series.map(s=>s.values.length));
  const index=Math.max(0,Math.min(week,count-1));
  const max=Math.max(1,...series.flatMap(s=>s.values));
  const step=Math.max(1,Math.ceil(max/4)), ceiling=step*4;
  const x=(i:number)=>count<=1?(left+right)/2:left+i*(right-left)/(count-1);
  const y=(v:number)=>bottom-v/ceiling*(bottom-top);
  const ticks=[...new Set([0,Math.floor((count-1)/2),count-1])].filter(i=>i>=0);
  return <View style={{height:h}} onLayout={e=>setWidth(Math.max(100,e.nativeEvent.layout.width))}>
    <Svg width="100%" height={h} viewBox={`0 0 ${w} ${h}`}>
      {[0,1,2,3,4].map(i=><React.Fragment key={i}><Line x1={left} x2={right} y1={y(step*i)} y2={y(step*i)} stroke={colors.border}/><SvgText x={left-5} y={y(step*i)+4} fill={colors.muted} fontSize={11} textAnchor="end">{fmt(step*i)}</SvgText></React.Fragment>)}
      {ticks.map(i=><SvgText key={i} x={x(i)} y={bottom+14} fill={colors.muted} fontSize={11} textAnchor="middle">{i+1}</SvgText>)}
      <SvgText x={(left+right)/2} y={h-4} fill={colors.muted} fontSize={11} textAnchor="middle">Semana</SvgText>
      {series.map(s=><React.Fragment key={s.label}>{s.values.length>1 && <Polyline points={s.values.map((v,i)=>`${x(i)},${y(v)}`).join(' ')} stroke={s.color} strokeWidth={2.5} strokeDasharray={s.dashed ? "7 4" : undefined} fill="none"/>}{s.values.length===1 && <Circle cx={x(0)} cy={y(s.values[0])} r={4} fill={s.color}/>}</React.Fragment>)}
      <Line x1={x(index)} x2={x(index)} y1={top} y2={bottom} stroke={colors.muted} strokeDasharray="4 4"/>
      {series.map(s=>index<s.values.length?<Circle key={s.label} cx={x(index)} cy={y(s.values[index])} r={4} fill={s.color} stroke={colors.background} strokeWidth={1}/>:null)}
      <Rect x={left} y={top} width={right-left} height={bottom-top} fill="transparent" onPress={e=>{const px=e.nativeEvent.locationX; if(Number.isFinite(px)) onWeek(Math.max(0,Math.min(count-1,Math.round((px-left)/(right-left)*(count-1)))));}}/>
    </Svg>
  </View>;
}

type Props = {
  result:SimulationResult; labelA:string; labelB:string;
  /** Altura visível na tela; o gráfico se ajusta para o quadro principal caber nela. */
  availableHeight:number;
};
export default function SimulationCharts({result,labelA,labelB,availableHeight}:Props) {
  const { theme } = useTheme();
  const { epidemiologyColors, scenarioColors, spacing } = theme;
  const styles = useMemo(() => createStyles(theme), [theme]);
  const [view,setView]=useState<ChartView>('sick');
  const [visible,setVisible]=useState<StateKey[]>(['exposed','sick','immune','dead']);
  const [week,setWeek]=useState(0);
  const [aboveHeight,setAboveHeight]=useState(0);
  const [belowHeight,setBelowHeight]=useState(0);
  const a=result.scenario1,b=result.scenario2;
  const compare=view==='sick'||view==='dead';
  const shown=view==='b'?b:a;
  const series:Series[]=compare
    ?[{label:`A — ${labelA}`,values:a[view],color:scenarioColors.a},{label:`B — ${labelB}`,values:b[view],color:scenarioColors.b,dashed:true}]
    :states.filter(t=>visible.includes(t.key)).map(t=>({label:t.label,values:shown[t.key],color:epidemiologyColors[t.tone]}));
  const count=a.sick.length;
  const index=Math.max(0,Math.min(week,count-1));
  const seek=(n:number)=>setWeek(Math.max(0,Math.min(n,count-1)));
  const toggle=(key:StateKey)=>setVisible(old=>old.includes(key)?old.length>1?old.filter(k=>k!==key):old:[...old,key]);
  const peak=(values:number[])=>values.length?Math.max(...values):0;
  const peakText=(values:number[])=>{if(!values.length) return '—'; if(peak(values)===0) return 'Sem infectados nas amostras'; const w=values.indexOf(peak(values))+1; return `${fmt(peak(values))} · semana ${w}${w===values.length&&w>1?' (ainda subindo)':''}`;};
  const chrome=aboveHeight+belowHeight+2*(spacing.sm+1)+2*spacing.sm;
  const chartHeight=Math.max(MIN_CHART,Math.floor(availableHeight-chrome));
  const measured=aboveHeight>0&&belowHeight>0;
  const stepButton=(label:string,a11y:string,target:number,disabled:boolean)=><Pressable accessibilityRole="button" accessibilityLabel={a11y} accessibilityState={{disabled}} disabled={disabled} onPress={()=>seek(target)} style={[styles.button,styles.step,disabled&&styles.disabled]}><Text style={styles.stepText}>{label}</Text></Pressable>;
  if(count===0) return <Text style={styles.text}>Sem dados disponíveis.</Text>;
  return <View style={styles.container}>
    {/* Quadro principal: escolha do gráfico, curvas, semana e legenda visíveis sem rolar */}
    <View style={styles.plot}>
      <View style={styles.section} onLayout={e=>setAboveHeight(e.nativeEvent.layout.height)}>
        <View style={styles.row}>{VIEWS.map(v=><Pressable key={v.value} accessibilityRole="tab" accessibilityLabel={TITLES[v.value]} accessibilityState={{selected:view===v.value}} onPress={()=>setView(v.value)} style={[styles.button,view===v.value&&styles.active]}><Text style={styles.buttonText}>{v.label}</Text></Pressable>)}</View>
        <Text style={styles.heading}>{TITLES[view]}</Text>
      </View>

      {measured&&<Plot series={series} week={index} height={chartHeight} onWeek={seek}/>}

      <View style={styles.section} onLayout={e=>setBelowHeight(e.nativeEvent.layout.height)}>
        <View style={styles.weekRow}>
          {stepButton('‹','Semana anterior',index-1,index===0)}
          <View style={styles.weekCenter}>
            <Text accessibilityLiveRegion="polite" style={styles.week}>Semana {index+1} de {count}</Text>
            <Timeline index={index} last={count-1} first={1} onSeek={seek}/>
          </View>
          {stepButton('›','Próxima semana',index+1,index===count-1)}
        </View>
        {compare
          ?series.map(s=><View key={s.label} style={styles.metric}><Svg width={24} height={12}><Line x1={0} y1={6} x2={24} y2={6} stroke={s.color} strokeWidth={3} strokeDasharray={s.dashed ? "7 4" : undefined}/></Svg><Text style={[styles.text,styles.metricLabel]} numberOfLines={1}>{s.label}</Text><Text style={styles.value}>{fmt(s.values[index])}</Text></View>)
          // A legenda também liga e desliga cada curva.
          :<View style={styles.filters}>{states.map(t=>{const on=visible.includes(t.key), locked=on&&visible.length===1; return <Pressable key={t.key} accessibilityRole="checkbox" accessibilityLabel={`${t.label}: ${fmt(shown[t.key][index])}`} accessibilityState={{checked:on,disabled:locked}} disabled={locked} onPress={()=>toggle(t.key)} style={[styles.filter,on?{borderColor:epidemiologyColors[t.tone]}:styles.filterOff]}>
            <View style={styles.filterLabel}><View style={[styles.dot,{backgroundColor:epidemiologyColors[t.tone]}]}/><Text style={styles.filterText} numberOfLines={1}>{t.label}</Text></View>
            <Text style={styles.value}>{fmt(shown[t.key][index])}</Text>
          </Pressable>;})}</View>}
      </View>
    </View>

    {view==='sick'&&<View style={styles.plot}><Text style={styles.heading}>Picos de infectados ativos</Text><Text style={[styles.value,{color:scenarioColors.a}]}>A: {peakText(a.sick)}</Text><Text style={[styles.value,{color:scenarioColors.b}]}>B: {peakText(b.sick)}</Text><Text style={styles.text}>Primeira semana com o maior valor observado.</Text></View>}
    <Text style={styles.text}>{compare?'Toque no gráfico ou arraste a linha do tempo para consultar uma semana.':'Toque em um estado para mostrar ou esconder a curva dele. A escala se ajusta às curvas visíveis.'}</Text>
    <Text style={styles.text}>Cada ponto representa o fim de uma semana. Picos diários podem ser maiores. Resultados educacionais de uma execução, não previsões reais.</Text>
  </View>;
}
function createStyles({ colors, layout }: Theme) {
  return StyleSheet.create({container:{gap:8,paddingBottom:8},section:{gap:6},weekRow:{flexDirection:'row',alignItems:'center',gap:12},weekCenter:{flex:1,minWidth:0},step:{flex:0,minWidth:layout.minTouchTarget},stepText:{color:colors.text,fontSize:18,fontWeight:'700'},metricLabel:{flex:1},plot:{gap:8,backgroundColor:colors.surface,borderRadius:12,padding:8,borderWidth:1,borderColor:colors.border},heading:{color:colors.text,fontWeight:'700',fontSize:14},text:{color:colors.muted,fontSize:12,lineHeight:18},week:{color:colors.accent,fontSize:14,fontWeight:'700',textAlign:'center'},metric:{flexDirection:'row',alignItems:'center',gap:8},value:{color:colors.text,fontSize:14,fontWeight:'700'},dot:{width:10,height:10,borderRadius:3},row:{flexDirection:'row',gap:6},button:{flex:1,minHeight:layout.minTouchTarget,padding:6,backgroundColor:colors.control,borderRadius:8,alignItems:'center',justifyContent:'center',borderWidth:1,borderColor:colors.controlBorder},buttonText:{color:colors.text,fontSize:12,fontWeight:'600',textAlign:'center'},active:{backgroundColor:colors.selectedSurface,borderColor:colors.accent},disabled:{opacity:0.4},filters:{flexDirection:'row',flexWrap:'wrap',gap:6},filter:{flexGrow:1,flexBasis:'30%',minWidth:0,minHeight:layout.minTouchTarget,justifyContent:'center',paddingHorizontal:8,borderRadius:8,borderWidth:1,backgroundColor:colors.control},filterOff:{borderColor:colors.controlBorder,opacity:0.5},filterLabel:{flexDirection:'row',alignItems:'center',gap:5},filterText:{flexShrink:1,color:colors.muted,fontSize:11}});
}
