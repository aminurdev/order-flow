import { MaterialIcons } from '@expo/vector-icons';
import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { formatBDT, SteadfastTheme } from '@/constants/steadfast-theme';
import { OrderProductItem, Product, ProductInputMode } from '@/types/models';
import { STextField, triggerHaptic } from './steadfast-ui';

interface ProductPickerProps {
  catalog: Product[];
  mode: ProductInputMode;
  selectedProducts: OrderProductItem[];
  onChangeProducts: (items: OrderProductItem[]) => void;
  manualText: string;
  onChangeManualText: (text: string) => void;
  disabled?: boolean;
}

export function ProductPicker({
  catalog,
  mode,
  selectedProducts,
  onChangeProducts,
  manualText,
  onChangeManualText,
  disabled = false,
}: ProductPickerProps) {
  const [query, setQuery] = useState('');

  const activeCatalog = useMemo(() => {
    const active = catalog.filter((p) => p.active);
    if (!query.trim()) return active;
    const q = query.trim().toLowerCase();
    return active.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q)
    );
  }, [catalog, query]);

  const toggleProduct = (product: Product) => {
    if (disabled) return;
    triggerHaptic('selection');
    const existing = selectedProducts.find((p) => p.productId === product._id);
    if (existing) {
      onChangeProducts(selectedProducts.filter((p) => p.productId !== product._id));
    } else {
      onChangeProducts([
        ...selectedProducts,
        {
          productId: product._id,
          name: product.name,
          price: product.price,
          quantity: 1,
        },
      ]);
    }
  };

  const adjustQty = (productId: string, delta: number) => {
    if (disabled) return;
    triggerHaptic('selection');
    onChangeProducts(
      selectedProducts
        .map((item) =>
          item.productId === productId
            ? { ...item, quantity: item.quantity + delta }
            : item
        )
        .filter((item) => item.quantity > 0)
    );
  };

  const showSelect = mode === 'both' || mode === 'select';
  const showText = mode === 'both' || mode === 'text';

  return (
    <View style={styles.wrap}>
      {showSelect ? (
        <View style={styles.section}>
          <Text style={styles.label}>Select Products</Text>

          {catalog.length > 5 ? (
            <View style={styles.searchRow}>
              <MaterialIcons name="search" size={17} color={SteadfastTheme.muted} />
              <TextInput
                value={query}
                onChangeText={setQuery}
                placeholder="Filter catalog…"
                placeholderTextColor={SteadfastTheme.muted}
                style={styles.searchInput}
                editable={!disabled}
              />
              {query ? (
                <Pressable onPress={() => setQuery('')} hitSlop={8}>
                  <MaterialIcons name="close" size={16} color={SteadfastTheme.muted} />
                </Pressable>
              ) : null}
            </View>
          ) : null}

          {activeCatalog.length === 0 ? (
            <Text style={styles.empty}>No active products in catalog yet.</Text>
          ) : (
            <View style={styles.chipWrap}>
              {activeCatalog.map((prod) => {
                const picked = selectedProducts.find((p) => p.productId === prod._id);
                return (
                  <Pressable
                    key={prod._id}
                    disabled={disabled}
                    onPress={() => toggleProduct(prod)}
                    style={({ pressed }) => [
                      styles.chip,
                      Boolean(picked) && styles.chipSelected,
                      pressed && !disabled && { opacity: 0.85 },
                    ]}
                  >
                    {picked ? (
                      <MaterialIcons name="check-circle" size={15} color={SteadfastTheme.primary} />
                    ) : null}
                    <Text
                      style={[
                        styles.chipName,
                        Boolean(picked) && styles.chipNameSelected,
                      ]}
                      numberOfLines={1}
                    >
                      {prod.name}
                    </Text>
                    <Text
                      style={[
                        styles.chipPrice,
                        SteadfastTheme.tabularNums,
                        Boolean(picked) && { color: SteadfastTheme.primaryDark },
                      ]}
                    >
                      {formatBDT(prod.price)}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          )}

          {selectedProducts.length > 0 ? (
            <View style={styles.selectedWrap}>
              {selectedProducts.map((item) => (
                <View key={item.productId || item.name} style={styles.selectedRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.selectedName} numberOfLines={1}>
                      {item.name}
                    </Text>
                    <Text style={[styles.selectedSub, SteadfastTheme.tabularNums]}>
                      {formatBDT(item.price * item.quantity)}
                    </Text>
                  </View>
                  <View style={styles.stepper}>
                    <Pressable
                      disabled={disabled}
                      onPress={() => adjustQty(item.productId, -1)}
                      style={styles.stepBtn}
                      hitSlop={6}
                    >
                      <MaterialIcons name="remove" size={16} color={SteadfastTheme.primaryDark} />
                    </Pressable>
                    <Text style={[styles.stepQty, SteadfastTheme.tabularNums]}>
                      {item.quantity}
                    </Text>
                    <Pressable
                      disabled={disabled}
                      onPress={() => adjustQty(item.productId, 1)}
                      style={[styles.stepBtn, styles.stepBtnAdd]}
                      hitSlop={6}
                    >
                      <MaterialIcons name="add" size={16} color="#FFFFFF" />
                    </Pressable>
                  </View>
                </View>
              ))}
            </View>
          ) : null}
        </View>
      ) : null}

      {showText ? (
        <STextField
          label={showSelect ? 'Extra product note (optional)' : 'Product details'}
          placeholder="e.g., 2x Black Panjabi Size L"
          value={manualText}
          onChangeText={onChangeManualText}
          editable={!disabled}
          containerStyle={{ marginBottom: 0, marginTop: showSelect ? 12 : 0 }}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    marginBottom: 14,
  },
  section: {
    gap: 8,
  },
  label: {
    fontSize: 12.5,
    fontWeight: '600',
    color: SteadfastTheme.onSurfaceVariant,
    marginLeft: 2,
  },
  searchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: SteadfastTheme.surfaceSubtle,
    borderWidth: 1,
    borderColor: SteadfastTheme.outline,
    borderRadius: SteadfastTheme.radius.sm,
    borderCurve: 'continuous',
    paddingHorizontal: 12,
    height: 40,
    gap: 8,
  },
  searchInput: {
    flex: 1,
    fontSize: 13.5,
    color: SteadfastTheme.onSurface,
  },
  empty: {
    fontSize: 13,
    color: SteadfastTheme.muted,
  },
  chipWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: SteadfastTheme.surfaceSubtle,
    borderWidth: 1,
    borderColor: SteadfastTheme.outlineVariant,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: SteadfastTheme.radius.pill,
  },
  chipSelected: {
    backgroundColor: SteadfastTheme.primaryContainer,
    borderColor: SteadfastTheme.primaryBorder,
  },
  chipName: {
    fontSize: 13,
    fontWeight: '500',
    color: SteadfastTheme.onSurface,
    maxWidth: 170,
  },
  chipNameSelected: {
    color: SteadfastTheme.onPrimaryContainer,
    fontWeight: '700',
  },
  chipPrice: {
    fontSize: 12,
    fontWeight: '600',
    color: SteadfastTheme.muted,
  },
  selectedWrap: {
    marginTop: 4,
    gap: 6,
  },
  selectedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: SteadfastTheme.primaryContainerSoft,
    borderWidth: 1,
    borderColor: SteadfastTheme.primaryBorder,
    borderRadius: SteadfastTheme.radius.sm,
    borderCurve: 'continuous',
    paddingHorizontal: 12,
    paddingVertical: 9,
    gap: 10,
  },
  selectedName: {
    fontSize: 13.5,
    fontWeight: '600',
    color: SteadfastTheme.onSurface,
  },
  selectedSub: {
    fontSize: 12,
    fontWeight: '600',
    color: SteadfastTheme.primaryDark,
    marginTop: 1,
  },
  stepper: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  stepBtn: {
    width: 28,
    height: 28,
    borderRadius: 9,
    borderCurve: 'continuous',
    backgroundColor: SteadfastTheme.surface,
    borderWidth: 1,
    borderColor: SteadfastTheme.primaryBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepBtnAdd: {
    backgroundColor: SteadfastTheme.primary,
    borderColor: SteadfastTheme.primary,
  },
  stepQty: {
    fontSize: 14,
    fontWeight: '700',
    color: SteadfastTheme.onSurface,
    minWidth: 18,
    textAlign: 'center',
  },
});
