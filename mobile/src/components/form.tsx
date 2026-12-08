import React, { useState } from 'react';
import { View, Text, TextInput, TouchableOpacity, StyleSheet, TextInputProps } from 'react-native';
import { Colors, Fonts, Spacing, FontSize, BorderRadius } from '../constants/theme';

// Structured form controls shared by onboarding, profile editor and crew call forms.

export function Label({ children, hint }: { children: React.ReactNode; hint?: string }) {
  return (
    <View style={styles.labelWrap}>
      <Text style={styles.label}>{children}</Text>
      {hint ? <Text style={styles.hint}>{hint}</Text> : null}
    </View>
  );
}

export function Field({ label, hint, error, ...props }: TextInputProps & { label: string; hint?: string; error?: string | null }) {
  return (
    <View style={styles.field}>
      <Label hint={hint}>{label}</Label>
      <TextInput
        placeholderTextColor={Colors.textSecondary}
        {...props}
        style={[styles.input, props.multiline && { minHeight: 80, textAlignVertical: 'top' }, error ? styles.inputError : null]}
      />
      {error ? <Text style={styles.error}>{error}</Text> : null}
    </View>
  );
}

export function Button({ title, onPress, disabled, busy, kind = 'primary' }: { title: string; onPress: () => void; disabled?: boolean; busy?: boolean; kind?: 'primary' | 'plain' | 'danger' }) {
  const off = disabled || busy;
  return (
    <TouchableOpacity
      style={[styles.btn, kind === 'primary' && styles.btnPrimary, kind !== 'primary' && styles.btnPlain, off && { opacity: 0.45 }]}
      onPress={onPress}
      disabled={off}
      activeOpacity={0.7}
    >
      <Text style={[styles.btnText, kind === 'primary' && { color: Colors.onPrimary }, kind === 'danger' && { color: Colors.error }]}>
        {busy ? 'Working...' : title}
      </Text>
    </TouchableOpacity>
  );
}

export function Chip({ label, selected, onPress, onRemove }: { label: string; selected?: boolean; onPress?: () => void; onRemove?: () => void }) {
  return (
    <TouchableOpacity
      style={[styles.chip, selected && styles.chipOn]}
      onPress={onRemove || onPress}
      activeOpacity={0.7}
      accessibilityRole="button"
      accessibilityLabel={onRemove ? `Remove ${label}` : label}
    >
      <Text style={[styles.chipText, selected && { color: Colors.onPrimary }]}>{label}{onRemove ? '  x' : ''}</Text>
    </TouchableOpacity>
  );
}

export function Segmented<T extends string>({ options, value, onChange }: { options: { value: T; label: string }[]; value: T; onChange: (v: T) => void }) {
  return (
    <View style={styles.segmented}>
      {options.map((o, i) => (
        <TouchableOpacity
          key={o.value}
          style={[styles.segment, i > 0 && { borderLeftWidth: 1, borderLeftColor: Colors.border }, o.value === value && styles.segmentOn]}
          onPress={() => onChange(o.value)}
          activeOpacity={0.7}
        >
          <Text style={[styles.segmentText, o.value === value && { color: Colors.onPrimary }]}>{o.label}</Text>
        </TouchableOpacity>
      ))}
    </View>
  );
}

