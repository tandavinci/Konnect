import React, { useState } from 'react';
import { View, Text, TextInput, TouchableOpacity, StyleSheet, KeyboardAvoidingView, Platform, ScrollView } from 'react-native';
import { Link, useRouter } from 'expo-router';
import { useAuth } from '../../src/context/AuthContext';
import { Colors, Fonts, Spacing, FontSize, BorderRadius } from '../../src/constants/theme';
import { errorText } from '../../src/components/ErrorState';

export default function LoginScreen() {
  const { login } = useAuth();
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async () => {
    if (!email.trim() || !password.trim()) {
      setError('Enter your email and password.');
      return;
    }
    setLoading(true);
    setError(null);
    try {
      await login(email.trim(), password);
      router.replace('/(tabs)/feed');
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
          <Text style={styles.subtitle}>Log in to find crew and jobs.</Text>
        </View>
        <View style={styles.form}>
          <TextInput style={styles.input} placeholder="Email" placeholderTextColor={Colors.textSecondary} value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" autoComplete="email" returnKeyType="next" autoFocus />
          <TextInput style={styles.input} placeholder="Password" placeholderTextColor={Colors.textSecondary} value={password} onChangeText={setPassword} secureTextEntry autoComplete="password" returnKeyType="go" onSubmitEditing={handleSubmit} />
          {error && <Text style={styles.error}>{error}</Text>}
          <TouchableOpacity style={styles.button} onPress={handleSubmit} disabled={loading}>
            <Text style={styles.buttonText}>{loading ? 'Logging in...' : 'Log in'}</Text>
          </TouchableOpacity>
          <Text style={styles.demo}>Demo: dop@demo.com / demo123456</Text>
        </View>
        <View style={styles.footer}>
          <Text style={styles.footerText}>No account yet? </Text>
          <Link href="/(auth)/register" asChild>
            <TouchableOpacity>
              <Text style={styles.link}>Sign up</Text>
            </TouchableOpacity>
          </Link>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  scroll: { flexGrow: 1, justifyContent: 'center', padding: Spacing.xl },
  header: { marginBottom: Spacing.xxl },
  logo: { fontFamily: Fonts.displayBold, fontSize: 40, color: Colors.textPrimary },
  subtitle: { fontFamily: Fonts.ui, fontSize: FontSize.lg, color: Colors.textSecondary, marginTop: Spacing.xs },
  form: { gap: Spacing.lg },
  input: { fontFamily: Fonts.ui, backgroundColor: Colors.surface, borderWidth: 1, borderColor: Colors.border, borderRadius: BorderRadius.md, padding: Spacing.lg, fontSize: FontSize.md, color: Colors.textPrimary },
  error: { fontFamily: Fonts.ui, color: Colors.error, fontSize: FontSize.sm },
  button: { backgroundColor: Colors.primary, borderRadius: BorderRadius.md, padding: Spacing.lg, alignItems: 'center' },
  buttonText: { fontFamily: Fonts.uiBold, color: Colors.onPrimary, fontSize: FontSize.lg },
  demo: { fontFamily: Fonts.ui, fontSize: FontSize.sm, color: Colors.textSecondary, textAlign: 'center' },
  footer: { flexDirection: 'row', justifyContent: 'center', marginTop: Spacing.xxl },
  footerText: { fontFamily: Fonts.ui, color: Colors.textSecondary, fontSize: FontSize.md },
  link: { fontFamily: Fonts.uiBold, color: Colors.primary, fontSize: FontSize.md },
});
