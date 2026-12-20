import React, { useEffect, useState } from 'react';
import ForgeReconciler, {
  Text,
  Heading,
  Stack,
  Box,
  Badge,
  Button,
  SectionMessage,
  Inline
} from '@forge/react';
import { invoke } from '@forge/bridge';

const App = () => {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [commenting, setCommenting] = useState(false);
  const [statusMsg, setStatusMsg] = useState(null);
  const [error, setError] = useState(null);

  const runAnalysis = async () => {
    setLoading(true);
    setError(null);
    setStatusMsg(null);
    try {
      const result = await invoke('analyzeIssue');
      if (result?.error) setError(result.error);
      else setData(result);
    } catch (e) {
      setError(e.message || 'Analiz sırasında hata oluştu.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    runAnalysis();
  }, []);

  const handlePostComment = async () => {
    if (!data) return;
    setCommenting(true);
    setError(null);
    try {
      const summary =
        data.conflicts.length > 0
          ? `Conflicts: ${data.conflicts.map((c) => c.id).join(', ')}.`
          : 'No major ADR conflicts found.';
      await invoke('postWarningComment', {
        driftScore: data.driftScore,
        level: data.level,
        summary
      });
      setStatusMsg('DriftShield uyarı yorumu Jira görevine eklendi.');
    } catch (e) {
      setError(e.message || 'Yorum eklenemedi.');
    } finally {
      setCommenting(false);
    }
  };

  if (loading) return <Text>DriftShield analizi çalışıyor...</Text>;
  if (error) {
    return (
      <SectionMessage title="Hata" appearance="error">
        <Text>{error}</Text>
      </SectionMessage>
    );
  }
  if (!data) return <Text>Veri bulunamadı.</Text>;

  const badgeAppearance =
    data.level === 'HIGH' ? 'removed' : data.level === 'MEDIUM' ? 'moved' : 'added';

  return (
    <Stack space="space.150">
      <Inline space="space.100" alignBlock="center">
        <Heading as="h3">DriftShield Forge</Heading>
        <Badge appearance={badgeAppearance}>
          {data.level} RISK · {data.driftScore}/100
        </Badge>
      </Inline>

      <Text>
        İncelenen Görev: {data.issueKey} — {data.summary}
      </Text>

      {data.conflicts.length === 0 ? (
        <SectionMessage title="Uyumlu Görünüyor" appearance="success">
          <Text>Mevcut mimari kararlarla belirgin bir çelişki bulunmadı.</Text>
        </SectionMessage>
      ) : (
        <Stack space="space.100">
          {data.conflicts.map((c) => (
            <Box key={c.id} padding="space.100">
              <Text>
                **{c.id}: {c.title}** — {c.conflictHint} (Eşleşen kelimeler:{' '}
                {c.hitKeywords.join(', ')})
              </Text>
              <Text>Kural: {c.rule}</Text>
            </Box>
          ))}
        </Stack>
      )}

      {statusMsg && (
        <SectionMessage title="Tamamlandı" appearance="success">
          <Text>{statusMsg}</Text>
        </SectionMessage>
      )}

      <Inline space="space.100">
        <Button appearance="primary" onClick={handlePostComment} isDisabled={commenting}>
          {commenting ? 'Gönderiliyor...' : 'Jira Yorumu Ekle'}
        </Button>
        <Button onClick={runAnalysis}>Yeniden Analiz Et</Button>
      </Inline>
    </Stack>
  );
};

ForgeReconciler.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);