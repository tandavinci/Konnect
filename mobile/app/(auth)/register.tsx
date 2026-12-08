import React, { useState } from 'react';
import { View, Text, TextInput, TouchableOpacity, StyleSheet, KeyboardAvoidingView, Platform, ScrollView } from 'react-native';
import { Link, useRouter } from 'expo-router';
import { useAuth } from '../../src/context/AuthContext';
import { Fonts, Spacing, FontSize, BorderRadius } from '../../src/constants/theme';
import { makeStyles } from '../../src/constants/makeStyles';
import { useTheme } from '../../src/context/ThemeContext';
import { errorText } from '../../src/components/ErrorState';

export default function RegisterScreen() {
  const styles = useStyles();
  const { colors } = useTheme();
  const { register } = useAuth();
  const router = useRouter();
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async () => {
    if (!fullName.trim() || !email.trim() || !password.trim()) {
      setError('Fill in your name, email and password.');
      return;
    }
    if (password.length < 8) {
      setError('Use a password with at least 8 characters.');
      return;
    }
    setLoading(true);
    setError(null);
    try {
      await register(email.trim(), password, fullName.trim());
      router.replace('/onboarding');
    } catch (err: any) {
      setError(errorText(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <KeyboardAvoidingView style={styles.container} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        <View style={styles.header}>
          <Text style={styles.logo}>Konnect</Text>
          <Text style={styles.subtitle}>Create your crew profile.</Text>
        </View>
        <View style={styles.form}>
          <TextInput style={styles.input} placeholder="Full name" placeholderTextColor={colors.textMuted} value={fullName} onChangeText={setFullName} autoComplete="name" autoFocus returnKeyType="next" />
          <TextInput style={styles.input} placeholder="Email" placeholderTextColor={colors.textMuted} value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" autoComplete="email" returnKeyType="next" />
          <TextInput style={styles.input} placeholder="Password (8+ characters)" placeholderTextColor={colors.textMuted} value={password} onChangeText={setPassword} secureTextEntry autoComplete="new-password" returnKeyType="go" onSubmitEditing={handleSubmit} />
          {error && <Text style={styles.error}>{error}</Text>}
          <TouchableOpacity style={styles.button} onPress={handleSubmit} disabled={loading}>
            <Text style={styles.buttonText}>{loading ? 'Creating account...' : 'Sign up'}</Text>
          </TouchableOpacity>
        </View>
        <View style={styles.footer}>
          <Text style={styles.footerText}>Already have an account? </Text>
          <Link href="/(auth)/login" asChild>
            <TouchableOpacity>
              <Text style={styles.link}>Log in</Text>
            </TouchableOpacity>
          </Link>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const useStyles = makeStyles((c) => ({
  container: { flex: 1, backgroundColor: c.bg },
  scroll: { flexGrow: 1, justifyContent: 'center', padding: Spacing.xl },
  header: { marginBottom: Spacing.xxl },
  logo: { fontFamily: Fonts.displayBold, fontSize: 40, color: c.text },
  subtitle: { fontFamily: Fonts.ui, fontSize: FontSize.lg, color: c.textMuted, marginTop: Spacing.xs },
  form: { gap: Spacing.lg },
  input: { fontFamily: Fonts.ui, backgroundColor: c.surface, borderWidth: 1, borderColor: c.border, borderRadius: BorderRadius.md, padding: Spacing.lg, fontSize: FontSize.md, color: c.text },
  error: { fontFamily: Fonts.ui, color: c.error, fontSize: FontSize.sm },
  button: { backgroundColor: c.primary, borderRadius: BorderRadius.md, padding: Spacing.lg, alignItems: 'center' },
  buttonText: { fontFamily: Fonts.uiBold, color: c.onPrimary, fontSize: FontSize.lg },
  demo: { fontFamily: Fonts.ui, fontSize: FontSize.sm, color: c.textMuted, textAlign: 'center' },
  footer: { flexDirection: 'row', justifyContent: 'center', marginTop: Spacing.xxl },
  footerText: { fontFamily: Fonts.ui, color: c.textMuted, fontSize: FontSize.md },
  link: { fontFamily: Fonts.uiBold, color: c.link, fontSize: FontSize.md },
}));
