import React, { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Slider from '@react-native-community/slider';
import { useTheme } from '../../theme/ThemeProvider';

type Props = {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  /** Sufixo exibido após o número, ex.: "%" ou " semanas". */
  unit?: string;
  disabled?: boolean;
  /** Chamado ao soltar o slider (evita recalcular a tela a cada pixel arrastado). */
  onChange: (value: number) => void;
};

/** Campo numérico com slider; o valor atual aparece ao lado do rótulo enquanto arrasta. */
export default function SliderField({ label, value, min, max, step = 1, unit = '', disabled, onChange }: Props) {
  const { theme } = useTheme();
  const { colors, typography, layout } = theme;
  const [dragging, setDragging] = useState<number | null>(null);
  const shown = dragging ?? value;
  const fixed = min >= max;
  // Arredonda ao passo: o slider nativo pode devolver frações (ex.: 59.999999).
  const snap = (v: number) => Math.min(max, Math.max(min, min + Math.round((v - min) / step) * step));
  return (
    <View style={styles.field}>
      <View style={styles.row}>
        <Text style={[typography.caption, styles.label, { color: colors.muted }]}>{label}</Text>
        <Text style={[typography.caption, styles.value, { color: colors.accent }]}>{shown}{unit}</Text>
      </View>
      {!fixed && <Slider
        style={{ height: layout.minTouchTarget }}
        value={value}
        minimumValue={min}
        maximumValue={max}
        step={step}
        disabled={disabled}
        tapToSeek
        minimumTrackTintColor={colors.accent}
        maximumTrackTintColor={colors.controlBorder}
        thumbTintColor={colors.accent}
        accessibilityLabel={label}
        accessibilityValue={{ min, max, now: shown, text: `${shown}${unit}` }}
        onValueChange={v => setDragging(snap(v))}
        onSlidingComplete={v => { const n = snap(v); setDragging(null); if (n !== value) onChange(n); }}
      />}
    </View>
  );
}

const styles = StyleSheet.create({
  field: { marginBottom: 4 },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', gap: 8 },
  label: { flexShrink: 1 },
  value: { fontWeight: '700', fontVariant: ['tabular-nums'] },
});
