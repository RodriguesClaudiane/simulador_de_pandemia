import React, { useEffect, useMemo, useState } from 'react';
import { View, Text, Pressable, StyleSheet, type LayoutChangeEvent } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import type { SimulationResult, ScenarioResult } from '../simulation/simulationEngine';
import type { Theme } from '../theme/theme';
import { useTheme } from '../theme/ThemeProvider';
import SegmentedControl from './ui/SegmentedControl';
import Timeline from './ui/Timeline';
import { buildGridPaths, MAX_DISPLAY_CELLS } from './gridPaths';

const S = 0, I = 2, D = 4;
const names = ['Suscetíveis', 'Expostos', 'Infectados', 'Recuperados', 'Óbitos'];
const fmt = (n: number) => n.toLocaleString('pt-BR');
const ZOOMS = ['1', '2', '4', '8'] as const;
type Zoom = typeof ZOOMS[number];
const SPEEDS = { normal: 700, fast: 300 } as const;
type Speed = keyof typeof SPEEDS;
/** Abaixo disso a grade fica ilegível: em telas muito baixas é melhor rolar. */
const MIN_GRID = 110;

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
function Grid({ frame, width, zoom, border, size, label }: { frame: Uint8Array; width: number; zoom: number; border: string; size: number; label: string }) {
  const { styles, palette } = useSpatialTheme();
  const { paths, cols, rows } = useMemo(() => buildGridPaths(frame, width, zoom), [frame, width, zoom]);
  return <View style={[styles.grid, { borderColor: border, width: size, height: size }]} accessible accessibilityRole="image" accessibilityLabel={label}>
    <Svg width="100%" height="100%" viewBox={`0 0 ${cols} ${rows}`} preserveAspectRatio="xMidYMid meet">
      {paths.map((d, i) => d ? <Path key={i} d={d} fill={palette[i]} /> : null)}
    </Svg>
  </View>;
}

function ScenarioTitle({ id, label, color }: { id: 'A' | 'B'; label: string; color: string }) {
  const { styles, theme } = useSpatialTheme();
  return <View style={styles.panelHeader}>
    <View style={[styles.badge, { backgroundColor: color }]}><Text style={[styles.badgeText, { color: theme.colors.background }]}>{id}</Text></View>
    <Text style={[styles.panelTitle, { color }]} numberOfLines={2}>{label}</Text>
  </View>;
}

/** Infectados e óbitos da semana; no cenário B, também a diferença para o A. */
function ScenarioStats({ counts, reference }: { counts: number[]; reference?: number[] }) {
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
  return <View style={styles.stats}>{stat(I, 'Infectados')}{stat(D, 'Óbitos')}</View>;
}

