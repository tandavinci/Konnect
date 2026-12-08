import React, { useState } from 'react';
import { View, Text, ScrollView, Image, TouchableOpacity } from 'react-native';
import { useRouter } from 'expo-router';
import * as ImagePicker from 'expo-image-picker';
import { api } from '../src/lib/api';
import { Fonts, FontSize, Spacing } from '../src/constants/theme';
import { makeStyles } from '../src/constants/makeStyles';
import { ScreenHeader } from '../src/components/ScreenHeader';
import { Button, Field, Label } from '../src/components/form';
import { InterestChips } from '../src/components/InterestChips';
import { errorText } from '../src/components/ErrorState';

const MAX_IMAGES = 4;

/** New post: structured fields only (text, chips, up to 4 photos, one link). */
export default function ComposePostScreen() {
  const styles = useStyles();
  const router = useRouter();
  const [body, setBody] = useState('');
  const [link, setLink] = useState('');
  const [tags, setTags] = useState<number[]>([]);
  const [images, setImages] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ready = body.trim().length > 0 && tags.length >= 1 && tags.length <= 5;

  async function pick() {
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      allowsMultipleSelection: true,
      selectionLimit: MAX_IMAGES - images.length,
      quality: 0.8,
    });
    if (!res.canceled) setImages([...images, ...res.assets.map((a) => a.uri)].slice(0, MAX_IMAGES));
  }

  async function submit() {
    setBusy(true);
    setError(null);
    try {
      await api.createPost({ body: body.trim(), interestIds: tags, linkUrl: link.trim() || undefined, imageUris: images });
      router.back();
    } catch (err) {
      setError(errorText(err));
      setBusy(false);
    }
  }

  return (
    <View style={styles.container}>
      <ScreenHeader title="New post" />
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <Field label="What did you work on?" value={body} onChangeText={setBody} multiline maxLength={2000} placeholder="A scene you lit, a cut you finished, a day on set" />
        <Label>{`Photos (up to ${MAX_IMAGES}, 5 MB each)`}</Label>
        <View style={styles.thumbs}>
          {images.map((uri) => (
            <TouchableOpacity key={uri} onPress={() => setImages(images.filter((u) => u !== uri))} accessibilityLabel="Remove photo">
              <Image source={{ uri }} style={styles.thumb} />
            </TouchableOpacity>
          ))}
        </View>
        <Button title="Add photos" kind="plain" onPress={pick} disabled={images.length >= MAX_IMAGES} />
        <Field label="Link (optional, https only)" value={link} onChangeText={setLink} autoCapitalize="none" autoCorrect={false} keyboardType="url" placeholder="https://vimeo.com/..." maxLength={500} />
        <Label>Tag 1 to 5 interests so the right people see it</Label>
        <InterestChips selected={tags} onChange={setTags} max={5} />
        {error ? <Text style={styles.error}>{error}</Text> : null}
        <Button title="Post" onPress={submit} busy={busy} disabled={!ready} />
      </ScrollView>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  container: { flex: 1, backgroundColor: c.bg },
  content: { padding: Spacing.lg, paddingBottom: 60 },
  thumbs: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm, marginBottom: Spacing.sm },
  thumb: { width: 72, height: 72, backgroundColor: c.surface2 },
  error: { fontFamily: Fonts.ui, color: c.error, fontSize: FontSize.sm, marginVertical: Spacing.md },
}));
