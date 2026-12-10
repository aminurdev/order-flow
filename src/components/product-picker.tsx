import { MaterialIcons } from '@expo/vector-icons';
import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { formatBDT, GoogleTheme } from '@/constants/google-theme';
import { OrderProductItem, Product, ProductInputMode } from '@/types/models';
import { GTextField, triggerHaptic } from './google-ui';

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
    triggerHaptic('light');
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
    triggerHaptic('light');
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
          <Text style={styles.label}>Products</Text>

          {catalog.length > 5 ? (
            <View style={styles.searchRow}>
              <MaterialIcons name="search" size={16} color={GoogleTheme.muted} />
              <TextInput
                value={query}
                onChangeText={setQuery}
                placeholder="Filter products…"
                placeholderTextColor={GoogleTheme.muted}
                style={styles.searchInput}
                editable={!disabled}
              />
            </View>
          ) : null}

          {activeCatalog.length === 0 ? (
            <Text style={styles.empty}>No products in catalog yet.</Text>
          ) : (
            <View style={styles.chipWrap}>
              {activeCatalog.map((prod) => {
                const picked = selectedProducts.find((p) => p.productId === prod._id);
                return (
                  <Pressable
                    key={prod._id}
                    disabled={disabled}
                    onPress={() => toggleProduct(prod)}
                    style={[
                      styles.chip,
                      Boolean(picked) && styles.chipSelected,
                    ]}
                  >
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
                        Boolean(picked) && { color: GoogleTheme.primary },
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
                  <Text style={styles.selectedName} numberOfLines={1}>
                    {item.name}
                  </Text>
                  <View style={styles.stepper}>
                    <Pressable
                      disabled={disabled}
                      onPress={() => adjustQty(item.productId, -1)}
                      style={styles.stepBtn}
                    >
                      <MaterialIcons name="remove" size={15} color={GoogleTheme.onSurface} />
                    </Pressable>
                    <Text style={styles.stepQty}>{item.quantity}</Text>
                    <Pressable
                      disabled={disabled}
                      onPress={() => adjustQty(item.productId, 1)}
                      style={styles.stepBtn}
                    >
                      <MaterialIcons name="add" size={15} color={GoogleTheme.onSurface} />
                    </Pressable>
                  </View>
                </View>
              ))}
            </View>
          ) : null}
        </View>
      ) : null}

      {showText ? (
        <GTextField
          label={showSelect ? 'Extra product text (optional)' : 'Product details'}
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
    color: GoogleTheme.onSurfaceVariant,
    marginLeft: 2,
  },
  searchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: GoogleTheme.surfaceVariant,
    borderRadius: 999,
    paddingHorizontal: 12,
    height: 36,
    gap: 6,
  },
  searchInput: {
    flex: 1,
    fontSize: 13.5,
    color: GoogleTheme.onSurface,
  },
  empty: {
    fontSize: 13,
    color: GoogleTheme.muted,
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
    backgroundColor: GoogleTheme.surfaceVariant,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
  },
  chipSelected: {
    backgroundColor: GoogleTheme.primaryContainer,
  },
  chipName: {
    fontSize: 13,
    fontWeight: '500',
    color: GoogleTheme.onSurface,
    maxWidth: 170,
  },
  chipNameSelected: {
    color: GoogleTheme.onPrimaryContainer,
    fontWeight: '600',
  },
  chipPrice: {
    fontSize: 12,
    fontWeight: '600',
    color: GoogleTheme.muted,
  },
  selectedWrap: {
    marginTop: 4,
    gap: 6,
  },
  selectedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: GoogleTheme.canvas,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 8,
    gap: 10,
  },
  selectedName: {
    flex: 1,
    fontSize: 13.5,
    fontWeight: '500',
    color: GoogleTheme.onSurface,
  },
  stepper: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  stepBtn: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: GoogleTheme.surface,
    borderWidth: 1,
    borderColor: GoogleTheme.outlineVariant,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepQty: {
    fontSize: 13.5,
    fontWeight: '700',
    color: GoogleTheme.onSurface,
    minWidth: 16,
    textAlign: 'center',
  },
});
