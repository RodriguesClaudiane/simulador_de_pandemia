import React, { useEffect, useMemo, useState } from 'react';
import { View, Text, Pressable, StyleSheet, useWindowDimensions } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import type { SimulationResult, ScenarioResult } from '../simulation/simulationEngine';
import type { Theme } from '../theme/theme';
import { useTheme } from '../theme/ThemeProvider';
import SegmentedControl from './ui/SegmentedControl';
import { buildGridPaths, MAX_DISPLAY_CELLS } from './gridPaths';

const S = 0, I = 2, D = 4;
const names = ['Suscetíveis', 'Expostos', 'Infectados', 'Recuperados', 'Óbitos'];
const fmt = (n: number) => n.toLocaleString('pt-BR');
const ZOOMS = ['1', '2', '4', '8'] as const;
type Zoom = typeof ZOOMS[number];
const SPEEDS = { normal: 700, fast: 300 } as const;
type Speed = keyof typeof SPEEDS;

function useSpatialTheme() {
  const { theme } = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const { epidemiologyColors: e } = theme;
  const palette = [e.susceptible, e.exposed, e.infected, e.recovered, e.deceased];
  return { styles, palette, theme };
}

/**
 * Contagens da semana: o quadro 0 (início) é contado uma vez; os demais vêm das
 * séries semanais que o motor já registrou, sem varrer 115 mil células por quadro.
 */
function countsAt(data: ScenarioResult, index: number, initial: number[]) {
  if (index === 0) return initial;
  const w = index - 1;
  return [data.healthy[w], data.exposed[w], data.sick[w], data.immune[w], data.dead[w]];
}

function countStates(frame: Uint8Array) {
  const totals = [0, 0, 0, 0, 0];
  for (let i = 0; i < frame.length; i++) totals[frame[i]]++;
  return totals;
}

/** Draws only the zoomed window, grouping residents into blocks when needed (see gridPaths). */
function Grid({ frame, width, zoom, border }: { frame: Uint8Array; width: number; zoom: number; border: string }) {
  const { styles, palette } = useSpatialTheme();
  const { paths, cols, rows } = useMemo(() => buildGridPaths(frame, width, zoom), [frame, width, zoom]);
  return <View style={[styles.grid, { borderColor: border }]}>
    <Svg width="100%" height="100%" viewBox={`0 0 ${cols} ${rows}`} preserveAspectRatio="xMidYMid meet">
      {paths.map((d, i) => d ? <Path key={i} d={d} fill={palette[i]} /> : null)}
    </Svg>
  </View>;
}

function ScenarioPanel({ id, label, color, data, frame, counts, reference, zoom }: {
  id: 'A' | 'B'; label: string; color: string; data: ScenarioResult; frame: Uint8Array;
  counts: number[]; reference?: number[]; zoom: number;
}) {
  const { styles, palette, theme } = useSpatialTheme();
  const stat = (state: number, title: string) => {
    const diff = reference ? counts[state] - reference[state] : 0;
    return <View style={styles.stat}>
      <View style={styles.statLabelRow}><View style={[styles.dot, { backgroundColor: palette[state] }]} /><Text style={styles.statLabel}>{title}</Text></View>
      <Text style={styles.statValue}>{fmt(counts[state])}</Text>
      {reference && <Text style={[styles.delta, { color: diff < 0 ? theme.colors.accent : diff > 0 ? theme.colors.danger : theme.colors.muted }]}>
        {diff === 0 ? '= A' : `${diff > 0 ? '+' : '−'}${fmt(Math.abs(diff))} vs A`}
      </Text>}
    </View>;
  };
  return <View style={styles.panel} accessible accessibilityLabel={`Cenário ${id}, ${label}: ${fmt(counts[I])} infectados e ${fmt(counts[D])} óbitos`}>
    <View style={styles.panelHeader}>
      <View style={[styles.badge, { backgroundColor: color }]}><Text style={[styles.badgeText, { color: theme.colors.background }]}>{id}</Text></View>
      <Text style={[styles.panelTitle, { color }]} numberOfLines={2}>{label}</Text>
    </View>
    <Grid frame={frame} width={data.spatial.width} zoom={zoom} border={color} />
    <View style={styles.stats}>{stat(I, 'Infectados')}{stat(D, 'Óbitos')}</View>
  </View>;
}

