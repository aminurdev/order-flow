import { MaterialIcons } from '@expo/vector-icons';
import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  GButton,
  GEmptyState,
  GInlineError,
  GModalSheet,
  GTextField,
  triggerHaptic,
} from '@/components/google-ui';
import { formatBDT, GoogleTheme } from '@/constants/google-theme';
import { useApp } from '@/context/AppContext';
import { api } from '@/services/api';
import { Product } from '@/types/models';

export default function ProductsScreen() {
  const {
    isAdmin,
    products,
    loadingProducts,
    hasLoadedProducts,
    productsError,
    refreshProducts,
    showToast,
  } = useApp();
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Product | null>(null);

  const [name, setName] = useState('');
  const [sku, setSku] = useState('');
  const [price, setPrice] = useState('');
  const [category, setCategory] = useState('');
  const [stock, setStock] = useState('0');
  const [active, setActive] = useState(true);
  const [saving, setSaving] = useState(false);

  const filtered = useMemo(() => {
    if (!search.trim()) return products;
    const q = search.trim().toLowerCase();
    return products.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q)
    );
  }, [products, search]);

  const openCreate = () => {
    setEditing(null);
    setName('');
    setSku('');
    setPrice('');
    setCategory('');
    setStock('10');
    setActive(true);
    setModalOpen(true);
  };

  const openEdit = (prod: Product) => {
    if (!isAdmin) return;
    setEditing(prod);
    setName(prod.name);
    setSku(prod.sku);
    setPrice(String(prod.price));
    setCategory(prod.category);
    setStock(String(prod.stock));
    setActive(prod.active);
    setModalOpen(true);
  };

  const handleSave = async () => {
    if (!name.trim()) {
      showToast('Product name is required', 'error');
      return;
    }
    const parsedPrice = Number(price);
    if (Number.isNaN(parsedPrice) || parsedPrice < 0) {
      showToast('Enter a valid price', 'error');
      return;
    }

    setSaving(true);
    try {
      if (editing) {
        await api.updateProduct({
          id: editing._id,
          name: name.trim(),
          sku: sku.trim(),
          price: parsedPrice,
          category: category.trim() || 'General',
          stock: Math.max(0, Number(stock) || 0),
          active,
        });
        showToast('Product updated', 'success');
      } else {
        await api.createProduct({
          name: name.trim(),
          sku: sku.trim(),
          price: parsedPrice,
          category: category.trim() || 'General',
          stock: Math.max(0, Number(stock) || 0),
          active,
        });
        showToast('Product added', 'success');
      }
      triggerHaptic('success');
      setModalOpen(false);
      await refreshProducts();
    } catch (err: any) {
      showToast(err?.message || 'Could not save product', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = () => {
    if (!editing) return;
    const target = editing;
    const runDelete = async () => {
      try {
        await api.deleteProduct(target._id);
        setModalOpen(false);
        showToast('Product deleted', 'info');
        await refreshProducts();
      } catch (err: any) {
        showToast(err?.message || 'Delete failed', 'error');
      }
    };

    if (process.env.EXPO_OS === 'web') {
      if (typeof window !== 'undefined' && window.confirm(`Delete "${target.name}"?`)) {
        runDelete();
      }
      return;
    }

    Alert.alert('Delete Product', `Remove "${target.name}" from the catalog?`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: runDelete },
    ]);
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <View style={styles.header}>
        <Text style={styles.title}>Products</Text>
        {isAdmin ? (
          <Pressable onPress={openCreate} style={styles.addBtn}>
            <MaterialIcons name="add" size={18} color={GoogleTheme.primary} />
            <Text style={styles.addBtnText}>Add</Text>
          </Pressable>
        ) : null}
      </View>

      <View style={styles.searchWrap}>
        <View style={styles.searchBar}>
          <MaterialIcons name="search" size={20} color={GoogleTheme.muted} />
          <TextInput
            value={search}
            onChangeText={setSearch}
            placeholder="Search products…"
            placeholderTextColor={GoogleTheme.muted}
            style={styles.searchInput}
          />
          {search ? (
            <Pressable onPress={() => setSearch('')} hitSlop={8}>
              <MaterialIcons name="close" size={18} color={GoogleTheme.muted} />
            </Pressable>
          ) : null}
        </View>
      </View>

      {productsError ? (
        <GInlineError message={productsError} onRetry={refreshProducts} />
      ) : null}

      {!hasLoadedProducts && loadingProducts ? (
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
          <ActivityIndicator size="large" color={GoogleTheme.primary} />
        </View>
      ) : (
        <FlatList
          data={filtered}
          keyExtractor={(item) => item._id}
          contentInsetAdjustmentBehavior="automatic"
          ItemSeparatorComponent={() => <View style={styles.separator} />}
          contentContainerStyle={{ paddingBottom: 24 }}
          refreshControl={
            <RefreshControl
              refreshing={loadingProducts}
              onRefresh={refreshProducts}
              colors={[GoogleTheme.primary]}
            />
          }
          ListEmptyComponent={
            <GEmptyState
              icon={search ? 'search-off' : 'inventory-2'}
              title={search ? 'No matching products' : 'No products yet'}
              subtitle={
                search
                  ? 'Try a different product name or SKU.'
                  : isAdmin
                  ? 'Add products so staff can select them when creating orders.'
                  : 'Your Admin has not added products yet.'
              }
              action={
                search ? (
                  <GButton
                    label="Clear Search"
                    variant="tonal"
                    compact
                    onPress={() => setSearch('')}
                  />
                ) : isAdmin ? (
                  <GButton label="Add Product" icon="add" onPress={openCreate} />
                ) : undefined
              }
            />
          }
          renderItem={({ item }) => (
            <Pressable
              disabled={!isAdmin}
              onPress={() => openEdit(item)}
              style={({ pressed }) => [
                styles.row,
                pressed && isAdmin && { backgroundColor: GoogleTheme.canvas },
              ]}
            >
              <View style={{ flex: 1 }}>
                <Text
                  style={[styles.name, !item.active && { color: GoogleTheme.muted }]}
                  numberOfLines={1}
                >
                  {item.name}
                </Text>
                <Text style={styles.sub} numberOfLines={1}>
                  {item.sku} · {item.category} ·{' '}
                  {item.active ? `${item.stock} in stock` : 'Inactive'}
                </Text>
              </View>
              <Text style={[styles.price, GoogleTheme.tabularNums]}>
                {formatBDT(item.price)}
              </Text>
              {isAdmin ? (
                <MaterialIcons
                  name="chevron-right"
                  size={20}
                  color={GoogleTheme.outline}
                  style={{ marginLeft: 4 }}
                />
              ) : null}
            </Pressable>
          )}
        />
      )}

      <GModalSheet
        visible={modalOpen}
        title={editing ? 'Edit Product' : 'New Product'}
        onClose={() => setModalOpen(false)}
      >
        <GTextField
          label="Product Name"
          placeholder="e.g., Premium Cotton Panjabi"
          value={name}
          onChangeText={setName}
        />
        <View style={styles.twoCol}>
          <GTextField
            label="Price (৳)"
            placeholder="1450"
            value={price}
            onChangeText={setPrice}
            keyboardType="numeric"
            containerStyle={{ flex: 1 }}
          />
          <GTextField
            label="Stock"
            placeholder="50"
            value={stock}
            onChangeText={setStock}
            keyboardType="numeric"
            containerStyle={{ flex: 1 }}
          />
        </View>
        <View style={styles.twoCol}>
          <GTextField
            label="SKU (optional)"
            placeholder="PNJ-001"
            value={sku}
            onChangeText={setSku}
            containerStyle={{ flex: 1 }}
          />
          <GTextField
            label="Category"
            placeholder="Apparel"
            value={category}
            onChangeText={setCategory}
            containerStyle={{ flex: 1 }}
          />
        </View>

        <View style={styles.switchRow}>
          <Text style={styles.switchLabel}>Available in order form</Text>
          <Switch
            value={active}
            onValueChange={setActive}
            trackColor={{
              false: GoogleTheme.outline,
              true: GoogleTheme.primaryContainer,
            }}
            thumbColor={active ? GoogleTheme.primary : '#f4f3f4'}
          />
        </View>

        <GButton
          label={editing ? 'Save Changes' : 'Add Product'}
          loading={saving}
          onPress={handleSave}
          style={{ marginTop: 8 }}
        />

        {editing ? (
          <GButton
            label="Delete Product"
            variant="text"
            onPress={handleDelete}
            style={{ marginTop: 6 }}
          />
        ) : null}
      </GModalSheet>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: GoogleTheme.background,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 10,
  },
  title: {
    fontSize: 26,
    fontWeight: '700',
    color: GoogleTheme.onSurface,
    letterSpacing: -0.5,
  },
  addBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: GoogleTheme.primaryContainer,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
  },
  addBtnText: {
    fontSize: 13.5,
    fontWeight: '600',
    color: GoogleTheme.primary,
  },
  searchWrap: {
    paddingHorizontal: 16,
    paddingBottom: 10,
  },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: GoogleTheme.surfaceVariant,
    borderRadius: 999,
    paddingHorizontal: 16,
    height: 44,
    gap: 10,
  },
  searchInput: {
    flex: 1,
    fontSize: 15,
    color: GoogleTheme.onSurface,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingVertical: 15,
    gap: 10,
  },
  separator: {
    height: 1,
    backgroundColor: GoogleTheme.divider,
    marginLeft: 20,
  },
  name: {
    fontSize: 15.5,
    fontWeight: '600',
    color: GoogleTheme.onSurface,
  },
  sub: {
    fontSize: 13,
    color: GoogleTheme.onSurfaceVariant,
    marginTop: 2,
  },
  price: {
    fontSize: 15.5,
    fontWeight: '700',
    color: GoogleTheme.onSurface,
  },
  twoCol: {
    flexDirection: 'row',
    gap: 10,
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 10,
    marginBottom: 8,
  },
  switchLabel: {
    fontSize: 15,
    fontWeight: '500',
    color: GoogleTheme.onSurface,
  },
});
