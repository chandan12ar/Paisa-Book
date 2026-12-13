import { Fragment } from 'react';
import { PixelRatio, Pressable, useWindowDimensions, View } from 'react-native';

import type { CategoryRow } from '../../data/repos/categories';
import { Text } from '../../ui/components';
import { CategoryIcon, Icon, IconTile } from '../../ui/icons';
import { useTheme } from '../../ui/theme';

/** One tile in a picker grid: a category (or a plain action like "More") with its icon over its name. */
export interface GridTile {
  key: string;
  label: string;
  /** Drawn with the category's own icon and colour. */
  category?: { id: string; name?: string | null; color?: string | null } | null;
  /** Used when there is no category (an action tile such as "More"). */
  icon?: string;
  selected?: boolean;
  onPress: () => void;
  accessibilityLabel?: string;
  accessibilityHint?: string;
}

/** 4 columns; 3 on narrow phones or with large text, so names keep room for two lines. */
export function useGridColumns(): number {
  const { width } = useWindowDimensions();
  const scale = PixelRatio.getFontScale();
  return width < 360 || scale > 1.25 ? 3 : 4;
}

/**
 * Aligned picker grid: every tile in a row has the same width and height (rows are padded with empty
 * cells), the icon sits on top and the name below on up to two centred lines. Selected: accent border,
 * tinted fill and a check badge, so colour is never the only cue.
 */
export function TileGrid({
  tiles,
  compact = false,
  accessibilityLabel,
}: {
  tiles: readonly GridTile[];
  compact?: boolean;
  accessibilityLabel?: string;
}) {
  const t = useTheme();
  const cols = useGridColumns();
  const rows: GridTile[][] = [];
  for (let i = 0; i < tiles.length; i += cols) rows.push(tiles.slice(i, i + cols));
  return (
    <View accessibilityLabel={accessibilityLabel} style={{ gap: t.spacing.s2 }}>
      {rows.map((row, r) => (
        <View key={r} style={{ flexDirection: 'row', gap: t.spacing.s2 }}>
          {row.map((tile) => (
            <Tile key={tile.key} tile={tile} compact={compact} />
          ))}
          {Array.from({ length: cols - row.length }, (_, i) => (
            <View key={`pad${i}`} style={{ flex: 1 }} importantForAccessibility="no" />
          ))}
        </View>
      ))}
    </View>
  );
}

function Tile({ tile, compact }: { tile: GridTile; compact: boolean }) {
  const t = useTheme();
  const iconSize = compact ? 36 : 44;
  const selected = !!tile.selected;
  return (
    <Pressable
      onPress={tile.onPress}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      accessibilityLabel={tile.accessibilityLabel ?? tile.label}
      accessibilityHint={tile.accessibilityHint}
      style={({ pressed }) => ({
        flex: 1,
        minHeight: compact ? 80 : 96,
        alignItems: 'center',
        justifyContent: 'flex-start',
        gap: t.spacing.s1,
        paddingTop: t.spacing.s2,
        paddingBottom: t.spacing.s2,
        paddingHorizontal: t.spacing.s1,
        borderRadius: t.radius.r3,
        borderWidth: selected ? 2 : 1,
        borderColor: selected ? t.colors.primary : t.colors.border,
        backgroundColor: selected ? `${t.colors.primary}24` : t.colors.surface,
        opacity: pressed ? 0.7 : 1,
      })}
    >
      {tile.category ? (
        <CategoryIcon category={tile.category} size={iconSize} />
      ) : (
        <IconTile name={tile.icon ?? 'ellipsis-horizontal'} color={t.colors.text2} size={iconSize} />
      )}
      <Text
        variant={compact ? 'caption' : 'footnote'}
        numberOfLines={2}
        style={{ textAlign: 'center', fontWeight: selected ? '600' : '400' }}
      >
        {tile.label}
      </Text>
      {selected ? (
        <View
          importantForAccessibility="no-hide-descendants"
          accessibilityElementsHidden
          style={{
            position: 'absolute',
            top: 4,
            right: 4,
            width: 20,
            height: 20,
            borderRadius: 10,
            backgroundColor: t.colors.primary,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Icon name="checkmark" size={13} tone="onPrimary" />
        </View>
      ) : null}
    </Pressable>
  );
}

/** The category picker on the entry and split forms. Optional group headers for long lists. */
export function CategoryGrid({
  categories,
  value,
  onChange,
  grouped = false,
}: {
  categories: CategoryRow[];
  value: string | null;
  onChange: (id: string) => void;
  grouped?: boolean;
}) {
  const t = useTheme();
  const toTile = (c: CategoryRow): GridTile => ({
    key: c.id,
    label: c.name,
    category: c,
    selected: value === c.id,
    onPress: () => onChange(c.id),
  });
  if (!grouped) return <TileGrid tiles={categories.map(toTile)} accessibilityLabel="Category" />;
  const groups = new Map<string, CategoryRow[]>();
  for (const c of categories) groups.set(c.group, [...(groups.get(c.group) ?? []), c]);
  return (
    <View accessibilityLabel="Category" style={{ gap: t.spacing.s3 }}>
      {[...groups].map(([group, list]) => (
        <Fragment key={group}>
          <Text variant="footnote" tone="secondary" accessibilityRole="header">
            {group}
          </Text>
          <TileGrid tiles={list.map(toTile)} />
        </Fragment>
      ))}
    </View>
  );
}