/** Draggable timeline: tap or drag anywhere on the bar to jump to a week. */
function Timeline({ index, last, onSeek }: { index: number; last: number; onSeek: (n: number) => void }) {
  const { styles } = useSpatialTheme();
  const [w, setW] = useState(1);
  const seekX = (x: number) => onSeek(Math.round(Math.max(0, Math.min(1, x / w)) * last));
  const pct = last > 0 ? index / last * 100 : 0;
  return <View
    style={styles.timeline}
    onLayout={e => setW(Math.max(1, e.nativeEvent.layout.width))}
    onStartShouldSetResponder={() => true}
    onMoveShouldSetResponder={() => true}
    onResponderTerminationRequest={() => false}
    onResponderGrant={e => seekX(e.nativeEvent.locationX)}
    onResponderMove={e => seekX(e.nativeEvent.locationX)}
    accessibilityRole="adjustable"
    accessibilityLabel="Semana da simulação"
    accessibilityValue={{ min: 0, max: last, now: index, text: `Semana ${index} de ${last}` }}
    accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
    onAccessibilityAction={e => onSeek(index + (e.nativeEvent.actionName === 'increment' ? 1 : -1))}
  >
    <View pointerEvents="none" style={styles.track}>
      <View style={[styles.fill, { width: `${pct}%` as `${number}%` }]} />
    </View>
    <View pointerEvents="none" style={[styles.thumb, { left: `${pct}%` as `${number}%` }]} />
  </View>;
}

