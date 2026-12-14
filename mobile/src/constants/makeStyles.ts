import { useMemo } from 'react';
import { StyleSheet, ViewStyle, TextStyle, ImageStyle } from 'react-native';
import { ThemeColors } from './theme';
import { useTheme } from '../context/ThemeContext';

/**
 * Build a StyleSheet from the current theme colours.
 *   const useStyles = makeStyles((c) => ({ wrap: { backgroundColor: c.bg } }));
 *   const styles = useStyles();   // inside the component
 */
type NamedStyles<T> = { [P in keyof T]: ViewStyle | TextStyle | ImageStyle };

export function makeStyles<T extends NamedStyles<T> | NamedStyles<any>>(
  factory: (c: ThemeColors) => T & NamedStyles<any>
): () => T {
  return function useStyles(): T {
    const { colors } = useTheme();
    return useMemo(() => StyleSheet.create(factory(colors)), [colors]);
  };
}
