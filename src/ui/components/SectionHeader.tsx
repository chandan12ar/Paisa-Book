import { Text } from './Text';

export function SectionHeader({ title }: { title: string }) {
  return (
    <Text variant="footnote" tone="secondary" accessibilityRole="header" style={{ textTransform: 'uppercase', letterSpacing: 0.5, marginTop: 8 }}>
      {title}
    </Text>
  );
}