export default function SpatialSimulation({ result, labelA, labelB }: { result: SimulationResult; labelA: string; labelB: string }) {
  const { styles, palette, theme } = useSpatialTheme();
  const { width: screenWidth } = useWindowDimensions();
  const sideBySide = screenWidth >= 340;
  const [week, setWeek] = useState(0);
  const [zoom, setZoom] = useState<Zoom>('1');
  const [speed, setSpeed] = useState<Speed>('normal');
  const [playing, setPlaying] = useState(false);
  const a = result.scenario1, b = result.scenario2;
  const last = Math.min(a.spatial.frames.length, b.spatial.frames.length) - 1;
  const index = Math.max(0, Math.min(week, last));
  // Reprodução para sozinha na última semana, sem setState dentro do effect.
  // (Um novo resultado remonta este componente: a tela limpa o resultado antes de cada execução.)
  const isPlaying = playing && index < last;
  useEffect(() => {
    if (!isPlaying) return;
    const timer = setTimeout(() => setWeek(w => Math.min(w + 1, last)), SPEEDS[speed]);
    return () => clearTimeout(timer);
  }, [isPlaying, index, last, speed]);
  const fa = a.spatial.frames[index], fb = b.spatial.frames[index];
  const initialA = useMemo(() => countStates(a.spatial.frames[0]), [a]);
  const initialB = useMemo(() => countStates(b.spatial.frames[0]), [b]);
  const countsA = countsAt(a, index, initialA);
  const countsB = countsAt(b, index, initialB);
  if (last < 0 || !fa || !fb) return <Text style={styles.caption}>Não há quadros espaciais disponíveis para comparação.</Text>;

  const block = Math.max(1, Math.ceil(Math.ceil(a.spatial.width / Number(zoom)) / MAX_DISPLAY_CELLS));
  const seek = (n: number) => { setPlaying(false); setWeek(Math.max(0, Math.min(n, last))); };
  const togglePlay = () => { if (!isPlaying && index === last) setWeek(0); setPlaying(!isPlaying); };
  const button = (label: string, action: () => void, opts: { disabled?: boolean; primary?: boolean; a11y?: string } = {}) =>
    <Pressable accessibilityRole="button" accessibilityLabel={opts.a11y ?? label} accessibilityState={{ disabled: !!opts.disabled }} disabled={opts.disabled} onPress={action}
      style={({ pressed }) => [styles.button, opts.primary && styles.primary, opts.disabled && styles.disabled, pressed && styles.pressed]}>
      <Text style={[styles.buttonText, opts.primary && { color: theme.colors.onPrimary }]}>{label}</Text>
    </Pressable>;

  return <View style={styles.container}>
    {/* Player: semana atual + linha do tempo + controles, logo acima das grades */}
    <View style={styles.card}>
      <View style={styles.playerHeader}>
        <Text accessibilityLiveRegion="polite" style={styles.weekText}>Semana <Text style={styles.weekNumber}>{index}</Text> de {last}</Text>
        <Text style={styles.caption}>{index === 0 ? 'Início do surto' : index === last ? 'Fim da simulação' : isPlaying ? 'Reproduzindo…' : 'Pausado'}</Text>
      </View>
      <Timeline index={index} last={last} onSeek={seek} />
      <View style={styles.row}>
        {button('⏮', () => seek(0), { disabled: index === 0, a11y: 'Ir para o início' })}
        {button('‹', () => seek(index - 1), { disabled: index === 0, a11y: 'Semana anterior' })}
        {button(isPlaying ? '❚❚ Pausar' : '▶ Reproduzir', togglePlay, { disabled: last === 0, primary: true })}
        {button('›', () => seek(index + 1), { disabled: index === last, a11y: 'Próxima semana' })}
        {button('⏭', () => seek(last), { disabled: index === last, a11y: 'Ir para o final' })}
      </View>
    </View>

    {/* Grades lado a lado para comparação direta */}
    <View style={[styles.grids, !sideBySide && styles.gridsStacked]}>
      <ScenarioPanel id="A" label={labelA} color={theme.scenarioColors.a} data={a} frame={fa} counts={countsA} zoom={Number(zoom)} />
      <ScenarioPanel id="B" label={labelB} color={theme.scenarioColors.b} data={b} frame={fb} counts={countsB} reference={countsA} zoom={Number(zoom)} />
    </View>

    <View style={styles.legend}>
      {names.map((name, i) => <View key={name} style={styles.legendItem}><View style={[styles.swatch, { backgroundColor: palette[i] }]} /><Text style={styles.legendText}>{name}</Text></View>)}
    </View>
    <Text style={styles.caption}>{block > 1
      ? `Nesta ampliação, cada quadrado agrupa ${block}×${block} habitantes e mostra o estado mais grave entre eles (${fmt(fa.length)} habitantes no total). Amplie para ver cada pessoa.`
      : `Cada quadrado é um habitante (${fmt(fa.length)} no total).`} Grades simuladas, não mapas geográficos.</Text>

    {/* Visualização */}
    <View style={styles.card}>
      <Text style={styles.heading}>Ampliação central</Text>
      <SegmentedControl options={ZOOMS.map(z => ({ label: `${z}×`, value: z }))} value={zoom} onChange={setZoom} />
      <Text style={styles.heading}>Velocidade</Text>
      <SegmentedControl options={[{ label: 'Normal', value: 'normal' }, { label: 'Rápida', value: 'fast' }] as const} value={speed} onChange={setSpeed} />
    </View>

    {/* Tabela completa da semana */}
    <View style={styles.card}>
      <Text style={styles.heading}>População na semana {index}</Text>
      <View style={styles.tableRow}>
        <Text style={styles.tableLabel}>Estado</Text>
        <Text style={[styles.tableValue, { color: theme.scenarioColors.a }]}>A</Text>
        <Text style={[styles.tableValue, { color: theme.scenarioColors.b }]}>B</Text>
        <Text style={styles.tableValue}>B − A</Text>
      </View>
      {names.map((name, i) => {
        const diff = countsB[i] - countsA[i];
        // Menos infectados/expostos/óbitos é melhor; mais suscetíveis/recuperados não é "pior".
        const good = i === S || i === 3 ? null : diff < 0;
        return <View key={name} style={styles.tableRow}>
          <View style={styles.tableName}><View style={[styles.dot, { backgroundColor: palette[i] }]} /><Text style={styles.tableLabel}>{name}</Text></View>
          <Text style={styles.tableValue}>{fmt(countsA[i])}</Text>
          <Text style={styles.tableValue}>{fmt(countsB[i])}</Text>
          <Text style={[styles.tableValue, { color: diff === 0 || good === null ? theme.colors.muted : good ? theme.colors.accent : theme.colors.danger }]}>
            {diff === 0 ? '0' : `${diff > 0 ? '+' : '−'}${fmt(Math.abs(diff))}`}
          </Text>
        </View>;
      })}
      <Text style={styles.caption}>Contagens da população inteira, mesmo com ampliação.</Text>
    </View>
  </View>;
}

