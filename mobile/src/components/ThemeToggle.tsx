import React from 'react';
import { View, Text, TouchableOpacity } from 'react-native';
import { Fonts, FontSize, Spacing, BorderRadius } from '../constants/theme';
import { makeStyles } from '../constants/makeStyles';
import { ThemePreference, useTheme } from '../context/ThemeContext';

const OPTIONS: { value: ThemePreference; label: string }[] = [
  { value: 'system', label: 'System' },
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
];

export function ThemeToggle() {
  const styles = useStyles();
  const { preference, setPreference } = useTheme();
  return (
    <View>
      <Text style={styles.label}>Theme</Text>
      <View style={styles.group} accessibilityRole="radiogroup">
        {OPTIONS.map((o, i) => {
          const active = preference === o.value;
          return (
            <TouchableOpacity
              key={o.value}
              style={[styles.option, i > 0 && styles.divider, active && styles.active]}
              onPress={() => setPreference(o.value)}
              accessibilityRole="radio"
              accessibilityState={{ checked: active }}
            >
              <Text style={[styles.optionText, active && styles.activeText]}>{o.label}</Text>
            </TouchableOpacity>
          );
        })}
      </View>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  label: { fontFamily: Fonts.uiMedium, fontSize: FontSize.sm, color: c.textMuted, marginBottom: Spacing.sm },
  group: { flexDirection: 'row', borderWidth: 1, borderColor: c.borderStrong, borderRadius: BorderRadius.md, overflow: 'hidden', alignSelf: 'flex-start' },
  option: { paddingVertical: Spacing.sm, paddingHorizontal: Spacing.lg },
  divider: { borderLeftWidth: 1, borderLeftColor: c.borderStrong },
  active: { backgroundColor: c.navy },
  optionText: { fontFamily: Fonts.uiMedium, fontSize: FontSize.sm, color: c.text },
  activeText: { color: c.onNavy },
}));