export function Stepper({ label, value, onChange, step, min, max, format }: { label: string; value: number; onChange: (v: number) => void; step: number; min: number; max: number; format?: (v: number) => string }) {
  const clamp = (n: number) => Math.min(max, Math.max(min, n));
  return (
    <View style={styles.field}>
      <Label>{label}</Label>
      <View style={styles.stepper}>
        <TouchableOpacity style={styles.stepBtn} onPress={() => onChange(clamp(value - step))} accessibilityLabel={`Decrease ${label}`}>
          <Text style={styles.stepBtnText}>-</Text>
        </TouchableOpacity>
        <Text style={styles.stepValue}>{format ? format(value) : String(value)}</Text>
        <TouchableOpacity style={styles.stepBtn} onPress={() => onChange(clamp(value + step))} accessibilityLabel={`Increase ${label}`}>
          <Text style={styles.stepBtnText}>+</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

export function Toggle({ label, help, value, onChange }: { label: string; help?: string; value: boolean; onChange: (v: boolean) => void }) {
  return (
    <TouchableOpacity style={styles.toggleRow} onPress={() => onChange(!value)} activeOpacity={0.7} accessibilityRole="switch" accessibilityState={{ checked: value }}>
      <View style={{ flex: 1, paddingRight: Spacing.md }}>
        <Text style={styles.toggleLabel}>{label}</Text>
        {help ? <Text style={styles.hint}>{help}</Text> : null}
      </View>
      <View style={[styles.track, value && styles.trackOn]}>
        <View style={[styles.knob, value && styles.knobOn]} />
      </View>
    </TouchableOpacity>
  );
}

// Tag list with an add box. Used for required skills and gear on a crew call.
export function TagEditor({ label, tags, onChange, placeholder, suggestions }: { label: string; tags: string[]; onChange: (t: string[]) => void; placeholder: string; suggestions?: string[] }) {
  const [draft, setDraft] = useState('');
  const add = (raw: string) => {
    const v = raw.trim();
    if (!v || tags.some((t) => t.toLowerCase() === v.toLowerCase()) || tags.length >= 30) return;
    onChange([...tags, v]);
    setDraft('');
  };
  const open = (suggestions || []).filter((s) => !tags.some((t) => t.toLowerCase() === s.toLowerCase()));
  return (
    <View style={styles.field}>
      <Label>{label}</Label>
      <View style={styles.chipWrap}>
        {tags.map((t) => <Chip key={t} label={t} selected onRemove={() => onChange(tags.filter((x) => x !== t))} />)}
      </View>
      <View style={styles.addRow}>
        <TextInput
          style={[styles.input, { flex: 1, marginBottom: 0 }]}
          value={draft}
          onChangeText={setDraft}
          placeholder={placeholder}
          placeholderTextColor={Colors.textSecondary}
          onSubmitEditing={() => add(draft)}
          returnKeyType="done"
        />
        <TouchableOpacity style={styles.addBtn} onPress={() => add(draft)} activeOpacity={0.7}>
          <Text style={styles.addBtnText}>Add</Text>
        </TouchableOpacity>
      </View>
      {open.length > 0 && (
        <View style={[styles.chipWrap, { marginTop: Spacing.sm }]}>
          {open.slice(0, 8).map((s) => <Chip key={s} label={s} onPress={() => add(s)} />)}
        </View>
      )}
    </View>
  );
}

export function SectionTitle({ children }: { children: React.ReactNode }) {
  return <Text style={styles.sectionTitle}>{children}</Text>;
}

const styles = StyleSheet.create({
  labelWrap: { marginBottom: Spacing.xs },
  label: { fontFamily: Fonts.uiMedium, fontSize: FontSize.sm, color: Colors.textSecondary },
  hint: { fontFamily: Fonts.ui, fontSize: FontSize.xs, color: Colors.textSecondary, marginTop: 2 },
  field: { marginBottom: Spacing.lg },
  input: { fontFamily: Fonts.ui, backgroundColor: Colors.surface, borderWidth: 1, borderColor: Colors.border, borderRadius: BorderRadius.md, padding: Spacing.md, color: Colors.textPrimary, fontSize: FontSize.md },
  inputError: { borderColor: Colors.error },
  error: { fontFamily: Fonts.ui, color: Colors.error, fontSize: FontSize.sm, marginTop: Spacing.xs },
  btn: { borderRadius: BorderRadius.md, paddingVertical: Spacing.md, paddingHorizontal: Spacing.lg, alignItems: 'center' },
  btnPrimary: { backgroundColor: Colors.primary },
  btnPlain: { borderWidth: 1, borderColor: Colors.border },
  btnText: { fontFamily: Fonts.uiBold, fontSize: FontSize.md, color: Colors.textPrimary },
  chip: { borderWidth: 1, borderColor: Colors.border, borderRadius: BorderRadius.md, paddingHorizontal: Spacing.md, paddingVertical: 6, marginRight: Spacing.sm, marginBottom: Spacing.sm },
  chipOn: { backgroundColor: Colors.primary, borderColor: Colors.primary },
  chipText: { fontFamily: Fonts.uiMedium, fontSize: FontSize.sm, color: Colors.textPrimary },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap' },
  segmented: { flexDirection: 'row', borderWidth: 1, borderColor: Colors.border, borderRadius: BorderRadius.md, overflow: 'hidden' },
  segment: { flex: 1, paddingVertical: Spacing.md, alignItems: 'center' },
  segmentOn: { backgroundColor: Colors.primary },
  segmentText: { fontFamily: Fonts.uiMedium, fontSize: FontSize.sm, color: Colors.textPrimary },
  stepper: { flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderColor: Colors.border, borderRadius: BorderRadius.md },
  stepBtn: { width: 48, height: 44, alignItems: 'center', justifyContent: 'center' },
  stepBtnText: { fontFamily: Fonts.uiBold, fontSize: FontSize.xxl, color: Colors.textPrimary },
  stepValue: { flex: 1, textAlign: 'center', fontFamily: Fonts.uiMedium, fontSize: FontSize.lg, color: Colors.textPrimary },
  toggleRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: Spacing.md },
  toggleLabel: { fontFamily: Fonts.uiMedium, fontSize: FontSize.md, color: Colors.textPrimary },
  track: { width: 46, height: 26, borderRadius: 13, backgroundColor: Colors.surfaceLight, borderWidth: 1, borderColor: Colors.border, justifyContent: 'center' },
  trackOn: { backgroundColor: Colors.primary, borderColor: Colors.primary },
  knob: { width: 18, height: 18, borderRadius: 9, backgroundColor: Colors.textSecondary, marginLeft: 3 },
  knobOn: { backgroundColor: Colors.onPrimary, marginLeft: 23 },
  addRow: { flexDirection: 'row', alignItems: 'center', marginTop: Spacing.xs },
  addBtn: { marginLeft: Spacing.sm, paddingHorizontal: Spacing.lg, paddingVertical: Spacing.md, borderWidth: 1, borderColor: Colors.border, borderRadius: BorderRadius.md },
  addBtnText: { fontFamily: Fonts.uiMedium, color: Colors.textPrimary, fontSize: FontSize.md },
  sectionTitle: { fontFamily: Fonts.uiBold, fontSize: 10, letterSpacing: 1, color: Colors.textSecondary, marginBottom: Spacing.md },
});