function createStyles({ colors, spacing, radius, layout, typography }: Theme) {
  return StyleSheet.create({
    container: { gap: spacing.md },
    card: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: radius.lg, padding: spacing.md, gap: spacing.sm },
    heading: { color: colors.text, fontSize: 14, fontWeight: '700' },
    caption: { ...typography.caption, color: colors.muted },

    playerHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', gap: spacing.sm },
    weekText: { color: colors.muted, fontSize: 14, fontWeight: '600' },
    weekNumber: { color: colors.text, fontSize: 22, fontWeight: '700', fontVariant: ['tabular-nums'] },
    timeline: { height: 32, justifyContent: 'center' },
    track: { height: 6, backgroundColor: colors.control, borderRadius: radius.pill, overflow: 'hidden' },
    fill: { height: 6, backgroundColor: colors.accent },
    thumb: { position: 'absolute', width: 18, height: 18, marginLeft: -9, borderRadius: 9, backgroundColor: colors.accent, borderWidth: 3, borderColor: colors.surface },
    row: { flexDirection: 'row', gap: spacing.xs },
    button: { flex: 1, minHeight: layout.minTouchTarget, justifyContent: 'center', alignItems: 'center', backgroundColor: colors.control, borderWidth: 1, borderColor: colors.controlBorder, borderRadius: radius.md, paddingHorizontal: spacing.xs },
    primary: { flex: 2.4, backgroundColor: colors.primary, borderColor: colors.primary },
    pressed: { opacity: 0.75 },
    disabled: { opacity: 0.35 },
    buttonText: { color: colors.text, fontSize: 14, fontWeight: '700', textAlign: 'center' },

    grids: { flexDirection: 'row', gap: spacing.sm },
    gridsStacked: { flexDirection: 'column' },
    panel: { flex: 1, minWidth: 0, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: radius.lg, padding: spacing.sm, gap: spacing.sm },
    panelHeader: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, minHeight: 36 },
    badge: { width: 22, height: 22, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
    badgeText: { fontSize: 12, fontWeight: '800' },
    panelTitle: { flex: 1, fontSize: 13, lineHeight: 17, fontWeight: '700' },
    grid: { width: '100%', aspectRatio: 1, backgroundColor: colors.background, borderRadius: radius.sm, borderWidth: 2, overflow: 'hidden' },
    stats: { flexDirection: 'row', gap: spacing.xs },
    stat: { flex: 1, minWidth: 0 },
    statLabelRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
    statLabel: { color: colors.muted, fontSize: 11 },
    statValue: { color: colors.text, fontSize: 16, fontWeight: '700', fontVariant: ['tabular-nums'] },
    delta: { fontSize: 11, fontWeight: '600', fontVariant: ['tabular-nums'] },

    legend: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', columnGap: spacing.md, rowGap: spacing.xs },
    legendItem: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
    swatch: { width: 12, height: 12, borderRadius: 3 },
    legendText: { color: colors.text, fontSize: 12 },
    dot: { width: 9, height: 9, borderRadius: 2 },

    tableRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, borderTopWidth: 1, borderTopColor: colors.border, minHeight: 32 },
    tableName: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
    tableLabel: { flex: 1, minWidth: 0, color: colors.muted, fontSize: 12 },
    tableValue: { width: 64, textAlign: 'right', color: colors.text, fontSize: 13, fontWeight: '700', fontVariant: ['tabular-nums'] },
  });
}
