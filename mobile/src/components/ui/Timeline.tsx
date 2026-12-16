import React, { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import type { Theme } from '../../theme/theme';
import { useTheme } from '../../theme/ThemeProvider';

/** Draggable timeline: tap or drag anywhere on the bar to jump to a week. */
export default function Timeline({ index, last, onSeek, first = 0 }: {
  index: number; last: number; onSeek: (n: number) => void;
  /** Número da semana na posição 0 (a simulação começa na 0; os gráficos, na 1). */
  first?: number;
}) {
  const { theme } = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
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
    accessibilityValue={{ min: first, max: last + first, now: index + first, text: `Semana ${index + first} de ${last + first}` }}
    accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
    onAccessibilityAction={e => onSeek(index + (e.nativeEvent.actionName === 'increment' ? 1 : -1))}
  >
    <View pointerEvents="none" style={styles.track}>
      <View style={[styles.fill, { width: `${pct}%` as `${number}%` }]} />
    </View>
    <View pointerEvents="none" style={[styles.thumb, { left: `${pct}%` as `${number}%` }]} />
  </View>;
}

function createStyles({ colors, radius }: Theme) {
  return StyleSheet.create({
    timeline: { height: 32, justifyContent: 'center' },
    track: { height: 6, backgroundColor: colors.control, borderRadius: radius.pill, overflow: 'hidden' },
    fill: { height: 6, backgroundColor: colors.accent },
    thumb: { position: 'absolute', width: 18, height: 18, marginLeft: -9, borderRadius: 9, backgroundColor: colors.accent, borderWidth: 3, borderColor: colors.surface },
  });
}