type Props = {
  result: SimulationResult; labelA: string; labelB: string;
  /** Altura visível na tela; o quadro principal ajusta as grades para caber nela. */
  availableHeight: number;
};
export default function SpatialSimulation({ result, labelA, labelB, availableHeight }: Props) {
  const { styles, palette, theme } = useSpatialTheme();
  const [rowWidth, setRowWidth] = useState(0);
  const [aboveHeight, setAboveHeight] = useState(0);
  const [belowHeight, setBelowHeight] = useState(0);
  const onHeight = (set: (n: number) => void) => (e: LayoutChangeEvent) => set(e.nativeEvent.layout.height);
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
  // Grades quadradas, lado a lado: o maior tamanho que cabe na largura e na altura que sobra.
  const { spacing } = theme;
  const chrome = aboveHeight + belowHeight + 2 * (spacing.sm + 1) + 2 * spacing.sm;
  const byWidth = Math.floor((rowWidth - spacing.sm) / 2);
  const gridSize = Math.max(0, Math.min(byWidth, Math.max(MIN_GRID, Math.floor(availableHeight - chrome))));
  const measured = rowWidth > 0 && aboveHeight > 0 && belowHeight > 0;
  const gridLabel = (id: string, label: string, counts: number[]) => `Cenário ${id}, ${label}: ${fmt(counts[I])} infectados e ${fmt(counts[D])} óbitos`;
  const seek = (n: number) => { setPlaying(false); setWeek(Math.max(0, Math.min(n, last))); };
  const togglePlay = () => { if (!isPlaying && index === last) setWeek(0); setPlaying(!isPlaying); };
  const button = (label: string, action: () => void, opts: { disabled?: boolean; primary?: boolean; a11y?: string } = {}) =>
    <Pressable accessibilityRole="button" accessibilityLabel={opts.a11y ?? label} accessibilityState={{ disabled: !!opts.disabled }} disabled={opts.disabled} onPress={action}
      style={({ pressed }) => [styles.button, opts.primary && styles.primary, opts.disabled && styles.disabled, pressed && styles.pressed]}>
      <Text style={[styles.buttonText, opts.primary && { color: theme.colors.onPrimary }]}>{label}</Text>
    </Pressable>;

  return <View style={styles.container}>
    {/* Quadro principal: controles, velocidade, grades e legenda visíveis sem rolar */}
    <View style={styles.main}>
      <View style={styles.section} onLayout={onHeight(setAboveHeight)}>
        <View style={styles.playerHeader}>
          <View style={styles.week}>
            <Text accessibilityLiveRegion="polite" style={styles.weekText}>Semana <Text style={styles.weekNumber}>{index}</Text> de {last}</Text>
            <Text style={styles.status}>{index === 0 ? 'Início do surto' : index === last ? 'Fim da simulação' : isPlaying ? 'Reproduzindo…' : 'Pausado'}</Text>
          </View>
          <View style={styles.speed} accessibilityLabel="Velocidade da reprodução">
            <SegmentedControl options={[{ label: 'Normal', value: 'normal' }, { label: 'Rápida', value: 'fast' }] as const} value={speed} onChange={setSpeed} />
          </View>
        </View>
        <Timeline index={index} last={last} onSeek={seek} />
        <View style={styles.row}>
          {button('⏮', () => seek(0), { disabled: index === 0, a11y: 'Ir para o início' })}
          {button('‹', () => seek(index - 1), { disabled: index === 0, a11y: 'Semana anterior' })}
          {button(isPlaying ? '❚❚ Pausar' : '▶ Reproduzir', togglePlay, { disabled: last === 0, primary: true })}
          {button('›', () => seek(index + 1), { disabled: index === last, a11y: 'Próxima semana' })}
          {button('⏭', () => seek(last), { disabled: index === last, a11y: 'Ir para o final' })}
        </View>
        <View style={styles.columns}>
          <ScenarioTitle id="A" label={labelA} color={theme.scenarioColors.a} />
          <ScenarioTitle id="B" label={labelB} color={theme.scenarioColors.b} />
        </View>
      </View>

      <View style={styles.columns} onLayout={e => setRowWidth(e.nativeEvent.layout.width)}>
        {measured && <>
          <View style={styles.gridColumn}><Grid frame={fa} width={a.spatial.width} zoom={Number(zoom)} border={theme.scenarioColors.a} size={gridSize} label={gridLabel('A', labelA, countsA)} /></View>
          <View style={styles.gridColumn}><Grid frame={fb} width={b.spatial.width} zoom={Number(zoom)} border={theme.scenarioColors.b} size={gridSize} label={gridLabel('B', labelB, countsB)} /></View>
        </>}
      </View>

      <View style={styles.section} onLayout={onHeight(setBelowHeight)}>
        <View style={styles.columns}>
          <ScenarioStats counts={countsA} />
          <ScenarioStats counts={countsB} reference={countsA} />
        </View>
        <View style={styles.legend}>
          {names.map((name, i) => <View key={name} style={styles.legendItem}><View style={[styles.swatch, { backgroundColor: palette[i] }]} /><Text style={styles.legendText}>{name}</Text></View>)}
        </View>
      </View>
    </View>

    <Text style={styles.caption}>{block > 1
      ? `Nesta ampliação, cada quadrado agrupa ${block}×${block} habitantes e mostra o estado mais grave entre eles (${fmt(fa.length)} habitantes no total). Amplie para ver cada pessoa.`
      : `Cada quadrado é um habitante (${fmt(fa.length)} no total).`} Grades simuladas, não mapas geográficos.</Text>

    {/* Visualização */}
    <View style={styles.card}>
      <Text style={styles.heading}>Ampliação central</Text>
      <SegmentedControl options={ZOOMS.map(z => ({ label: `${z}×`, value: z }))} value={zoom} onChange={setZoom} />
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

    main: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: radius.lg, padding: spacing.sm, gap: spacing.sm },
    section: { gap: spacing.xs },
    playerHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: spacing.sm },
    week: { flex: 1, minWidth: 0 },
    status: { color: colors.muted, fontSize: 11, lineHeight: 14 },
    speed: { width: 184 },
    weekText: { color: colors.muted, fontSize: 14, fontWeight: '600' },
    weekNumber: { color: colors.text, fontSize: 22, fontWeight: '700', fontVariant: ['tabular-nums'] },
    row: { flexDirection: 'row', gap: spacing.xs },
    button: { flex: 1, minHeight: layout.minTouchTarget, justifyContent: 'center', alignItems: 'center', backgroundColor: colors.control, borderWidth: 1, borderColor: colors.controlBorder, borderRadius: radius.md, paddingHorizontal: spacing.xs },
    primary: { flex: 2.4, backgroundColor: colors.primary, borderColor: colors.primary },
    pressed: { opacity: 0.75 },
    disabled: { opacity: 0.35 },
    buttonText: { color: colors.text, fontSize: 14, fontWeight: '700', textAlign: 'center' },

    columns: { flexDirection: 'row', gap: spacing.sm },
    gridColumn: { flex: 1, minWidth: 0, alignItems: 'center' },
    panelHeader: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: spacing.xs, minHeight: 36 },
    badge: { width: 22, height: 22, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
    badgeText: { fontSize: 12, fontWeight: '800' },
    panelTitle: { flex: 1, fontSize: 13, lineHeight: 17, fontWeight: '700' },
    grid: { backgroundColor: colors.background, borderRadius: radius.sm, borderWidth: 2, overflow: 'hidden' },
    stats: { flex: 1, minWidth: 0, flexDirection: 'row', gap: spacing.xs },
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
