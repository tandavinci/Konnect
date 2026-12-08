import { useMemo } from 'react';
import { StyleSheet } from 'react-native';
import { ThemeColors } from './theme';
import { useTheme } from '../context/ThemeContext';

/**
 * Build a StyleSheet from the current theme colours.
 *   const useStyles = makeStyles((c) => ({ wrap: { backgroundColor: c.bg } }));
 *   const styles = useStyles();   // inside the component
 */
export function makeStyles<T extends StyleSheet.NamedStyles<T> | StyleSheet.NamedStyles<any>>(
  factory: (c: ThemeColors) => T & StyleSheet.NamedStyles<any>
): () => T {
  return function useStyles(): T {
    const { colors } = useTheme();
    return useMemo(() => StyleSheet.create(factory(colors)), [colors]);
  };
}
